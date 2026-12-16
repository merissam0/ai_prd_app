import { z } from "zod";
import { AttachmentUnavailableError, getAttachment, readAttachmentBytes } from "@/lib/attachments/store";

// Serves one attachment to its owner. Files live in a private bucket, so the page never holds a storage URL:
// the browser asks this route, which checks ownership (Row Level Security via the user's session), re-checks
// the file's real type from its bytes, and only then sends it.

const notFound = () => new Response("Not found", { status: 404, headers: { "cache-control": "private, no-store" } });

export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  const id = z.uuid().safeParse((await ctx.params).id);
  if (!id.success) return notFound();

  // Signed-out visitors are redirected to /login (by the proxy, and by requireUser inside this call).
  // A missing row and another user's row look identical: RLS returns nothing for both.
  const attachment = await getAttachment(id.data);
  if (!attachment) return notFound();

  try {
    const { bytes, mime } = await readAttachmentBytes(attachment);
    return new Response(new Uint8Array(bytes), {
      headers: {
        // The type comes from the bytes, never from the stored name or the browser's claim.
        "content-type": mime,
        "content-length": String(bytes.length),
        "x-content-type-options": "nosniff",
        // Even if something ever slipped through as HTML or SVG, it could not run or load anything.
        "content-security-policy": "default-src 'none'; sandbox",
        "cache-control": "private, no-store",
        // PDFs are always a download, never rendered inside our origin. The name is fixed on purpose: the stored name is untrusted.
        ...(mime === "application/pdf" ? { "content-disposition": 'attachment; filename="attachment.pdf"' } : {}),
      },
    });
  } catch (err) {
    if (err instanceof AttachmentUnavailableError) return notFound();
    throw err;
  }
}
