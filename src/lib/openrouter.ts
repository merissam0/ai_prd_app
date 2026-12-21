import "server-only";
import { EMBEDDING_MODEL, parseEmbeddingResponse } from "@/lib/embedding-format";
import { createSseParser, type StreamEvent } from "@/lib/sse";
import type { ThreadMessage } from "@/lib/thread-messages";
import { MAX_REPLY_TOKENS } from "@/lib/limits";

/** An OpenRouter HTTP failure. Carries only the status: never headers, the key, or the PRD text. */
export class OpenRouterError extends Error {
  constructor(readonly status: number) {
    super(`OpenRouter request failed with status ${status}`);
  }
}

export type ChatMessage = ThreadMessage;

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

const EMBEDDING_BATCH = 16;

/**
 * Turns texts into vectors with OpenRouter, in order, in small batches. `data_collection: "deny"` asks OpenRouter to
 * use only providers that do not keep the text: the documents are the user's product knowledge. Throws OpenRouterError
 * (status only) on an HTTP failure and a plain Error when the response is not exactly the vectors asked for.
 */
export async function embedTexts(texts: string[], signal: AbortSignal): Promise<number[][]> {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) throw new Error("Missing OPENROUTER_API_KEY");
  const vectors: number[][] = [];
  for (let i = 0; i < texts.length; i += EMBEDDING_BATCH) {
    const batch = texts.slice(i, i + EMBEDDING_BATCH);
    const res = await fetch("https://openrouter.ai/api/v1/embeddings", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: EMBEDDING_MODEL, input: batch, provider: { data_collection: "deny" } }),
      signal,
      cache: "no-store",
    });
    if (!res.ok) throw new OpenRouterError(res.status);
    const parsed = parseEmbeddingResponse(await res.json(), batch.length);
    if (!parsed) throw new Error("unusable embedding response");
    vectors.push(...parsed);
  }
  return vectors;
}
