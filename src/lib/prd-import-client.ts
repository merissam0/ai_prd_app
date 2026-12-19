"use client";

import { MAX_PRD_CHARS } from "@/lib/limits";
import { importErrorMessage, isPdfBytes, MAX_IMPORT_PDF_BYTES, prepareImportedText } from "@/lib/prd-import";

export type ImportResult = { ok: true; text: string; pages: number } | { ok: false; error: string };

/**
 * Reads the text of a PDF in the browser. The file is not uploaded or stored: only the extracted text goes into the
 * text box, where the user can check and edit it before the normal server-side validation.
 */
export async function extractPdfText(file: File, maxChars: number, noun = "PRD"): Promise<ImportResult> {
  if (file.size > MAX_IMPORT_PDF_BYTES) return { ok: false, error: `“${file.name}” is larger than ${MAX_IMPORT_PDF_BYTES / 1024 / 1024} MB.` };
  const bytes = new Uint8Array(await file.arrayBuffer());
  // Decided from the bytes, not from the file's name or declared type.
  if (!isPdfBytes(bytes)) return { ok: false, error: `“${file.name}” is not a PDF file.` };

  try {
    const { extractText } = await import("unpdf"); // loaded only when someone picks a PDF
    // Given bytes, unpdf opens the document and destroys it afterwards (a proxy we opened ourselves would leak).
    const { text, totalPages } = await extractText(bytes, { mergePages: false });
    const prepared = prepareImportedText(text, maxChars);
    if (!prepared.ok) return { ok: false, error: importErrorMessage(prepared, maxChars, noun) };
    return { ok: true, text: prepared.text, pages: totalPages };
  } catch {
    // Encrypted, damaged or unsupported PDFs all end up here.
    return { ok: false, error: `Could not read “${file.name}”. It may be encrypted or damaged. Paste the ${noun} text instead.` };
  }
}

/** The PRD box: same as extractPdfText with the PRD length limit. */
export function extractPrdText(file: File): Promise<ImportResult> {
  return extractPdfText(file, MAX_PRD_CHARS);
}
