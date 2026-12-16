// How an OpenRouter failure is described to the user. Import-free so it can be unit tested with plain Node.

export type AiFailure = "credits" | "attachment" | "unavailable";

/**
 * 402 means the OpenRouter account has no credits. A 400, 413 or 422 while attachments were sent means the model
 * could not take one of them (too large, unreadable, encrypted). Everything else is a generic outage.
 */
export function classifyOpenRouterStatus(status: number, withAttachments = false): AiFailure {
  if (status === 402) return "credits";
  if (withAttachments && (status === 400 || status === 413 || status === 422)) return "attachment";
  return "unavailable";
}

export const CREDITS_MESSAGE =
  "The AI service is out of credits. Add credits to the OpenRouter account, then try again.";

export const REJECTED_ATTACHMENT_MESSAGE =
  "The AI model could not read one of the attachments (it may be too large, encrypted or damaged). Remove the attachment and try again.";
