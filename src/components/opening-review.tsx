"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { StreamingReply } from "@/components/reply-stream";
import { useReplyStream } from "@/components/use-reply-stream";
import { ui } from "@/lib/ui";

/**
 * The opening review of a PRD with no messages yet. With `autoStart` (a PRD that was just created) the review begins
 * by itself and is written onto the page as the model produces it; otherwise a button starts it (for example after
 * the first review failed). Either way it is the same request, with the same checks, on the server.
 */
export function OpeningReview({ prdId, autoStart }: { prdId: string; autoStart: boolean }) {
  const router = useRouter();
  const { state, start } = useReplyStream(prdId);

  // Wait one tick before starting: in development React mounts, unmounts and remounts every component once, and
  // that would otherwise send (and pay for) two requests.
  useEffect(() => {
    if (!autoStart) return;
    const timer = setTimeout(() => {
      // Take ?start=1 out of the address now, so a reload, back button or restored tab cannot start (and pay for)
      // another review after a failure. The retry button is the only way to try again.
      window.history.replaceState(null, "", `/prds/${prdId}`);
      void start();
    }, 0);
    return () => clearTimeout(timer);
  }, [autoStart, prdId, start]);

  // Finished (or already existed): show the saved review and take ?start=1 out of the address.
  // A notice (the documents could not be used) rides along in the address, because this component is replaced by the
  // saved review and would take it with it.
  const finished = state.status === "done" || (state.status === "error" && state.code === "exists");
  const docsUnavailable = state.status === "done" && Boolean(state.notice);
  useEffect(() => {
    if (!finished) return;
    router.replace(docsUnavailable ? `/prds/${prdId}?docs=unavailable` : `/prds/${prdId}`);
    router.refresh();
  }, [finished, docsUnavailable, prdId, router]);

  const busy = state.status === "waiting" || state.status === "streaming";
  return (
    <div className="space-y-3">
      <StreamingReply state={state} />
      {state.status === "error" && state.code !== "exists" && (
        <p role="alert" className="rounded-xl bg-warning-soft px-3 py-2 text-sm text-warning-text">
          {state.message}
        </p>
      )}
      {state.status === "idle" && !autoStart && <p className="text-sm text-muted">No review yet.</p>}
      {(state.status === "idle" || state.status === "error") && (
        <button type="button" onClick={() => void start()} className={ui.btn}>
          {state.status === "error" || autoStart ? "Try the review again" : "Run opening review"}
        </button>
      )}
      {busy && <p className="text-xs text-muted">The review is being written. Keep this page open.</p>}
    </div>
  );
}
