// How an OpenRouter failure is described to the user. Import-free so it can be unit tested with plain Node.

export type AiFailure = "credits" | "unavailable";

/** 402 means the OpenRouter account has no credits. Everything else is a generic outage. */
export function classifyOpenRouterStatus(status: number): AiFailure {
  if (status === 402) return "credits";
  return "unavailable";
}

export const CREDITS_MESSAGE =
  "The AI service is out of credits. Add credits to the OpenRouter account, then try again.";

export const IMAGE_UNSUPPORTED_MESSAGE =
  "The AI model could not read an image in this conversation. Try a different image, or ask in a new PRD that has no images.";

/**
 * The model service refused a request that carried an image (400, 404 and 422 are how providers say "this model takes
 * no images" or "that image is not usable"). `hadImage` means any image in the request, the new one or an older one
 * from the thread. Without an image the same statuses stay a generic outage. A 404 for another reason (a wrong model
 * name) would be blamed on the image too: the status alone cannot tell them apart.
 */
export function isImageRejection(status: number, hadImage: boolean): boolean {
  return hadImage && (status === 400 || status === 404 || status === 422);
}
