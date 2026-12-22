import { z } from "zod";
import { getUserOrNull } from "@/lib/auth";
import { ChatError, prepareReply, saveReply, type PreparedReply } from "@/lib/chat";
import { classifyOpenRouterStatus, CREDITS_MESSAGE, IMAGE_UNSUPPORTED_MESSAGE, isImageRejection } from "@/lib/ai-errors";
import { sniffImage } from "@/lib/image-rules";
import { remainingMs } from "@/lib/deadline";
import { AI_TIMEOUT_MS, MAX_IMAGE_BYTES } from "@/lib/limits";
import { configuredModel, OpenRouterError, streamCompletion } from "@/lib/openrouter";
import { encodeReplyEvent, withTruncationNote, type ReplyErrorCode } from "@/lib/reply-events";
import { originAllowed, requestKind } from "@/lib/request-guard";
import type { ImageMime } from "@/lib/limits";
import { messageSchema } from "@/lib/schemas";
import { mergeUsage } from "@/lib/sse";

// The model call (streamed) must end before the function is killed. Next.js needs this as a literal here: keep it
// equal to MAX_FUNCTION_SECONDS in src/lib/limits.ts, and AI_TIMEOUT_MS below it.
export const maxDuration = 60;

/** Room for the message text and the multipart framing around an image of MAX_IMAGE_BYTES. */
const MULTIPART_MARGIN_BYTES = 64 * 1024;

const UNAVAILABLE = "The AI reviewer is unavailable right now. Please try again.";
const SAVE_FAILED = "The reply was written but could not be saved. Please try again.";

function problem(status: number, code: string, message: string) {
  return Response.json({ code, message }, { status, headers: { "Cache-Control": "no-store" } });
}

function closeQuietly(controller: ReadableStreamDefaultController<Uint8Array>) {
  try {
    controller.close();
  } catch {
    // already closed because the client cancelled
  }
}

const STATUS_FOR_CHAT_ERROR = { notfound: 404, exists: 409, limit: 429, imagelimit: 409 } as const;

/**
 * Streams the reviewer's reply for one PRD: the opening review (no body content) or a follow-up ({ content }).
 * Every check and the daily-slot reservation happen BEFORE the stream starts, so each is an ordinary HTTP error.
 * A reply is saved only if the model finishes normally (its stream ends with [DONE]); a mid-reply failure, a stream
 * cut off early, or a client that leaves before the model has finished saves nothing.
 */
export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  const startedAt = Date.now();

  // 0. Cross-site requests: Next.js checks Origin for Server Actions but not for Route Handlers.
  const headers = request.headers;
  if (!originAllowed(headers.get("origin"), headers.get("host"), headers.get("x-forwarded-host"))) {
    return problem(403, "forbidden", "That request was not allowed.");
  }
  const kind = requestKind(headers.get("content-type"));
  if (!kind) return problem(415, "invalid", "That request could not be read.");
  // A cross-site HTML form can send multipart (JSON it cannot), so for multipart the Origin header must be present too.
  if (kind === "multipart" && headers.get("origin") === null) return problem(403, "forbidden", "That request was not allowed.");

  // 1. Who is this? (A redirect would hand fetch() an HTML page, so no requireUser() here.)
  if (!(await getUserOrNull())) return problem(401, "signin", "Please sign in again.");

  // 2. Validate the input.
  const { id } = await ctx.params;
  if (!z.uuid().safeParse(id).success) return problem(404, "notfound", "That PRD could not be found.");
  // Refuse an obviously oversized body before reading it (formData() buffers the whole body). The margin covers the
  // form's own framing and the message text.
  const declaredLength = Number(headers.get("content-length"));
  if (kind === "multipart" && declaredLength > MAX_IMAGE_BYTES + MULTIPART_MARGIN_BYTES) {
    return problem(413, "invalid", "That image is too large.");
  }
  let rawContent: unknown;
  let image: { bytes: Uint8Array; mime: ImageMime } | undefined;
  try {
    if (kind === "json") {
      const text = await request.text();
      const body: unknown = text.trim() !== "" ? JSON.parse(text) : {};
      rawContent = typeof body === "object" && body !== null ? (body as { content?: unknown }).content : undefined;
    } else {
      const form = await request.formData();
      const content = form.get("content");
      rawContent = typeof content === "string" ? content : undefined;
      const file = form.get("image");
      if (file !== null) {
        if (typeof file === "string") return problem(400, "invalid", "That request could not be read.");
        if (rawContent === undefined) return problem(400, "invalid", "An image can only be sent with a message.");
        if (file.size > MAX_IMAGE_BYTES) return problem(413, "invalid", "That image is too large.");
        const bytes = new Uint8Array(await file.arrayBuffer());
        const mime = sniffImage(bytes); // the file's own bytes decide; its declared type and name are ignored
        if (!mime) return problem(400, "invalid", "That file is not a PNG, JPEG or WebP image.");
        image = { bytes, mime };
      }
    }
  } catch {
    return problem(400, "invalid", "That request could not be read.");
  }
  let userMessage: string | undefined;
  if (rawContent !== undefined) {
    const parsed = messageSchema.shape.content.safeParse(rawContent);
    if (!parsed.success) return problem(400, "invalid", parsed.error.issues[0].message);
    userMessage = parsed.data;
  }

  // 3. Everything that must hold before the model is called, ending with the atomic daily-slot reservation.
  let prepared: PreparedReply;
  try {
    prepared = await prepareReply(id, userMessage, image);
  } catch (err) {
    if (err instanceof ChatError) return problem(STATUS_FOR_CHAT_ERROR[err.code], err.code, err.userMessage);
    console.error("[reply] prepare failed:", err instanceof Error ? err.message : "unknown error");
    return problem(500, "unavailable", "Something went wrong. Please try again.");
  }

  // 4. Start the model. The signal ends the call when the client leaves or when AI_TIMEOUT_MS since the start of this
  // request has passed (retrieval in step 3 may have used some of it), so the stream still ends before maxDuration.
  const timeout = AbortSignal.timeout(remainingMs(startedAt, Date.now(), AI_TIMEOUT_MS));
  const signal = AbortSignal.any([request.signal, timeout]);
  let events: Awaited<ReturnType<typeof streamCompletion>>;
  try {
    events = await streamCompletion(prepared.messages, signal);
  } catch (err) {
    console.error("[reply] LLM call failed:", err instanceof OpenRouterError ? `status ${err.status}` : "unknown error");
    if (err instanceof OpenRouterError && classifyOpenRouterStatus(err.status) === "credits") {
      return problem(402, "credits", CREDITS_MESSAGE);
    }
    if (err instanceof OpenRouterError && isImageRejection(err.status, prepared.requestHasImages)) {
      return problem(422, "invalid", IMAGE_UNSUPPORTED_MESSAGE);
    }
    return problem(502, "unavailable", UNAVAILABLE);
  }

  // 5. Stream it. One JSON event per line; see src/lib/reply-events.ts.
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (line: string) => {
        try {
          controller.enqueue(encoder.encode(line));
        } catch {
          // The client has gone. Nothing to tell it; a reply that finishes normally is still saved below.
        }
      };
      const fail = (code: ReplyErrorCode, message: string) => send(encodeReplyEvent({ t: "error", code, message }));

      // The product documents could not be used: say so before the reply starts (the review itself still runs).
      if (prepared.notice) send(encodeReplyEvent({ t: "notice", message: prepared.notice }));

      let text = "";
      let model: string | null = null;
      let promptTokens: number | null = null;
      let completionTokens: number | null = null;
      let costUsd: number | null = null;
      let failed = false;
      let sawDone = false;
      let truncated = false;
      try {
        for await (const event of events) {
          if (event.type === "text") {
            text += event.text;
            send(encodeReplyEvent({ t: "delta", text: event.text }));
          } else if (event.type === "model") {
            model ??= event.model;
          } else if (event.type === "usage") {
            ({ promptTokens, completionTokens, costUsd } = mergeUsage(
              { promptTokens, completionTokens, costUsd },
              event,
            ));
          } else if (event.type === "truncated") {
            truncated = true;
          } else if (event.type === "error") {
            failed = true;
            break;
          } else {
            sawDone = true;
            break;
          }
        }
      } catch (err) {
        failed = true;
        // An abort (the client left, or the time limit) is expected; anything else is worth a log line.
        if (!signal.aborted) console.error("[reply] stream failed:", err instanceof Error ? err.message : "unknown error");
      }

      // A stream that closed without [DONE] was cut off upstream: never save half a review as a finished one.
      if (failed || !sawDone || text.trim() === "") {
        // Nothing is saved: not a failed stream, not an empty reply, not a client that left mid-reply.
        // The slot reserved in step 3 stays used, as for any failed call.
        if (!request.signal.aborted) fail("unavailable", UNAVAILABLE);
        closeQuietly(controller);
        return;
      }

      // The model finished normally: the reply is paid for, so save it even if the client has just disconnected.
      // One that stopped at the token cap is saved too, with a note saying it was cut off (kept in the saved text).
      try {
        const outcome = await saveReply(prepared, {
          content: withTruncationNote(text.trim(), truncated),
          model: model ?? configuredModel(),
          promptTokens,
          completionTokens,
          costUsd,
        });
        // "discarded": another stream saved this PRD's opening review first. The page then shows that one.
        if (outcome === "discarded") console.error("[reply] opening review discarded: one already existed");
        // The note is shown only once the reply is really saved, so it never sits next to a "could not be saved" error.
        if (truncated && outcome === "saved") send(encodeReplyEvent({ t: "delta", text: withTruncationNote("", true) }));
        send(encodeReplyEvent({ t: "done" }));
      } catch (err) {
        console.error("[reply] save failed:", err instanceof Error ? err.message : "unknown error");
        fail("save_failed", SAVE_FAILED);
      }
      closeQuietly(controller);
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store, no-transform",
    },
  });
}
