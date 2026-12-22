// Parser for OpenRouter's streamed chat completions (server-sent events). Pure: no imports, so plain Node can test it.
//
// What OpenRouter documents: lines `data: {json}`; comment lines starting with ":" (keep-alives) that must be
// ignored; `data: [DONE]` at the end; a last chunk carrying `usage`; a failure after the stream has started comes as
// HTTP 200 with a top-level `error` and finish_reason "error". The `model` field is not promised in every chunk.

export type StreamEvent =
  | { type: "text"; text: string }
  | { type: "model"; model: string }
  | { type: "usage"; promptTokens: number | null; completionTokens: number | null; costUsd: number | null }
  /** The model stopped because it reached the token cap (finish_reason "length"): the text is cut off. */
  | { type: "truncated" }
  | { type: "error" }
  | { type: "done" };

/** Whole, non-negative token count, or null when the provider gave nothing usable. */
function toTokenCount(n: unknown): number | null {
  return typeof n === "number" && Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
}

/**
 * The cost in USD as OpenRouter reported it, or null: never calculated or guessed. Kept to six decimals, the
 * precision of the database column (messages.cost_usd numeric(12,6)), so what is shown equals what is stored.
 */
function toCost(n: unknown): number | null {
  return typeof n === "number" && Number.isFinite(n) && n >= 0 ? Math.round(n * 1e6) / 1e6 : null;
}

export type Usage = { promptTokens: number | null; completionTokens: number | null; costUsd: number | null };

/** A later usage chunk fills gaps and replaces values, but a missing value never erases one already reported. */
export function mergeUsage(earlier: Usage, later: Usage): Usage {
  return {
    promptTokens: later.promptTokens ?? earlier.promptTokens,
    completionTokens: later.completionTokens ?? earlier.completionTokens,
    costUsd: later.costUsd ?? earlier.costUsd,
  };
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function eventsFromJson(json: unknown): StreamEvent[] {
  if (!isRecord(json)) return [];
  const events: StreamEvent[] = [];
  if (typeof json.model === "string" && json.model.length > 0) events.push({ type: "model", model: json.model });

  const choice = Array.isArray(json.choices) && isRecord(json.choices[0]) ? json.choices[0] : null;
  const delta = choice && isRecord(choice.delta) ? choice.delta : null;
  if (delta && typeof delta.content === "string" && delta.content.length > 0) {
    events.push({ type: "text", text: delta.content });
  }
  if (isRecord(json.usage)) {
    events.push({
      type: "usage",
      promptTokens: toTokenCount(json.usage.prompt_tokens),
      completionTokens: toTokenCount(json.usage.completion_tokens),
      costUsd: toCost(json.usage.cost),
    });
  }
  if (choice?.finish_reason === "length") events.push({ type: "truncated" });
  if (json.error != null || choice?.finish_reason === "error") events.push({ type: "error" });
  return events;
}

function eventsFromLine(rawLine: string): StreamEvent[] {
  const line = rawLine.endsWith("\r") ? rawLine.slice(0, -1) : rawLine;
  if (line === "" || line.startsWith(":") || !line.startsWith("data:")) return [];
  const payload = line.slice(5).replace(/^ /, "");
  if (payload === "[DONE]") return [{ type: "done" }];
  try {
    return eventsFromJson(JSON.parse(payload));
  } catch {
    return []; // a malformed line must not lose the rest of the reply
  }
}

export function createSseParser(): { push(chunk: string): StreamEvent[]; end(): StreamEvent[] } {
  let buffer = "";
  return {
    push(chunk) {
      buffer += chunk;
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? ""; // the last piece may be an unfinished line
      return lines.flatMap(eventsFromLine);
    },
    end() {
      const rest = buffer;
      buffer = "";
      return eventsFromLine(rest);
    },
  };
}
