import "server-only";
import { configuredModel, type ChatMessage } from "@/lib/openrouter";
import { OPENING_INSTRUCTION, systemPrompt } from "@/lib/prompts";
import { DAILY_REPLY_CAP, MAX_IMAGES_PER_USER, SECTION_MAX_CHARS } from "@/lib/limits";
import { randomUUID } from "node:crypto";
import { buildContextBlock, sourcesOf, splitSections } from "@/lib/rag-text";
import { DOCS_UNAVAILABLE_NOTICE } from "@/lib/reply-state";
import { retrieveContext } from "@/lib/retrieval";
import { buildThreadMessages, imagesToSend, mayStillSave, type HistoryItem } from "@/lib/thread-messages";
import {
  addMessages,
  countMessageImages,
  downloadMessageImage,
  getPrdWithLatestVersion,
  listContextMessages,
  removeMessageImages,
  reserveReply,
  uploadMessageImage,
} from "@/lib/data";
import type { ImageMime } from "@/lib/limits";
import type { Persona } from "@/lib/schemas";

/** `code` lets callers answer with the right status and message. */
export type ChatErrorCode = "notfound" | "limit" | "exists" | "imagelimit";

export class ChatError extends Error {
  constructor(
    public userMessage: string,
    public code: ChatErrorCode,
    options?: ErrorOptions,
  ) {
    super(userMessage, options);
  }
}

/** Everything the streaming endpoint needs to call the model and, afterwards, save the reply. */
export type PreparedReply = {
  prdId: string;
  versionId: string;
  persona: Persona;
  messages: ChatMessage[];
  /** Set for a follow-up; omitted for the opening review (whose instruction is never saved). */
  userMessage?: string;
  /** Some image (the new one or an older one from the thread) is part of the model request. */
  requestHasImages: boolean;
  /** The image sent with a follow-up (already checked by magic bytes), stored when the reply is saved. */
  image?: { bytes: Uint8Array; mime: ImageMime };
  /** Known in advance because the image is stored under it. */
  userMessageId: string;
  isOpeningReview: boolean;
  askedAt: Date;
  /** Titles of the product documents whose passages were given to the model (may be empty). */
  sources: string[];
  /** Shown to the user before the reply when the documents could not be used this time. */
  notice?: string;
};


function toDataUrl(bytes: Uint8Array, mime: string): string {
  return `data:${mime};base64,${Buffer.from(bytes).toString("base64")}`;
}

/**
 * Everything that must be true BEFORE the model is called, in the order that matters:
 * the PRD exists and is the signed-in user's (RLS), an opening review does not already exist, then the daily slot is
 * reserved atomically (see reserveReply), THEN the user's product documents are searched (an embedding call that a
 * refused request must not cause), then the messages are built. A failed or abandoned call afterwards still uses its
 * slot. Retrieval never fails the reply: without documents it runs as before and `notice` says so.
 * - `userMessage` set: a follow-up.
 * - `userMessage` omitted: the opening review, only allowed on an empty thread.
 * Throws ChatError("notfound" | "exists" | "limit").
 */
export async function prepareReply(
  prdId: string,
  userMessage?: string,
  image?: { bytes: Uint8Array; mime: ImageMime },
): Promise<PreparedReply> {
  const found = await getPrdWithLatestVersion(prdId); // null if missing or owned by someone else
  if (!found) throw new ChatError("That PRD could not be found.", "notfound");
  const { prd, version } = found;

  const history = await listContextMessages(prdId);
  const isOpeningReview = !userMessage;
  if (isOpeningReview && history.length > 0) {
    // Public endpoint: the UI hiding the button is not enough.
    throw new ChatError("This PRD already has a review.", "exists");
  }

  // The database caps images per user, but only at save time, after the model would have been paid: say it up front.
  if (image && (await countMessageImages()) >= MAX_IMAGES_PER_USER) {
    throw new ChatError(
      `You have reached the limit of ${MAX_IMAGES_PER_USER} images. Delete a PRD to free some, or send your message without an image.`,
      "imagelimit",
    );
  }

  if (!(await reserveReply(configuredModel()))) {
    throw new ChatError(`Daily limit of ${DAILY_REPLY_CAP} AI replies reached. Try again tomorrow (UTC).`, "limit");
  }

  // The opening review searches the library once per PRD section; a follow-up searches with the question (and the title).
  const queries = isOpeningReview ? splitSections(version.content) : [`${prd.title}\n${userMessage}`.slice(0, SECTION_MAX_CHARS)];
  const { matches, failed } = await retrieveContext(queries);

  // Only the newest few images in the thread (plus this message's own) go to the model; download just those.
  const toSend = new Set(imagesToSend(history.map((m) => m.image_path !== null), image !== undefined));
  // One at a time: each image is held as bytes and as a base64 string, so parallel downloads would peak at all four.
  const historyItems: HistoryItem[] = [];
  for (const [i, m] of history.entries()) {
    const item: HistoryItem = { role: m.role, content: m.content, hasImage: m.image_path !== null };
    if (toSend.has(i) && m.image_path && m.image_mime) {
      const bytes = await downloadMessageImage(m.image_path);
      if (bytes) item.imageDataUrl = toDataUrl(bytes, m.image_mime);
      else console.error("[chat] a stored image could not be loaded for the model");
    }
    historyItems.push(item);
  }
  const requestHasImages = image !== undefined || historyItems.some((m) => m.imageDataUrl !== undefined);

  const messages = buildThreadMessages({
    system: systemPrompt(prd.persona, version.content, version.version_number, buildContextBlock(matches)),
    openingInstruction: OPENING_INSTRUCTION,
    history: historyItems,
    userMessage,
    userImageDataUrl: image ? toDataUrl(image.bytes, image.mime) : undefined,
  });

  return {
    prdId,
    versionId: version.id,
    persona: prd.persona,
    messages,
    userMessage,
    image,
    requestHasImages,
    userMessageId: randomUUID(),
    isOpeningReview,
    askedAt: new Date(),
    sources: sourcesOf(matches),
    notice: failed ? DOCS_UNAVAILABLE_NOTICE : undefined,
  };
}

/**
 * Saves a COMPLETE reply (the caller only gets here after the model finished normally). A follow-up saves the user's
 * message and the reply in one insert, so the thread never gains an unanswered user message. An opening review is
 * saved only if the thread is still empty: a second stream for the same PRD (double click, reload) that finishes
 * later is dropped instead of making a duplicate review. Returns "discarded" in that case.
 */
export async function saveReply(
  p: PreparedReply,
  reply: { content: string; model: string; promptTokens: number | null; completionTokens: number | null; costUsd: number | null },
): Promise<"saved" | "discarded"> {
  if (p.isOpeningReview) {
    const now = await listContextMessages(p.prdId);
    if (!mayStillSave({ isOpeningReview: true, messagesNow: now.length })) return "discarded";
  }
  // The image is stored first (under the message's id); if saving the messages then fails, it is removed again.
  let imagePath: string | undefined;
  if (p.image && p.userMessage) {
    imagePath = await uploadMessageImage({ prdId: p.prdId, messageId: p.userMessageId, bytes: p.image.bytes, mime: p.image.mime });
  }
  try {
    await addMessages([
      ...(p.userMessage
        ? [
            {
              id: p.userMessageId,
              prdId: p.prdId,
              versionId: p.versionId,
              role: "user" as const,
              content: p.userMessage,
              imagePath,
              imageMime: imagePath ? p.image?.mime : undefined,
              createdAt: p.askedAt,
            },
          ]
        : []),
      {
        prdId: p.prdId,
        versionId: p.versionId,
        role: "assistant",
        persona: p.persona,
        content: reply.content,
        model: reply.model,
        promptTokens: reply.promptTokens,
        completionTokens: reply.completionTokens,
        costUsd: reply.costUsd,
        sources: p.sources,
        createdAt: new Date(),
      },
    ]);
  } catch (err) {
    if (imagePath) await removeMessageImages([imagePath]);
    throw err;
  }
  return "saved";
}
