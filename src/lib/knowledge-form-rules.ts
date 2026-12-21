// When the "Add document" button may be pressed, and what to tell the person while it may not.
// Mirrors knowledge-schema.ts (the server still validates); relative imports so plain Node can unit test it.
import { MAX_DOC_CHARS, MIN_DOC_CHARS } from "./limits.ts";
import { suggestTitle } from "./prd-import.ts";

/** A title taken from the text: its first line without Markdown heading marks (# ...) or a list bullet. */
export function suggestDocTitle(text: string, maxChars: number): string {
  const first = suggestTitle(text, Number.MAX_SAFE_INTEGER)
    .replace(/^#{1,6}\s+/, "")
    .replace(/\s+#{1,6}$/, "")
    .replace(/^[-*+]\s+/, "")
    .trim();
  return suggestTitle(first, maxChars);
}

export function addDocumentState(title: string, content: string): { canAdd: boolean; hint: string } {
  const text = content.trim().length;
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
