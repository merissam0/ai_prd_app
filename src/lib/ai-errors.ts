// How an OpenRouter failure is described to the user. Import-free so it can be unit tested with plain Node.

export type AiFailure = "credits" | "unavailable";

/** 402 means the OpenRouter account has no credits. Everything else is a generic outage. */
export function classifyOpenRouterStatus(status: number): AiFailure {
  if (status === 402) return "credits";
  return "unavailable";
}

export const CREDITS_MESSAGE =
  "The AI service is out of credits. Add credits to the OpenRouter account, then try again.";
