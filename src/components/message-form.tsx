"use client";

import { useEffect, useRef, useState } from "react";
import { ImageAttach } from "@/components/image-attach";
import { prepareImageForUpload } from "@/lib/image-resize-client";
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
  const [image, setImage] = useState<{ blob: Blob; url: string } | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const [sentImageUrl, setSentImageUrl] = useState<string | null>(null);
  const urls = useRef<string[]>([]);
  // Preview URLs are released when the form goes away (a sent image's URL must outlive the send, see sentImageUrl).
  useEffect(() => {
    const all = urls.current;
    return () => all.forEach((u) => URL.revokeObjectURL(u));
  }, []);

  async function onPick(file: File) {
    setImageError(null);
    setPreparing(true);
    const result = await prepareImageForUpload(file);
    setPreparing(false);
    if (!result.ok) return setImageError(result.error);
    const url = URL.createObjectURL(result.blob);
    urls.current.push(url);
    setImage({ blob: result.blob, url });
  }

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
    if (busy || done || preparing || content === "") return;
    countAtSend.current = savedCount;
    setSent(content);
    setSentImageUrl(image?.url ?? null);
    setText("");
    const saved = await start(content, image?.blob);
    if (saved) setImage(null);
    // A failed send gives the text back, unless the user has already started typing something else.
    if (!saved) setText((current) => (current === "" ? content : current));
  }

  return (
    <div className="space-y-3">
      {(busy || done) && (
        <div className="ml-auto max-w-[85%] rounded-2xl bg-accent-soft px-4 py-3 text-sm">
          {sentImageUrl && (
            // eslint-disable-next-line @next/next/no-img-element -- a local preview (blob URL), nothing to optimise
            <img src={sentImageUrl} alt="Your attached image" className="mb-2 max-h-48 rounded-lg" />
          )}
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
        <ImageAttach
          previewUrl={image?.url ?? null}
          preparing={preparing}
          error={imageError}
          disabled={busy || done}
          onPick={onPick}
          onRemove={() => {
            if (image) URL.revokeObjectURL(image.url); // never sent, so nothing else shows it
            setImage(null);
          }}
        />
        {state.status === "error" && (
          <p role="alert" className="text-sm text-danger-text">
            {state.message}
          </p>
        )}
        <button type="submit" disabled={busy || done || preparing} className={ui.btn}>
          {busy || done ? "Thinking…" : "Send"}
        </button>
      </form>
    </div>
  );
}
