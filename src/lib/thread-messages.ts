// Pure helpers for the reviewer thread. Import-free (the prompt texts are passed in) so plain Node can test them.

import { MAX_IMAGES_SENT } from "./limits.ts";

export type ContentPart = { type: "text"; text: string } | { type: "image_url"; image_url: { url: string } };
/** Plain text, or text plus images (only for user turns that carry an image). */
export type ThreadMessage = { role: "system" | "user" | "assistant"; content: string | ContentPart[] };

/** Text that stands in for an image the model is not sent (older than the newest few in the thread, or not loadable). */
export const IMAGE_MARKER = "[An image was attached here; it is not included in this request.]";

export type HistoryItem = {
  role: "user" | "assistant";
  content: string;
  /** This saved message has an image. */
  hasImage?: boolean;
  /** The image as a data URL, present only when it is one of those chosen by imagesToSend. */
  imageDataUrl?: string;
};

/**
 * Which history positions should have their image sent: the newest ones, at most MAX_IMAGES_SENT in the whole request
 * (a new image attached to this message takes one slot). Returned in ascending order; the caller downloads only those.
 */
export function imagesToSend(hasImage: boolean[], newImage: boolean): number[] {
  const room = MAX_IMAGES_SENT - (newImage ? 1 : 0);
  const withImage = hasImage.flatMap((h, i) => (h ? [i] : []));
  return room <= 0 ? [] : withImage.slice(-room);
}

function historyContent(m: HistoryItem): string | ContentPart[] {
  if (m.role !== "user" || !m.hasImage) return m.content;
  if (m.imageDataUrl) {
    return [
      { type: "text", text: m.content },
      { type: "image_url", image_url: { url: m.imageDataUrl } },
    ];
  }
  return `${m.content}\n\n${IMAGE_MARKER}`;
}

/**
 * The messages sent to the model. The opening review is stored without its instruction, so a history that starts
 * with an assistant message gets that instruction restored in front of it. (listContextMessages pins the opening
 * review at the front of long threads, so it is always the message that follows the instruction.)
 */
export function buildThreadMessages(input: {
  system: string;
  openingInstruction: string;
  history: HistoryItem[];
  userMessage?: string;
  /** The image attached to the new message, as a data URL. */
  userImageDataUrl?: string;
}): ThreadMessage[] {
  const replayed: ThreadMessage[] = input.history.map((m) => ({ role: m.role, content: historyContent(m) }));
  if (replayed[0]?.role === "assistant") replayed.unshift({ role: "user", content: input.openingInstruction });
  const last: ThreadMessage =
    input.userMessage !== undefined && input.userImageDataUrl
      ? {
          role: "user",
          content: [
            { type: "text", text: input.userMessage },
            { type: "image_url", image_url: { url: input.userImageDataUrl } },
          ],
        }
      : { role: "user", content: input.userMessage ?? input.openingInstruction };
  return [{ role: "system", content: input.system }, ...replayed, last];
}

/**
 * Whether a finished reply may still be saved, given how many messages the thread holds right now. A stream takes
 * 15 seconds or more, so a second stream for the same empty thread (double click, reload) may finish after the first
 * one saved its review: that reply is dropped instead of making a duplicate opening review.
 */
export function mayStillSave(input: { isOpeningReview: boolean; messagesNow: number }): boolean {
  return !input.isOpeningReview || input.messagesNow === 0;
}
