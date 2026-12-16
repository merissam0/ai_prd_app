// Pure attachment rules. This file imports nothing so the unit tests can run it with plain Node.
// Two kinds of attachment: images (PNG, JPEG, WebP) and PDFs.

export const ATTACHMENT_BUCKET = "prd-attachments";
export const IMAGE_MIMES = ["image/png", "image/jpeg", "image/webp"] as const;
export type ImageMime = (typeof IMAGE_MIMES)[number];
export const PDF_MIME = "application/pdf";
export type AttachmentMime = ImageMime | typeof PDF_MIME;
export type AttachmentKind = "image" | "pdf";

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_IMAGES_PER_PRD = 6;
export const MAX_PDF_BYTES = 10 * 1024 * 1024;
export const MAX_PDFS_PER_PRD = 2;
export const MAX_ATTACHMENTS_PER_USER = 100;
export const MAX_BYTES_PER_PRD = 20 * 1024 * 1024;
export const MAX_NAME_CHARS = 200;
/** Smallest byte count that can hold the signature checks below; anything smaller is not a real attachment. */
export const MIN_IMAGE_BYTES = 12;

export function kindOf(mime: AttachmentMime): AttachmentKind {
  return mime === PDF_MIME ? "pdf" : "image";
}

const maxBytesFor = (mime: AttachmentMime) => (kindOf(mime) === "pdf" ? MAX_PDF_BYTES : MAX_IMAGE_BYTES);

/** The real type of a file, decided from its first bytes, never from its name or declared type. */
export function sniffAttachment(bytes: Uint8Array): AttachmentMime | null {
  if (bytes.length < MIN_IMAGE_BYTES) return null;
  const startsWith = (sig: number[], at = 0) => sig.every((b, i) => bytes[at + i] === b);

  if (startsWith([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (startsWith([0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith([0x52, 0x49, 0x46, 0x46]) && startsWith([0x57, 0x45, 0x42, 0x50], 8)) return "image/webp";
  if (startsWith([0x25, 0x50, 0x44, 0x46, 0x2d])) return PDF_MIME; // %PDF-
  return null;
}

export function extensionFor(mime: AttachmentMime): "png" | "jpg" | "webp" | "pdf" {
  return mime === "image/png" ? "png" : mime === "image/jpeg" ? "jpg" : mime === PDF_MIME ? "pdf" : "webp";
}

/**
 * A name that is safe to show. It is display-only: storage paths never use it.
 * Keeps the last path segment, removes control and bidirectional-override characters, caps the length.
 */
export function sanitizeDisplayName(name: string): string {
  const lastSegment = name.split(/[\\/]/).pop() ?? "";
  const cleaned = lastSegment
    .replace(/[\u0000-\u001f\u007f‎‏‪-‮⁦-⁩]/g, "")
    .trim();
  const capped = Array.from(cleaned).slice(0, MAX_NAME_CHARS).join("");
  return capped.length > 0 ? capped : "image";
}

export type FileMeta = { name: string; type: string; size: number };
export type Existing = { prdImageCount: number; prdPdfCount: number; prdBytes: number; userCount: number };

const mb = (n: number) => `${n / (1024 * 1024)} MB`;

/** Checks the browser's claims about files it wants to upload. The bytes are checked again at finalize. */
export function validateUploadRequest(
  files: FileMeta[],
  existing: Existing,
): { ok: true } | { ok: false; error: string } {
  if (files.length === 0) return { ok: false, error: "Choose at least one file." };

  const allowed: readonly string[] = [...IMAGE_MIMES, PDF_MIME];
  let newImages = 0;
  let newPdfs = 0;
  for (const f of files) {
    const name = sanitizeDisplayName(f.name);
    if (!allowed.includes(f.type)) {
      return { ok: false, error: `“${name}” is not a PNG, JPEG, WebP or PDF file.` };
    }
    const mime = f.type as AttachmentMime;
    if (!Number.isFinite(f.size) || f.size < MIN_IMAGE_BYTES) {
      return { ok: false, error: `“${name}” is empty or too small to be a real file.` };
    }
    if (f.size > maxBytesFor(mime)) {
      return { ok: false, error: `“${name}” is larger than ${mb(maxBytesFor(mime))}.` };
    }
    if (kindOf(mime) === "pdf") newPdfs++;
    else newImages++;
  }
  if (existing.prdImageCount + newImages > MAX_IMAGES_PER_PRD) {
    return { ok: false, error: `A PRD can have at most ${MAX_IMAGES_PER_PRD} images.` };
  }
  if (existing.prdPdfCount + newPdfs > MAX_PDFS_PER_PRD) {
    return { ok: false, error: `A PRD can have at most ${MAX_PDFS_PER_PRD} PDFs.` };
  }
  const batchBytes = files.reduce((sum, f) => sum + f.size, 0);
  if (existing.prdBytes + batchBytes > MAX_BYTES_PER_PRD) {
    return { ok: false, error: `A PRD's attachments can total at most ${mb(MAX_BYTES_PER_PRD)}.` };
  }
  if (existing.userCount + files.length > MAX_ATTACHMENTS_PER_USER) {
    return { ok: false, error: `You can keep at most ${MAX_ATTACHMENTS_PER_USER} attachments. Remove some first.` };
  }
  return { ok: true };
}

/**
 * Reads the result of storage's `exists(path)`. For a missing object it returns `data: false` TOGETHER WITH a
 * NoSuchKey error, so "any error means unsure" would never find a missing file. Only a clear "not found"
 * counts as missing; a network or server failure (anything else) stays unsure, so a row is never dropped by mistake.
 */
export function isObjectMissing(result: {
  data: boolean | null;
  error: { code?: string; statusCode?: string | number; message?: string } | null;
}): boolean {
  if (result.data !== false) return false;
  const { error } = result;
  return error === null || error.code === "NoSuchKey" || String(error.statusCode) === "404";
}

/** A clear "that object does not exist" from storage. A network error or a 5xx is NOT this, so a good file is never discarded for it. */
export function isNotFoundError(error: { code?: string; statusCode?: string | number; message?: string } | null): boolean {
  if (!error) return false;
  return error.code === "NoSuchKey" || String(error.statusCode) === "404" || /not found/i.test(error.message ?? "");
}

/**
 * A stored object must be exactly as large as its row says and within the image cap. A row is written by the
 * user, so its declared size alone proves nothing: a forged row could claim 12 bytes for a 10 MB object.
 */
export function attachmentBytesOk(actualBytes: number, declaredBytes: number, mime: AttachmentMime): boolean {
  return actualBytes === declaredBytes && actualBytes >= MIN_IMAGE_BYTES && actualBytes <= maxBytesFor(mime);
}

/**
 * Checked from row metadata BEFORE any file is downloaded for an AI reply. Rows can be inserted directly
 * through the API, so the limits are enforced here and in the database, not only when uploading.
 */
export function checkReplyAttachments(
  files: { sizeBytes: number; mime: AttachmentMime }[],
): { ok: true } | { ok: false; error: string } {
  const pdfs = files.filter((f) => kindOf(f.mime) === "pdf").length;
  if (files.length - pdfs > MAX_IMAGES_PER_PRD || pdfs > MAX_PDFS_PER_PRD) {
    return {
      ok: false,
      error: `This PRD has too many attachments (at most ${MAX_IMAGES_PER_PRD} images and ${MAX_PDFS_PER_PRD} PDFs). Remove some and try again.`,
    };
  }
  if (files.reduce((sum, f) => sum + f.sizeBytes, 0) > MAX_BYTES_PER_PRD) {
    return { ok: false, error: `This PRD's attachments are over ${mb(MAX_BYTES_PER_PRD)}. Remove some and try again.` };
  }
  return { ok: true };
}

/** Stored objects that no attachments row points at. A signed upload URL can recreate a deleted object, so cleanup cannot rely on rows. */
export function orphanPaths(storedPaths: string[], rowPaths: string[]): string[] {
  const known = new Set(rowPaths);
  return storedPaths.filter((p) => !known.has(p));
}

/**
 * Two upload requests can both pass the limit check. `siblings` is every row of the PRD ordered by created_at then id;
 * the earlier rows win, per kind, and the running total of bytes must stay within the PRD cap. True means "remove this one".
 */
export function isSurplusSibling(
  siblings: { id: string; sizeBytes: number; mime: AttachmentMime }[],
  id: string,
): boolean {
  let running = 0;
  let images = 0;
  let pdfs = 0;
  for (const s of siblings) {
    running += s.sizeBytes;
    if (kindOf(s.mime) === "pdf") pdfs++;
    else images++;
    if (s.id === id) {
      const overKind = kindOf(s.mime) === "pdf" ? pdfs > MAX_PDFS_PER_PRD : images > MAX_IMAGES_PER_PRD;
      return overKind || running > MAX_BYTES_PER_PRD;
    }
  }
  return false;
}
