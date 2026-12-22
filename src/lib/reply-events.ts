// The events the reply endpoint sends to the browser: one JSON object per line (newline-delimited JSON).
// Pure and import-free: the server encodes with it, the browser parses with it, and plain Node tests it.

export type ReplyErrorCode = "unavailable" | "save_failed";

export type ReplyEvent =
  | { t: "delta"; text: string }
  | { t: "notice"; message: string }
  | { t: "done" }
  | { t: "error"; code: ReplyErrorCode; message: string };

const ERROR_CODES: readonly string[] = ["unavailable", "save_failed"];

/** Added to a reply that stopped at the token cap, so a cut-off answer is never presented as a finished one. */
export const TRUNCATED_NOTE = "*This reply reached the length limit and was cut off. Ask me to continue from where it stopped.*";

/** The text to show and save: the note goes after a blank line when the reply was cut off. */
export function withTruncationNote(text: string, truncated: boolean): string {
  return truncated ? `${text}\n\n${TRUNCATED_NOTE}` : text;
}

export function encodeReplyEvent(e: ReplyEvent): string {
  return JSON.stringify(e) + "\n"; // JSON escapes newlines inside text, so one event is always one line
}

function toEvent(value: unknown): ReplyEvent | null {
  if (typeof value !== "object" || value === null) return null;
  const v = value as Record<string, unknown>;
  if (v.t === "delta" && typeof v.text === "string") return { t: "delta", text: v.text };
  if (v.t === "notice" && typeof v.message === "string") return { t: "notice", message: v.message };
  if (v.t === "done") return { t: "done" };
  if (v.t === "error" && typeof v.code === "string" && ERROR_CODES.includes(v.code) && typeof v.message === "string") {
    return { t: "error", code: v.code as ReplyErrorCode, message: v.message };
  }
  return null;
}

function parseLine(line: string): ReplyEvent[] {
  if (line.trim() === "") return [];
  try {
    const event = toEvent(JSON.parse(line));
    return event ? [event] : [];
  } catch {
    return [];
  }
}

export function createReplyEventParser(): { push(chunk: string): ReplyEvent[]; end(): ReplyEvent[] } {
  let buffer = "";
  return {
    push(chunk) {
      buffer += chunk;
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      return lines.flatMap(parseLine);
    },
    end() {
      const rest = buffer;
      buffer = "";
      return parseLine(rest);
    },
  };
}
