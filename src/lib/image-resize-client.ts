// Runs in the browser only (canvas). Shrinks a chosen image before upload: longest side at most MAX_IMAGE_LONG_SIDE,
// re-encoded as WebP (JPEG where WebP is not available). Re-encoding also drops EXIF data such as the GPS position.
// The server never trusts this: it checks the real bytes and the size again.
import { fitWithin, nextQuality } from "./image-rules.ts";
import { IMAGE_MIME_TYPES, MAX_IMAGE_BYTES, MAX_IMAGE_LONG_SIDE, MAX_IMAGE_ORIGINAL_BYTES } from "./limits.ts";

export type PreparedImage = { ok: true; blob: Blob } | { ok: false; error: string };

const toBlob = (canvas: HTMLCanvasElement, type: string, quality: number) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));

export async function prepareImageForUpload(file: File): Promise<PreparedImage> {
  if (!(IMAGE_MIME_TYPES as readonly string[]).includes(file.type)) {
    return { ok: false, error: "Choose a PNG, JPEG or WebP image." };
  }
  if (file.size > MAX_IMAGE_ORIGINAL_BYTES) {
    return { ok: false, error: `That image is larger than ${MAX_IMAGE_ORIGINAL_BYTES / 1024 / 1024} MB. Choose a smaller one.` };
  }
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file); // applies the photo's orientation
  } catch {
    return { ok: false, error: "That image could not be read. Try a PNG or JPEG." };
  }
  try {
    const { width, height } = fitWithin(bitmap.width, bitmap.height, MAX_IMAGE_LONG_SIDE);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return { ok: false, error: "That image could not be prepared in this browser." };
    ctx.drawImage(bitmap, 0, 0, width, height);

    let quality: number | null = 0.9;
    while (quality !== null) {
      let blob = await toBlob(canvas, "image/webp", quality);
      if (blob && blob.type !== "image/webp") {
        // No WebP encoder: JPEG has no transparency, so put the picture on white first.
        const flat = document.createElement("canvas");
        flat.width = width;
        flat.height = height;
        const flatCtx = flat.getContext("2d");
        if (flatCtx) {
          flatCtx.fillStyle = "#ffffff";
          flatCtx.fillRect(0, 0, width, height);
          flatCtx.drawImage(canvas, 0, 0);
          blob = await toBlob(flat, "image/jpeg", quality);
        }
      }
      if (!blob) return { ok: false, error: "That image could not be prepared in this browser." };
      if (blob.size <= MAX_IMAGE_BYTES) return { ok: true, blob };
      quality = nextQuality(quality);
    }
    return { ok: false, error: "That image is still too large after shrinking it. Choose a smaller one." };
  } finally {
    bitmap.close();
  }
}
