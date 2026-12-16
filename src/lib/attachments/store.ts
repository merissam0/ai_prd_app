import "server-only";
import { requireUser } from "@/lib/auth";
import {
  ATTACHMENT_BUCKET,
  attachmentBytesOk,
  extensionFor,
  isSurplusSibling,
  kindOf,
  isNotFoundError,
  isObjectMissing,
  orphanPaths,
  sanitizeDisplayName,
  sniffAttachment,
  validateUploadRequest,
  type FileMeta,
  type AttachmentKind,
  type AttachmentMime,
} from "@/lib/attachments/rules";

// All attachment database and storage access lives here, like data.ts for the rest of the app.
// Every function calls requireUser() first and talks to Supabase as the signed-in user, so Row Level
// Security and the storage policies enforce ownership too. The service_role key is never used.
// A user-supplied name is display-only: object paths are built from ids and the sniffed type.

export type Attachment = {
  id: string;
  prdId: string;
  kind: AttachmentKind;
  mime: AttachmentMime;
  sizeBytes: number;
  name: string;
  path: string;
};

type Row = {
  id: string;
  prd_id: string;
  mime: AttachmentMime;
  size_bytes: number;
  original_name: string;
  storage_path: string;
};

const COLUMNS = "id, prd_id, mime, size_bytes, original_name, storage_path";
/** A signed upload URL lives two hours, so a row older than this with no object was abandoned. */
const STALE_AFTER_MS = 2 * 60 * 60 * 1000;
const SWEEP_BATCH = 50;

const toAttachment = (r: Row): Attachment => ({
  id: r.id,
  prdId: r.prd_id,
  kind: kindOf(r.mime),
  mime: r.mime,
  sizeBytes: r.size_bytes,
  name: r.original_name,
  path: r.storage_path,
});

/** Thrown when an attachment's file is missing or is not the image type it claims to be. */
export class AttachmentUnavailableError extends Error {
  readonly fileName: string;
  constructor(fileName: string) {
    super(`Attachment unavailable: ${fileName}`);
    this.fileName = fileName;
  }
}

export type UploadSlot = { attachmentId: string; name: string; signedUrl: string };

/**
 * Step 1 of an upload. Checks the limits, creates one row per file, and returns a one-use signed URL
 * per file for the browser to PUT to. Nothing is trusted yet: finalizeUpload checks the real bytes.
 */
export async function requestUploads(
  prdId: string,
  files: FileMeta[],
): Promise<{ ok: true; uploads: UploadSlot[] } | { ok: false; error: string }> {
  const { supabase, user } = await requireUser();
  const bucket = supabase.storage.from(ATTACHMENT_BUCKET);

  const { data: prd, error: prdError } = await supabase.from("prds").select("id").eq("id", prdId).maybeSingle();
  if (prdError) throw new Error(`requestUploads failed: ${prdError.code}`);
  if (!prd) return { ok: false, error: "That PRD was not found." };

  await sweepStaleRows();
  await reapOrphanObjects(prdId);

  const { count: userCount, error: countError } = await supabase
    .from("attachments")
    .select("id", { count: "exact", head: true });
  if (countError) throw new Error(`requestUploads failed: ${countError.code}`);
  const { data: existing, error: existingError } = await supabase
    .from("attachments")
    .select("size_bytes, mime")
    .eq("prd_id", prdId);
  if (existingError) throw new Error(`requestUploads failed: ${existingError.code}`);

  const check = validateUploadRequest(files, {
    prdImageCount: existing.filter((r) => kindOf(r.mime as AttachmentMime) === "image").length,
    prdPdfCount: existing.filter((r) => kindOf(r.mime as AttachmentMime) === "pdf").length,
    prdBytes: existing.reduce((sum, r) => sum + (r.size_bytes as number), 0),
    userCount: userCount ?? 0,
  });
  if (!check.ok) return check;

  const rows = files.map((f) => {
    const id = crypto.randomUUID();
    const mime = f.type as AttachmentMime;
    return {
      id,
      user_id: user.id,
      prd_id: prdId,
      kind: kindOf(mime),
      mime,
      size_bytes: f.size,
      original_name: sanitizeDisplayName(f.name),
      storage_path: `${user.id}/${prdId}/${id}.${extensionFor(mime)}`,
    };
  });
  const { error: insertError } = await supabase.from("attachments").insert(rows);
  // 23514: the database's own cap (a trigger) refused the rows, for example when two requests raced.
  if (insertError?.code === "23514") return { ok: false, error: "Attachment limit reached for this PRD. Remove some first." };
  if (insertError) throw new Error(`requestUploads insert failed: ${insertError.code}`);

  const uploads: UploadSlot[] = [];
  for (const row of rows) {
    const { data, error } = await bucket.createSignedUploadUrl(row.storage_path);
    if (error || !data) {
      console.error("[attachments] signed upload URL failed");
      await supabase.from("attachments").delete().in("id", rows.map((r) => r.id));
      return { ok: false, error: "Could not start the upload. Please try again." };
    }
    uploads.push({ attachmentId: row.id, name: row.original_name, signedUrl: data.signedUrl });
  }
  return { ok: true, uploads };
}

/** Removes this user's rows older than two hours whose file never arrived, so they cannot pile up. */
async function sweepStaleRows(): Promise<void> {
  const { supabase } = await requireUser();
  const cutoff = new Date(Date.now() - STALE_AFTER_MS).toISOString();
  const { data, error } = await supabase
    .from("attachments")
    .select("id, storage_path")
    .lt("created_at", cutoff)
    .limit(SWEEP_BATCH);
  if (error) throw new Error(`sweepStaleRows failed: ${error.code}`);

  const bucket = supabase.storage.from(ATTACHMENT_BUCKET);
  for (const row of data) {
    const result = await bucket.exists(row.storage_path as string);
    if (isObjectMissing(result)) await supabase.from("attachments").delete().eq("id", row.id);
  }
}

/** Every object path currently stored in this user's folder for the PRD. */
async function listStoredPaths(prdId: string): Promise<string[]> {
  const { supabase, user } = await requireUser();
  const prefix = `${user.id}/${prdId}`;
  const { data, error } = await supabase.storage.from(ATTACHMENT_BUCKET).list(prefix, { limit: 100 });
  if (error) throw new Error("listStoredPaths failed: storage");
  return data.map((o) => `${prefix}/${o.name}`);
}

/**
 * A signed upload URL keeps working for two hours even after its row and file were deleted, so a late PUT can
 * recreate a file nothing points at. Cleanup therefore cannot be driven by rows alone: delete stored files in
 * this PRD's folder that have no row. A real in-flight upload always has its row, so it is never touched.
 */
async function reapOrphanObjects(prdId: string): Promise<void> {
  const { supabase } = await requireUser();
  const [stored, rows] = await Promise.all([
    listStoredPaths(prdId),
    supabase.from("attachments").select("storage_path").eq("prd_id", prdId),
  ]);
  if (rows.error) throw new Error(`reapOrphanObjects failed: ${rows.error.code}`);
  const orphans = orphanPaths(stored, rows.data.map((r) => r.storage_path as string));
  if (orphans.length > 0) await supabase.storage.from(ATTACHMENT_BUCKET).remove(orphans);
}

async function loadRow(attachmentId: string): Promise<Row | null> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase.from("attachments").select(COLUMNS).eq("id", attachmentId).maybeSingle();
  if (error) throw new Error(`loadRow failed: ${error.code}`);
  return (data as Row | null) ?? null;
}

async function discard(row: Row): Promise<void> {
  const { supabase } = await requireUser();
  const { error: objectError } = await supabase.storage.from(ATTACHMENT_BUCKET).remove([row.storage_path]);
  if (objectError) console.error("[attachments] object cleanup failed");
  const { error: rowError } = await supabase.from("attachments").delete().eq("id", row.id);
  if (rowError) console.error("[attachments] row cleanup failed:", rowError.code);
}

type Downloaded = { kind: "ok"; bytes: Uint8Array } | { kind: "missing" } | { kind: "error" };

async function download(path: string): Promise<Downloaded> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase.storage.from(ATTACHMENT_BUCKET).download(path);
  if (error) {
    // The error carries the HTTP response in `originalError` for storage failures; classify what we can see.
    const info = error as { name?: string; message?: string; statusCode?: string | number; code?: string };
    return isNotFoundError(info) ? { kind: "missing" } : { kind: "error" };
  }
  if (!data) return { kind: "error" };
  return { kind: "ok", bytes: new Uint8Array(await data.arrayBuffer()) };
}

/**
 * Step 3 of an upload. Reads the stored object and checks its real size and real type against the row.
 * A file that fails (or that would exceed the PRD's limits after a race) is deleted, object and row.
 */
export async function finalizeUpload(
  attachmentId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { supabase } = await requireUser();
  const row = await loadRow(attachmentId);
  if (!row) return { ok: false, error: "That attachment was not found." };
  const name = row.original_name;

  const got = await download(row.storage_path);
  if (got.kind === "error") {
    // A network or server hiccup says nothing about the file: keep it and let the user retry.
    return { ok: false, error: `Could not check “${name}” right now. Please try again.` };
  }
  if (got.kind === "missing") {
    await discard(row);
    return { ok: false, error: `The upload of “${name}” did not complete. Please try again.` };
  }
  const bytes = got.bytes;
  if (!attachmentBytesOk(bytes.length, row.size_bytes, row.mime) || sniffAttachment(bytes) !== row.mime) {
    await discard(row);
    return { ok: false, error: `“${name}” is not a valid ${row.mime === "application/pdf" ? "PDF" : row.mime.replace("image/", "").toUpperCase() + " image"}.` };
  }

  // Two requests can both pass the limit check. Earlier rows win, per kind, so the surplus is removed here.
  const { data: siblings, error } = await supabase
    .from("attachments")
    .select("id, size_bytes, mime")
    .eq("prd_id", row.prd_id)
    .order("created_at", { ascending: true })
    .order("id", { ascending: true });
  if (error) throw new Error(`finalizeUpload failed: ${error.code}`);
  const ordered = siblings.map((r) => ({ id: r.id as string, sizeBytes: r.size_bytes as number, mime: r.mime as AttachmentMime }));
  if (isSurplusSibling(ordered, row.id)) {
    await discard(row);
    return { ok: false, error: `“${name}” would put this PRD over its attachment limit.` };
  }
  return { ok: true };
}

export async function listAttachments(prdId: string): Promise<Attachment[]> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase
    .from("attachments")
    .select(COLUMNS)
    .eq("prd_id", prdId)
    .order("created_at", { ascending: true })
    .order("id", { ascending: true });
  if (error) throw new Error(`listAttachments failed: ${error.code}`);
  return (data as Row[]).map(toAttachment);
}

/** The attachment as an Attachment, or null when it does not exist or is not the caller's. */
export async function getAttachment(attachmentId: string): Promise<Attachment | null> {
  const row = await loadRow(attachmentId);
  return row ? toAttachment(row) : null;
}

/** Deletes the file first, then the row, so a failure never leaves a file with no row to find it by. */
export async function removeAttachment(attachmentId: string): Promise<void> {
  const { supabase } = await requireUser();
  const row = await loadRow(attachmentId);
  if (!row) return;
  const { error: objectError } = await supabase.storage.from(ATTACHMENT_BUCKET).remove([row.storage_path]);
  if (objectError) throw new Error("removeAttachment failed: storage");
  const { error } = await supabase.from("attachments").delete().eq("id", attachmentId);
  if (error) throw new Error(`removeAttachment failed: ${error.code}`);
}

/** Deletes every file of a PRD. Rows go with the PRD itself (cascade), so call this before deletePrd. */
export async function removeAllForPrd(prdId: string): Promise<void> {
  const { supabase } = await requireUser();
  // List the folder rather than the rows: it also catches files that have no row (see reapOrphanObjects).
  const paths = await listStoredPaths(prdId);
  if (paths.length === 0) return;
  const { error } = await supabase.storage.from(ATTACHMENT_BUCKET).remove(paths);
  if (error) throw new Error("removeAllForPrd failed: storage");
}

/**
 * The file's bytes, re-checked on every use: the stored object must exist and its real type must match
 * the row. Anything else throws AttachmentUnavailableError, so a bad file is never served or sent to the model.
 */
export async function readAttachmentBytes(a: Attachment): Promise<{ bytes: Uint8Array; mime: AttachmentMime }> {
  // A row is user-written: refuse an absurd declared size before downloading anything.
  if (!attachmentBytesOk(a.sizeBytes, a.sizeBytes, a.mime)) throw new AttachmentUnavailableError(a.name);
  const got = await download(a.path);
  if (got.kind !== "ok" || !attachmentBytesOk(got.bytes.length, a.sizeBytes, a.mime)) throw new AttachmentUnavailableError(a.name);
  const sniffed = sniffAttachment(got.bytes);
  if (!sniffed || sniffed !== a.mime) throw new AttachmentUnavailableError(a.name);
  return { bytes: got.bytes, mime: sniffed };
}
