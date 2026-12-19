import "server-only";
import { configuredModel, type ChatMessage } from "@/lib/openrouter";
import { OPENING_INSTRUCTION, systemPrompt } from "@/lib/prompts";
import { DAILY_REPLY_CAP } from "@/lib/limits";
import { buildThreadMessages, mayStillSave } from "@/lib/thread-messages";
import { addMessages, getPrdWithLatestVersion, listContextMessages, reserveReply } from "@/lib/data";
import type { Persona } from "@/lib/schemas";

/** `code` lets callers answer with the right status and message. */
export type ChatErrorCode = "notfound" | "limit" | "unavailable" | "exists" | "credits";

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
  isOpeningReview: boolean;
  askedAt: Date;
};

/**
 * Everything that must be true BEFORE the model is called, in the order that matters:
 * the PRD exists and is the signed-in user's (RLS), an opening review does not already exist, then the daily slot is
 * reserved atomically (see reserveReply). A failed or abandoned call afterwards still uses its slot.
 * - `userMessage` set: a follow-up.
 * - `userMessage` omitted: the opening review, only allowed on an empty thread.
 * Throws ChatError("notfound" | "exists" | "limit").
 */
export async function prepareReply(prdId: string, userMessage?: string): Promise<PreparedReply> {
  const found = await getPrdWithLatestVersion(prdId); // null if missing or owned by someone else
  if (!found) throw new ChatError("That PRD could not be found.", "notfound");
  const { prd, version } = found;

  const history = await listContextMessages(prdId);
  const isOpeningReview = !userMessage;
  if (isOpeningReview && history.length > 0) {
    // Public endpoint: the UI hiding the button is not enough.
    throw new ChatError("This PRD already has a review.", "exists");
  }

  const messages = buildThreadMessages({
    system: systemPrompt(prd.persona, version.content, version.version_number),
    openingInstruction: OPENING_INSTRUCTION,
    history,
    userMessage,
  });

  if (!(await reserveReply(configuredModel()))) {
    throw new ChatError(`Daily limit of ${DAILY_REPLY_CAP} AI replies reached. Try again tomorrow (UTC).`, "limit");
  }

  return { prdId, versionId: version.id, persona: prd.persona, messages, userMessage, isOpeningReview, askedAt: new Date() };
}

/**
 * Saves a COMPLETE reply (the caller only gets here after the model finished normally). A follow-up saves the user's
 * message and the reply in one insert, so the thread never gains an unanswered user message. An opening review is
 * saved only if the thread is still empty: a second stream for the same PRD (double click, reload) that finishes
 * later is dropped instead of making a duplicate review. Returns "discarded" in that case.
 */
export async function saveReply(
  p: PreparedReply,
  reply: { content: string; model: string; promptTokens: number | null; completionTokens: number | null },
): Promise<"saved" | "discarded"> {
  if (p.isOpeningReview) {
    const now = await listContextMessages(p.prdId);
    if (!mayStillSave({ isOpeningReview: true, messagesNow: now.length })) return "discarded";
  }
  await addMessages([
    ...(p.userMessage
      ? [{ prdId: p.prdId, versionId: p.versionId, role: "user" as const, content: p.userMessage, createdAt: p.askedAt }]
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
      createdAt: new Date(),
    },
  ]);
  return "saved";
}
