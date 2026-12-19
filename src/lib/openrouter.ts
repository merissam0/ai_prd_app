import "server-only";
import { createSseParser, type StreamEvent } from "@/lib/sse";
import { MAX_REPLY_TOKENS } from "@/lib/limits";

/** An OpenRouter HTTP failure. Carries only the status: never headers, the key, or the PRD text. */
export class OpenRouterError extends Error {
  constructor(readonly status: number) {
    super(`OpenRouter request failed with status ${status}`);
  }
}

export type ChatMessage = { role: "system" | "user" | "assistant"; content: string };

/**
 * Calls OpenRouter. Server-only: the API key never reaches the browser, and this module
 * cannot be imported from a Client Component (the "server-only" import fails the build).
 */
export function configuredModel(): string {
  const model = process.env.OPENROUTER_MODEL;
  if (!model) throw new Error("Missing OPENROUTER_MODEL");
  return model;
}

/**
 * Starts a streamed completion. Throws OpenRouterError (status only) BEFORE returning when OpenRouter refuses the
 * request, so the caller can still answer with a proper HTTP status. Once it returns, the events arrive as the model
 * writes: text pieces, the model name, the usage counts, and finally "done" (or "error" if the model failed midway).
 * `signal` aborts the request: for Anthropic models OpenRouter then stops generating and billing.
 */
export async function streamCompletion(messages: ChatMessage[], signal: AbortSignal): Promise<AsyncIterable<StreamEvent>> {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) throw new Error("Missing OPENROUTER_API_KEY");
  const model = configuredModel();

  const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ model, messages, max_tokens: MAX_REPLY_TOKENS, stream: true }),
    signal,
    cache: "no-store",
  });

  if (!res.ok) {
    // Log status only. Never log headers, the key, or the PRD text.
    throw new OpenRouterError(res.status);
  }
  if (!res.body) throw new Error("OpenRouter returned no response body");
  return readEvents(res.body);
}

async function* readEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<StreamEvent> {
  const reader = body.getReader();
  // stream: true keeps a character that is split across two network chunks (an emoji, an accent) in one piece.
  const decoder = new TextDecoder();
  const parser = createSseParser();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      yield* parser.push(decoder.decode(value, { stream: true }));
    }
    yield* parser.push(decoder.decode());
    yield* parser.end();
  } finally {
    // If the consumer stopped early, this also tells OpenRouter we are no longer listening.
    await reader.cancel().catch(() => {});
  }
}
