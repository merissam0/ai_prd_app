"use client";

import { useCallback, useEffect, useReducer, useRef } from "react";
import { useRouter } from "next/navigation";
import { createReplyEventParser } from "@/lib/reply-events";
import { replyReducer, SESSION_ENDED_MESSAGE, type ReplyState } from "@/lib/reply-state";

const GENERIC_ERROR = "Something went wrong. Please try again.";

/**
 * Runs one streaming reply against POST /api/prds/<id>/reply and exposes its state.
 * `start()` with no argument asks for the opening review; `start(text, image?)` sends a follow-up (optionally with one image). It resolves to true only
 * when the reply finished and was saved.
 * Text is shown at most once per animation frame, so a fast stream does not re-render the page for every word.
 */
export function useReplyStream(prdId: string) {
  const router = useRouter();
  const [state, dispatch] = useReducer(replyReducer, { status: "idle" } as ReplyState);
  const running = useRef(false);
  const controller = useRef<AbortController | null>(null);
  const buffer = useRef("");
  const frame = useRef<number | null>(null);

  const flush = useCallback(() => {
    if (frame.current !== null) {
      cancelAnimationFrame(frame.current);
      frame.current = null;
    }
    if (buffer.current) {
      const text = buffer.current;
      buffer.current = "";
      dispatch({ type: "event", event: { t: "delta", text } });
    }
  }, []);

  // Leaving the page ends the request: the server then stops the model and saves nothing.
  useEffect(
    () => () => {
      controller.current?.abort();
      if (frame.current !== null) cancelAnimationFrame(frame.current);
    },
    [],
  );

  const start = useCallback(
    async (content?: string, image?: Blob): Promise<boolean> => {
      if (running.current) return false; // a second click or a double submit must not make a second request
      running.current = true;
      const abort = new AbortController();
      controller.current = abort;
      dispatch({ type: "start" });
      try {
        // With an image the body is multipart (the browser sets the Content-Type and boundary); otherwise JSON.
        let form: FormData | null = null;
        if (image && content !== undefined) {
          form = new FormData();
          form.set("content", content);
          form.set("image", image, "image");
        }
        const res = await fetch(`/api/prds/${prdId}/reply`, {
          method: "POST",
          headers: form ? undefined : { "Content-Type": "application/json" },
          body: form ?? JSON.stringify(content === undefined ? {} : { content }),
          signal: abort.signal,
          redirect: "follow",
        });

        const type = res.headers.get("content-type") ?? "";
        if (res.redirected || res.status === 401) {
          // The proxy sent us to the sign-in page, or the session is dead.
          dispatch({ type: "http-error", code: "signin", message: SESSION_ENDED_MESSAGE });
          router.push("/login");
          return false;
        }
        if (!res.ok || !type.includes("application/x-ndjson") || !res.body) {
          let code = "unavailable";
          let message = GENERIC_ERROR;
          try {
            const body = (await res.json()) as { code?: unknown; message?: unknown };
            if (typeof body.code === "string") code = body.code;
            if (typeof body.message === "string") message = body.message;
          } catch {
            // Not JSON: keep the generic message.
          }
          dispatch({ type: "http-error", code, message });
          return false;
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        const parser = createReplyEventParser();
        let completed = false;
        const handle = (events: ReturnType<typeof parser.push>) => {
          for (const event of events) {
            if (event.t === "done") completed = true;
            if (event.t === "delta") {
              buffer.current += event.text;
              frame.current ??= requestAnimationFrame(() => {
                frame.current = null;
                flush();
              });
            } else {
              flush(); // keep the order: all text first, then the end
              dispatch({ type: "event", event });
            }
          }
        };
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          handle(parser.push(decoder.decode(value, { stream: true })));
        }
        handle(parser.push(decoder.decode()));
        handle(parser.end());
        flush();
        // The stream ended without a "done" or "error" event: the connection dropped. (Ignored after a clean end.)
        dispatch({ type: "connection-lost" });
        return completed;
      } catch {
        if (!abort.signal.aborted) {
          flush();
          dispatch({ type: "connection-lost" });
        }
        return false;
      } finally {
        running.current = false;
      }
    },
    [prdId, router, flush],
  );

  const reset = useCallback(() => dispatch({ type: "reset" }), []);

  return { state, start, reset };
}
