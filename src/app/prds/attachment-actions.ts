"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { finalizeUpload, getAttachment, removeAttachment, requestUploads, type UploadSlot } from "@/lib/attachments/store";
import { fileListSchema } from "@/lib/schemas";

// Public POST endpoints: each re-checks the session, validates its input, and delegates to the store,
// which checks ownership again (Row Level Security is the final lock).

type Result = { ok: true } | { ok: false; error: string };
const BAD_INPUT = { ok: false, error: "That request could not be read." } as const;

export async function requestAttachmentUploadsAction(
  prdId: string,
  files: unknown,
): Promise<{ ok: true; uploads: UploadSlot[] } | { ok: false; error: string }> {
  await requireUser();
  const id = z.uuid().safeParse(prdId);
  const list = fileListSchema.safeParse(files);
  if (!id.success || !list.success) return BAD_INPUT;
  return requestUploads(id.data, list.data);
}

export async function finalizeAttachmentAction(attachmentId: string): Promise<Result> {
  await requireUser();
  const id = z.uuid().safeParse(attachmentId);
  if (!id.success) return BAD_INPUT;
  const result = await finalizeUpload(id.data);
  if (result.ok) {
    const a = await getAttachment(id.data);
    if (a) revalidatePath(`/prds/${a.prdId}`);
  }
  return result;
}

export async function removeAttachmentAction(attachmentId: string): Promise<Result> {
  await requireUser();
  const id = z.uuid().safeParse(attachmentId);
  if (!id.success) return BAD_INPUT;
  const a = await getAttachment(id.data);
  await removeAttachment(id.data);
  if (a) revalidatePath(`/prds/${a.prdId}`);
  return { ok: true };
}
