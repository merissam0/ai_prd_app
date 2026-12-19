"use client";

import { MarkdownMessage } from "@/components/markdown-message";
import type { ReplyState } from "@/lib/reply-state";

/** The reviewer's reply while it is being written. Same look as a saved reply (see the thread page). */
export function StreamingReply({ state }: { state: ReplyState }) {
  if (state.status === "waiting") {
    return (
      <div role="status" className="max-w-[95%] rounded-2xl border border-line bg-surface px-4 py-3 text-sm text-muted shadow-sm">
        Thinking…
      </div>
    );
  }
  if (state.status !== "streaming" && state.status !== "done") return null;
  return (
    <div
      data-testid="streaming-reply"
      aria-busy={state.status === "streaming"}
      className="max-w-[95%] rounded-2xl border border-line bg-surface px-4 py-3 text-sm shadow-sm"
    >
      <MarkdownMessage>{state.text}</MarkdownMessage>
    </div>
  );
}
