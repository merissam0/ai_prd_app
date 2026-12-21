"use client";

import { MarkdownMessage } from "@/components/markdown-message";
import type { ReplyState } from "@/lib/reply-state";

/** The reviewer's reply while it is being written. Same look as a saved reply (see the thread page). */
export function StreamingReply({ state }: { state: ReplyState }) {
  if (state.status === "idle" || state.status === "error") {
    // Idle with a notice: the saved reply has replaced the streamed one; the note stays until the next send.
    return state.status === "idle" && state.notice ? (
      <p role="status" className="max-w-[95%] rounded-xl bg-warning-soft px-3 py-2 text-sm text-warning-text">
        {state.notice}
      </p>
    ) : null;
  }
  return (
    <>
      {state.notice && (
        <p role="status" className="max-w-[95%] rounded-xl bg-warning-soft px-3 py-2 text-sm text-warning-text">
          {state.notice}
        </p>
      )}
      {state.status === "waiting" ? (
        <div role="status" className="max-w-[95%] rounded-2xl border border-line bg-surface px-4 py-3 text-sm text-muted shadow-sm">
          Thinking…
        </div>
      ) : (
        <div
          data-testid="streaming-reply"
          aria-busy={state.status === "streaming"}
          className="max-w-[95%] rounded-2xl border border-line bg-surface px-4 py-3 text-sm shadow-sm"
        >
          <MarkdownMessage>{state.text}</MarkdownMessage>
        </div>
      )}
    </>
  );
}
