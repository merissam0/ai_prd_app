// Turns the text extracted from an uploaded PDF into PRD text. Pure and import-free so plain Node can unit test it.
// The extracted text is untrusted exactly like pasted text: it goes through the same zod schema and prompt handling.

/** Below this many characters the "PRD" is a title page or a failed extraction, not something worth reviewing. */
export const MIN_IMPORT_CHARS = 50;

/** Largest PDF the browser will try to read. */
export const MAX_IMPORT_PDF_BYTES = 10 * 1024 * 1024;

/** True when the bytes start with the PDF signature `%PDF-`. Decided from content, never from a file name or type. */
export function isPdfBytes(bytes: Uint8Array): boolean {
  const sig = [0x25, 0x50, 0x44, 0x46, 0x2d];
  return bytes.length >= sig.length && sig.every((b, i) => bytes[i] === b);
}

export type PreparedText =
  | { ok: true; text: string }
  | { ok: false; reason: "empty" | "too_short" | "too_long"; chars: number };

/** Joins pages, normalises line endings, removes control characters and trailing spaces, collapses runs of blank lines. Never truncates. */
export function prepareImportedText(pages: string[], maxChars: number): PreparedText {
  const text = pages
    .map((p) =>
      p
        .replace(/\r\n?/g, "\n")
        .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
        .replace(/[ \t]+\n/g, "\n")
        .trim(),
    )
    .filter((p) => p.length > 0)
    .join("\n\n")
    .replace(/\n{3,}/g, "\n\n");

  if (text.length === 0) return { ok: false, reason: "empty", chars: 0 };
  if (text.length < MIN_IMPORT_CHARS) return { ok: false, reason: "too_short", chars: text.length };
  if (text.length > maxChars) return { ok: false, reason: "too_long", chars: text.length };
  return { ok: true, text };
}

/**
 * The first non-empty line, trimmed and capped: a starting point for the title, which the user can edit.
 * The cap counts UTF-16 units (what the form and the server count) and never splits a surrogate pair.
 */
export function suggestTitle(text: string, maxChars: number): string {
  const first = (text.split("\n").find((l) => l.trim().length > 0) ?? "").trim();
  let out = "";
  for (const ch of first) {
    if (out.length + ch.length > maxChars) break;
    out += ch;
  }
  return out;
}

/** `noun` names what the text is for in the messages ("PRD" or "document"). */
export function importErrorMessage(r: Extract<PreparedText, { ok: false }>, maxChars: number, noun = "PRD"): string {
  if (r.reason === "empty") {
    return `This PDF has no selectable text (it may be a scan). Paste the ${noun} text instead.`;
  }
  if (r.reason === "too_short") {
    return `Only ${r.chars} characters of text were found, which is too little to review. Paste the ${noun} text instead.`;
  }
  return `This PDF has ${(r.chars - maxChars).toLocaleString("en-US")} characters more than the ${maxChars.toLocaleString("en-US")} limit. Shorten it and upload again, or paste the part you want reviewed.`;
}
