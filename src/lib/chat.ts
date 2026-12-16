import "server-only";
import { attachmentParts, hasPdf, withAttachmentsInFirstUserTurn } from "@/lib/attachments/parts";
import { modelAcceptsFiles, modelAcceptsImages } from "@/lib/attachments/model";
import { checkReplyAttachments } from "@/lib/attachments/rules";
import { AttachmentUnavailableError, listAttachments, readAttachmentBytes } from "@/lib/attachments/store";
import { chatCompletion, configuredModel, OpenRouterError, type ChatMessage } from "@/lib/openrouter";
import { classifyOpenRouterStatus, CREDITS_MESSAGE, REJECTED_ATTACHMENT_MESSAGE } from "@/lib/ai-errors";
import { OPENING_INSTRUCTION, systemPrompt } from "@/lib/prompts";
import { DAILY_REPLY_CAP } from "@/lib/limits";
import { addMessages, getPrdWithLatestVersion, listContextMessages, reserveReply } from "@/lib/data";

/** `code` lets callers show the right message even after a redirect. */
export type ChatErrorCode = "notfound" | "limit" | "unavailable" | "exists" | "attachment" | "credits";

export class ChatError extends Error {
  constructor(
    public userMessage: string,
    public code: ChatErrorCode,
    options?: ErrorOptions,
  ) {
    super(userMessage, options);
  }
}

/**
 * Produces the AI's next reply for a PRD and saves it.
 * - `userMessage` set: a follow-up. The user's message and the reply are saved in one insert,
 *   and only if the LLM call succeeds, so the thread never gains an unanswered user message.
 * - `userMessage` omitted: the opening review. Only allowed on an empty thread (the instruction
 *   itself is not saved).
 *
 * Usage is reserved atomically BEFORE the LLM call (see reserveReply), so a failed call still counts.
 */
export async function replyInThread(prdId: string, userMessage?: string): Promise<void> {
  const found = await getPrdWithLatestVersion(prdId); // null if missing or owned by someone else
  if (!found) throw new ChatError("That PRD could not be found.", "notfound");
  const { prd, version } = found;

  // The opening review is stored without its instruction, so a history that starts with an assistant
  // message gets that instruction restored in front of it. listContextMessages pins the opening review
  // at the front of long threads, so it is always the message that follows the instruction.
  const history = await listContextMessages(prdId);
  if (!userMessage && history.length > 0) {
    // Server Actions are public endpoints: the UI hiding the button is not enough.
    throw new ChatError("This PRD already has a review.", "exists");
  }

  const replayed: ChatMessage[] = history.map((m) => ({ role: m.role, content: m.content }));
  if (replayed[0]?.role === "assistant") {
    replayed.unshift({ role: "user", content: OPENING_INSTRUCTION });
  }
  // Every attachment of this PRD rides along in the first user turn. Each file is re-checked on every
  // use; one that is missing or not a real image fails the reply (no silent text-only review), and this
  // happens before a reply is reserved so the user is not charged for it.
  const attachments = await listAttachments(prdId);
  let fileParts: ReturnType<typeof attachmentParts> = [];
  if (attachments.length > 0) {
    // Rows can be inserted directly through the API, so the limits are re-checked before downloading anything.
    const within = checkReplyAttachments(attachments);
    if (!within.ok) throw new ChatError(within.error, "attachment");
    if (attachments.some((a) => a.kind === "image") && !(await modelAcceptsImages())) {
      throw new ChatError(
        "The configured AI model cannot read images. Remove the attachments or change the model.",
        "attachment",
      );
    }
    if (hasPdf(attachments) && !(await modelAcceptsFiles())) {
      throw new ChatError(
        "The configured AI model cannot read PDFs. Remove the PDF or change the model.",
        "attachment",
      );
    }
    try {
      fileParts = attachmentParts(await Promise.all(attachments.map((a) => readAttachmentBytes(a))));
    } catch (err) {
      if (err instanceof AttachmentUnavailableError) {
        throw new ChatError(
          `The attachment “${err.fileName}” is missing or invalid. Remove it and try again.`,
          "attachment",
        );
      }
      throw err;
    }
  }

  const messages: ChatMessage[] = withAttachmentsInFirstUserTurn(
    [
      { role: "system", content: systemPrompt(prd.persona, version.content, version.version_number) },
      ...replayed,
      { role: "user", content: userMessage ?? OPENING_INSTRUCTION },
    ],
    fileParts,
  );

  if (!(await reserveReply(configuredModel()))) {
    throw new ChatError(
      `Daily limit of ${DAILY_REPLY_CAP} AI replies reached. Try again tomorrow (UTC).`,
      "limit",
    );
  }

  const askedAt = new Date();
  let reply;
  try {
    reply = await chatCompletion(messages, { pdf: hasPdf(attachments) });
  } catch (err) {
    console.error("[chat] LLM call failed:", err instanceof Error ? err.message : "unknown error");
    if (err instanceof OpenRouterError) {
      const failure = classifyOpenRouterStatus(err.status, attachments.length > 0);
      if (failure === "credits") throw new ChatError(CREDITS_MESSAGE, "credits", { cause: err });
      if (failure === "attachment") throw new ChatError(REJECTED_ATTACHMENT_MESSAGE, "attachment", { cause: err });
    }
    throw new ChatError("The AI reviewer is unavailable right now. Please try again.", "unavailable", {
      cause: err,
    });
  }
  const repliedAt = new Date();

  await addMessages([
    ...(userMessage
      ? [{ prdId, versionId: version.id, role: "user" as const, content: userMessage, createdAt: askedAt }]
      : []),
    {
      prdId,
      versionId: version.id,
      role: "assistant",
      persona: prd.persona,
      content: reply.content,
      model: reply.model,
      promptTokens: reply.promptTokens,
      completionTokens: reply.completionTokens,
      createdAt: repliedAt,
    },
  ]);
}
