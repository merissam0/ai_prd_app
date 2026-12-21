// When the "Add document" button may be pressed, and what to tell the person while it may not.
// Mirrors knowledge-schema.ts (the server still validates); relative imports so plain Node can unit test it.
import { MAX_DOC_CHARS, MIN_DOC_CHARS } from "./limits.ts";
import { suggestTitle } from "./prd-import.ts";

/**
 * Length as the server will count it. A browser submits a textarea's line breaks as CRLF, so each one counts twice
 * there; the form must use the same number or its counter and its button would disagree with the server's refusal.
 */
export function serverLength(text: string): number {
  return text.trim().replace(/\r?\n/g, "\r\n").length;
}

const hasWords = (s: string) => /[\p{L}\p{N}]/u.test(s);

/** A title taken from the text: the first line that has words, without Markdown heading marks, bullets or emphasis. */
export function suggestDocTitle(text: string, maxChars: number): string {
  for (const raw of text.split(/\r?\n/)) {
    let line = raw.trim();
    if (/^#{1,6}(\s|$)/.test(line)) line = line.replace(/^#{1,6}\s*/, "").replace(/\s+#+$/, "");
    line = line.replace(/^[-*+]\s+/, "").replace(/^(\*\*|__|\*|_)(.+)\1$/, "$2").trim();
    if (hasWords(line)) return suggestTitle(line, maxChars);
  }
  return "";
}

export function addDocumentState(title: string, content: string): { canAdd: boolean; hint: string } {
  const text = serverLength(content);
  if (text === 0 && title.trim().length === 0) return { canAdd: false, hint: "Paste text or upload a PDF to get started." };
  if (text === 0) return { canAdd: false, hint: "Paste the document text or upload a PDF." };
  if (text < MIN_DOC_CHARS) {
    const missing = MIN_DOC_CHARS - text;
    return { canAdd: false, hint: `Add ${missing} more character${missing === 1 ? "" : "s"} (documents need at least ${MIN_DOC_CHARS}).` };
  }
  if (text > MAX_DOC_CHARS) {
    return { canAdd: false, hint: `${(text - MAX_DOC_CHARS).toLocaleString("en-US")} characters over the ${MAX_DOC_CHARS.toLocaleString("en-US")} limit. Split it into two documents.` };
  }
  if (title.trim().length === 0) return { canAdd: false, hint: "Give the document a title." };
  return { canAdd: true, hint: "" };
}
