import "server-only";
import { chatCompletion, type ChatMessage } from "@/lib/openrouter";
import { OPENING_INSTRUCTION, systemPrompt } from "@/lib/prompts";
import { DAILY_REPLY_CAP } from "@/lib/limits";
import { addMessage, countRepliesToday, getLatestVersion, getPrd, listRecentMessages } from "@/lib/data";

export class ChatError extends Error {
  constructor(public userMessage: string, options?: ErrorOptions) {
    super(userMessage, options);
  }
}

/**
 * Produces the AI's next reply for a PRD and saves it.
 * - `userMessage` set: a follow-up. The user's message and the reply are saved together,
 *   and only if the LLM call succeeds (so a failure never leaves an unanswered message).
 * - `userMessage` omitted: the opening review (the instruction itself is not saved).
 */
export async function replyInThread(prdId: string, userMessage?: string): Promise<void> {
  const prd = await getPrd(prdId); // null if missing or owned by someone else
  const version = prd ? await getLatestVersion(prdId) : null;
  if (!prd || !version) throw new ChatError("That PRD could not be found.");

  if ((await countRepliesToday()) >= DAILY_REPLY_CAP) {
    throw new ChatError(`Daily limit of ${DAILY_REPLY_CAP} AI replies reached. Try again tomorrow (UTC).`);
  }

  // Last N messages only (bounded cost). Providers expect the conversation to begin with a user
  // turn. The opening review is stored without its instruction, so a history that starts with an
  // assistant message gets that instruction restored in front of it. Never drop the review itself:
  // it is the context every follow-up depends on.
  const history = await listRecentMessages(prdId);
  const replayed: ChatMessage[] = history.map((m) => ({ role: m.role, content: m.content }));
  if (replayed[0]?.role === "assistant") {
    replayed.unshift({ role: "user", content: OPENING_INSTRUCTION });
  }

  const messages: ChatMessage[] = [
    { role: "system", content: systemPrompt(prd.persona, version.content, version.version_number) },
    ...replayed,
    { role: "user", content: userMessage ?? OPENING_INSTRUCTION },
  ];

  let reply;
  try {
    reply = await chatCompletion(messages);
  } catch (err) {
    console.error("[chat] LLM call failed:", err instanceof Error ? err.message : "unknown error");
    throw new ChatError("The AI reviewer is unavailable right now. Please try again.", { cause: err });
  }

  if (userMessage) {
    await addMessage({ prdId, versionId: version.id, role: "user", content: userMessage });
  }
  await addMessage({
    prdId,
    versionId: version.id,
    role: "assistant",
    persona: prd.persona,
    content: reply.content,
    model: reply.model,
    promptTokens: reply.promptTokens,
    completionTokens: reply.completionTokens,
  });
}
