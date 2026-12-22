import { MAX_REPLY_TOKENS } from "./limits.ts";
import type { ThreadMessage } from "./thread-messages.ts";

/**
 * The JSON body of a streamed reply request. `reasoning.effort: "low"` matters: on the configured model reasoning cannot be
 * turned off (OpenRouter answers 400 "Reasoning is mandatory"), and reasoning tokens count against `max_tokens`. With the
 * default effort a long PRD plus an image used up the whole cap thinking, and the reply was cut off after a few sentences.
 * Measured live (a PRD-sized review): default effort 3,196 completion tokens (986 of them reasoning), low effort about 2,200
 * with no reasoning tokens and an equally long answer.
 */
export function buildCompletionBody(model: string, messages: ThreadMessage[]) {
  return { model, messages, max_tokens: MAX_REPLY_TOKENS, reasoning: { effort: "low" as const }, stream: true as const };
}
