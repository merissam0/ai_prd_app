// Pure helpers for the reviewer thread. Import-free (the prompt texts are passed in) so plain Node can test them.

export type ThreadMessage = { role: "system" | "user" | "assistant"; content: string };

/**
 * The messages sent to the model. The opening review is stored without its instruction, so a history that starts
 * with an assistant message gets that instruction restored in front of it. (listContextMessages pins the opening
 * review at the front of long threads, so it is always the message that follows the instruction.)
 */
export function buildThreadMessages(input: {
  system: string;
  openingInstruction: string;
  history: { role: "user" | "assistant"; content: string }[];
  userMessage?: string;
}): ThreadMessage[] {
  const replayed: ThreadMessage[] = input.history.map((m) => ({ role: m.role, content: m.content }));
  if (replayed[0]?.role === "assistant") replayed.unshift({ role: "user", content: input.openingInstruction });
  return [
    { role: "system", content: input.system },
    ...replayed,
    { role: "user", content: input.userMessage ?? input.openingInstruction },
  ];
}

/**
 * Whether a finished reply may still be saved, given how many messages the thread holds right now. A stream takes
 * 15 seconds or more, so a second stream for the same empty thread (double click, reload) may finish after the first
 * one saved its review: that reply is dropped instead of making a duplicate opening review.
 */
export function mayStillSave(input: { isOpeningReview: boolean; messagesNow: number }): boolean {
  return !input.isOpeningReview || input.messagesNow === 0;
}
