// Pure attachment rules. This file imports nothing so the unit tests can run it with plain Node.
// Slice 1 (images). PDF support arrives in a later PR and extends these lists.

export const ATTACHMENT_BUCKET = "prd-attachments";
export const IMAGE_MIMES = ["image/png", "image/jpeg", "image/webp"] as const;
export type ImageMime = (typeof IMAGE_MIMES)[number];

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_IMAGES_PER_PRD = 6;
export const MAX_ATTACHMENTS_PER_USER = 100;
export const MAX_BYTES_PER_PRD = 20 * 1024 * 1024;
export const MAX_NAME_CHARS = 200;
/** Smallest byte count that can hold the signature checks below; anything smaller is not an image. */
export const MIN_IMAGE_BYTES = 12;

/** The real type of an image, decided from its first bytes, never from its name or declared type. */
export function sniffImage(bytes: Uint8Array): ImageMime | null {
  if (bytes.length < MIN_IMAGE_BYTES) return null;
  const startsWith = (sig: number[], at = 0) => sig.every((b, i) => bytes[at + i] === b);

  if (startsWith([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (startsWith([0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith([0x52, 0x49, 0x46, 0x46]) && startsWith([0x57, 0x45, 0x42, 0x50], 8)) return "image/webp";
  return null;
}

export function extensionFor(mime: ImageMime): "png" | "jpg" | "webp" {
  return mime === "image/png" ? "png" : mime === "image/jpeg" ? "jpg" : "webp";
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
export type Existing = { prdImageCount: number; prdBytes: number; userCount: number };

const mb = (n: number) => `${n / (1024 * 1024)} MB`;

/** Checks the browser's claims about files it wants to upload. The bytes are checked again at finalize. */
export function validateUploadRequest(
  files: FileMeta[],
  existing: Existing,
): { ok: true } | { ok: false; error: string } {
  if (files.length === 0) return { ok: false, error: "Choose at least one image." };

  for (const f of files) {
    const name = sanitizeDisplayName(f.name);
    if (!(IMAGE_MIMES as readonly string[]).includes(f.type)) {
      return { ok: false, error: `“${name}” is not a PNG, JPEG or WebP image.` };
    }
    if (!Number.isFinite(f.size) || f.size < MIN_IMAGE_BYTES) {
      return { ok: false, error: `“${name}” is empty or too small to be an image.` };
    }
    if (f.size > MAX_IMAGE_BYTES) {
      return { ok: false, error: `“${name}” is larger than ${mb(MAX_IMAGE_BYTES)}.` };
    }
  }
  if (existing.prdImageCount + files.length > MAX_IMAGES_PER_PRD) {
    return { ok: false, error: `A PRD can have at most ${MAX_IMAGES_PER_PRD} images.` };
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
export function attachmentBytesOk(actualBytes: number, declaredBytes: number): boolean {
  return actualBytes === declaredBytes && actualBytes >= MIN_IMAGE_BYTES && actualBytes <= MAX_IMAGE_BYTES;
}

/**
 * Checked from row metadata BEFORE any file is downloaded for an AI reply. Rows can be inserted directly
 * through the API, so the limits are enforced here and in the database, not only when uploading.
 */
export function checkReplyAttachments(files: { sizeBytes: number }[]): { ok: true } | { ok: false; error: string } {
  if (files.length > MAX_IMAGES_PER_PRD) {
    return { ok: false, error: `This PRD has more than ${MAX_IMAGES_PER_PRD} attachments. Remove some and try again.` };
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
