import "server-only";
import { chatCompletion, configuredModel, OpenRouterError, type ChatMessage } from "@/lib/openrouter";
import { classifyOpenRouterStatus, CREDITS_MESSAGE } from "@/lib/ai-errors";
import { OPENING_INSTRUCTION, systemPrompt } from "@/lib/prompts";
import { DAILY_REPLY_CAP } from "@/lib/limits";
import { addMessages, getPrdWithLatestVersion, listContextMessages, reserveReply } from "@/lib/data";

/** `code` lets callers show the right message even after a redirect. */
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
  const messages: ChatMessage[] = [
    { role: "system", content: systemPrompt(prd.persona, version.content, version.version_number) },
    ...replayed,
    { role: "user", content: userMessage ?? OPENING_INSTRUCTION },
  ];

  if (!(await reserveReply(configuredModel()))) {
    throw new ChatError(
      `Daily limit of ${DAILY_REPLY_CAP} AI replies reached. Try again tomorrow (UTC).`,
      "limit",
    );
  }

  const askedAt = new Date();
  let reply;
  try {
    reply = await chatCompletion(messages);
  } catch (err) {
    console.error("[chat] LLM call failed:", err instanceof Error ? err.message : "unknown error");
    if (err instanceof OpenRouterError) {
      const failure = classifyOpenRouterStatus(err.status);
      if (failure === "credits") throw new ChatError(CREDITS_MESSAGE, "credits", { cause: err });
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
