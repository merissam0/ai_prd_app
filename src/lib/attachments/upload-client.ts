import { finalizeAttachmentAction } from "@/app/prds/attachment-actions";
import type { UploadSlot } from "@/lib/attachments/store";

// Browser side of an upload: PUT each file straight to storage with its one-use signed URL, then ask the
// server to check the real bytes (finalize). Only types are imported from the server-only store.

export type UploadFailure = { name: string; error: string };

export const toMeta = (f: File) => ({ name: f.name, type: f.type, size: f.size });

/** Uploads `files[i]` to `slots[i]`. Resolves with the files that did not make it (empty = all good). */
export async function uploadAll(slots: Pick<UploadSlot, "attachmentId" | "name" | "signedUrl">[], files: File[]): Promise<UploadFailure[]> {
  const results = await Promise.all(
    slots.map(async (slot, i): Promise<UploadFailure | null> => {
      let putError: string | null = null;
      try {
        const res = await fetch(slot.signedUrl, {
          method: "PUT",
          headers: { "content-type": files[i].type },
          body: files[i],
        });
        if (!res.ok) putError = `“${slot.name}” could not be uploaded.`;
      } catch {
        putError = `“${slot.name}” could not be uploaded. Check your connection.`;
      }
      // Finalize even after a failed PUT: it removes the unused row. A bad file is deleted server-side.
      const checked = await finalizeAttachmentAction(slot.attachmentId);
      if (putError) return { name: slot.name, error: putError };
      if (!checked.ok) return { name: slot.name, error: checked.error };
      return null;
    }),
  );
  return results.filter((r): r is UploadFailure => r !== null);
}
