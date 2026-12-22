import { z } from "zod";
import { getUserOrNull } from "@/lib/auth";
import { downloadMessageImage, getMessageImage } from "@/lib/data";
import { IMAGE_MIME_TYPES } from "@/lib/limits";

const NOT_FOUND = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });

/**
 * Serves the image attached to one message, to its owner only. Both reads (the message row and the stored object) run
 * as the signed-in user, so row-level security and the storage policies answer for anyone else with "not found"
 * (the same answer as for a message that does not exist, so ids reveal nothing).
 */
export async function GET(_request: Request, ctx: { params: Promise<{ messageId: string }> }): Promise<Response> {
  if (!(await getUserOrNull())) return new Response("Please sign in again.", { status: 401, headers: { "Cache-Control": "no-store" } });
  const { messageId } = await ctx.params;
  if (!z.uuid().safeParse(messageId).success) return NOT_FOUND();

  const image = await getMessageImage(messageId);
  // The stored type was checked by the database, but a response header is worth one more check.
  if (!image || !(IMAGE_MIME_TYPES as readonly string[]).includes(image.mime)) return NOT_FOUND();
  const bytes = await downloadMessageImage(image.path);
  if (!bytes) return NOT_FOUND();

  return new Response(bytes as BodyInit, {
    headers: {
      "Content-Type": image.mime,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
      "Content-Disposition": "inline",
    },
  });
}
