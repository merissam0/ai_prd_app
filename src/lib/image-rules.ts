// Pure rules about image files. Import-free so the server, the browser and plain Node tests can all use it.
// The type is decided by the file's first bytes, never by its declared type or name (both come from the client).

export type SniffedImage = "image/png" | "image/jpeg" | "image/webp";

const startsWith = (b: Uint8Array, sig: number[], at = 0) => b.length >= at + sig.length && sig.every((v, i) => b[at + i] === v);

export function sniffImage(bytes: Uint8Array): SniffedImage | null {
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "image/jpeg";
  // WebP is "RIFF" + 4 size bytes + "WEBP"; a bare RIFF can also be a WAV or AVI.
  if (startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)) return "image/webp";
  return null;
}

export function extensionFor(mime: SniffedImage): "png" | "jpg" | "webp" {
  return mime === "image/png" ? "png" : mime === "image/jpeg" ? "jpg" : "webp";
}

/** The size after shrinking the longest side to `longSide`: same ratio, never larger than the original, at least 1. */
export function fitWithin(width: number, height: number, longSide: number): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (longest <= longSide) return { width, height };
  const scale = longSide / longest;
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** Encoder quality to try when a result is still too big; null when there is nothing lower to try. */
export function nextQuality(q: number): number | null {
  const steps = [0.9, 0.8, 0.7, 0.6];
  const i = steps.findIndex((s) => Math.abs(s - q) < 1e-9);
  return i >= 0 && i < steps.length - 1 ? steps[i + 1] : null;
}
