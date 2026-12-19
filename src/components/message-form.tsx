"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { StreamingReply } from "@/components/reply-stream";
import { useReplyStream } from "@/components/use-reply-stream";
import { MAX_MESSAGE_CHARS } from "@/lib/limits";
import { ui } from "@/lib/ui";

/** One-click ways to start the conversation. They fill the box; the user still presses Send. */
const STARTERS = ["Which gap should I fix first?", "Rewrite the weakest section for me.", "What did this review miss?"];

export function MessageForm({
  prdId,
  showStarters = false,
  savedCount,
}: {
  prdId: string;
  showStarters?: boolean;
  /** How many messages the page has saved. When it grows after a reply, the saved reply replaces the streaming one. */
  savedCount: number;
}) {
  const router = useRouter();
  const { state, start, reset } = useReplyStream(prdId);
  const [text, setText] = useState("");
  const [sent, setSent] = useState("");
  const countAtSend = useRef(savedCount);

  const busy = state.status === "waiting" || state.status === "streaming";

  // After a successful reply, refresh the page's saved messages once, then drop the streaming copy when they arrive.
  const done = state.status === "done";
  useEffect(() => {
    if (done) router.refresh();
  }, [done, router]);
  useEffect(() => {
    if (done && savedCount > countAtSend.current) reset();
  }, [done, savedCount, reset]);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const content = text.trim();
    if (busy || done || content === "") return;
    countAtSend.current = savedCount;
    setSent(content);
    setText("");
    const saved = await start(content);
    // A failed send gives the text back, unless the user has already started typing something else.
    if (!saved) setText((current) => (current === "" ? content : current));
  }

  return (
    <div className="space-y-3">
      {(busy || done) && (
        <div className="ml-auto max-w-[85%] rounded-2xl bg-accent-soft px-4 py-3 text-sm">
          <p className="whitespace-pre-wrap">{sent}</p>
        </div>
      )}
      <StreamingReply state={state} />
      <form onSubmit={onSubmit} className="space-y-2">
        {showStarters && (
          <div className="flex flex-wrap gap-2" role="group" aria-label="Conversation starters">
            {STARTERS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setText(s)}
                // Never overwrite what the user has typed: the chips wait until the box is empty again.
                disabled={text.trim().length > 0}
                className={ui.chip}
              >
                {s}
              </button>
            ))}
          </div>
        )}
        <textarea
          name="content"
          aria-label="Your message"
          required
          rows={3}
          maxLength={MAX_MESSAGE_CHARS}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Ask a question, share your thinking, or paste a fix…"
          className={ui.input}
        />
        {state.status === "error" && (
          <p role="alert" className="text-sm text-danger-text">
            {state.message}
          </p>
        )}
        <button type="submit" disabled={busy || done} className={ui.btn}>
          {busy || done ? "Thinking…" : "Send"}
        </button>
      </form>
    </div>
  );
}
