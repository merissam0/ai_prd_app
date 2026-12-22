import "server-only";
import { randomUUID } from "node:crypto";
import { requireUser } from "@/lib/auth";
import { toVectorLiteral } from "@/lib/embedding-format";
import { extensionFor } from "@/lib/image-rules";
import { CONTEXT_MESSAGES, type ImageMime } from "@/lib/limits";
import type { Match } from "@/lib/rag-text";
import type { Persona } from "@/lib/schemas";

// All database access lives here. Each function:
//   1. calls requireUser() (re-validates the session, never trusts the caller), and
//   2. queries as the signed-in user, so Row Level Security also enforces ownership.
// The service_role key is never used.

export type PrdSummary = { id: string; title: string; persona: Persona; created_at: string };
export type PrdVersion = { id: string; version_number: number; content: string };
export type StoredMessage = {
  id: string;
  role: "user" | "assistant";
  persona: Persona | null;
  content: string;
  model: string | null;
  prompt_tokens: number | null;
  completion_tokens: number | null;
  /** The cost OpenRouter reported for this reply in USD; null for older replies or when none was reported. */
  cost_usd: number | null;
  /** Storage path and type of the image attached to this (user) message, if any. */
  image_path: string | null;
  image_mime: string | null;
  /** Titles of the product documents consulted for this reply (assistant messages only). */
  sources: string[] | null;
  created_at: string;
};

const PRD_COLUMNS = "id, title, persona, created_at";
const MESSAGE_COLUMNS = "id, role, persona, content, model, prompt_tokens, completion_tokens, cost_usd, image_path, image_mime, sources, created_at";

export async function listPrds(): Promise<PrdSummary[]> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase
    .from("prds")
    .select(PRD_COLUMNS)
    .order("created_at", { ascending: false });
  if (error) throw new Error(`listPrds failed: ${error.code}`);
  return data as PrdSummary[];
}

/**
 * The PRD plus its latest version, or null when it doesn't exist OR belongs to someone else
 * (RLS hides it, so both cases look identical to the caller).
 */
export async function getPrdWithLatestVersion(
  prdId: string,
): Promise<{ prd: PrdSummary; version: PrdVersion } | null> {
  const { supabase } = await requireUser();
  const [prdResult, versionResult] = await Promise.all([
    supabase.from("prds").select(PRD_COLUMNS).eq("id", prdId).maybeSingle(),
    supabase
      .from("prd_versions")
      .select("id, version_number, content")
      .eq("prd_id", prdId)
      .order("version_number", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  if (prdResult.error) throw new Error(`getPrd failed: ${prdResult.error.code}`);
  if (versionResult.error) throw new Error(`getLatestVersion failed: ${versionResult.error.code}`);
  if (!prdResult.data || !versionResult.data) return null;
  return { prd: prdResult.data as PrdSummary, version: versionResult.data as PrdVersion };
}

/** Whole thread, oldest to newest. */
export async function listMessages(prdId: string): Promise<StoredMessage[]> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase
    .from("messages")
    .select(MESSAGE_COLUMNS)
    .eq("prd_id", prdId)
    .order("created_at", { ascending: true });
  if (error) throw new Error(`listMessages failed: ${error.code}`);
  return data as StoredMessage[];
}

/**
 * What the model should see: the thread's very first message (the opening review) pinned in front,
 * then the most recent CONTEXT_MESSAGES. The pin keeps the review in context however long the thread gets.
 */
export async function listContextMessages(prdId: string): Promise<StoredMessage[]> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase
    .from("messages")
    .select(MESSAGE_COLUMNS)
    .eq("prd_id", prdId)
    .order("created_at", { ascending: false })
    .limit(CONTEXT_MESSAGES);
  if (error) throw new Error(`listContextMessages failed: ${error.code}`);
  const recent = (data as StoredMessage[]).reverse();

  // A shorter result means the window already holds the whole thread, opening review included.
  if (recent.length < CONTEXT_MESSAGES) return recent;

  const { data: firstRow, error: firstError } = await supabase
    .from("messages")
    .select(MESSAGE_COLUMNS)
    .eq("prd_id", prdId)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (firstError) throw new Error(`listContextMessages failed: ${firstError.code}`);
  const first = firstRow as StoredMessage | null;
  if (!first || recent.some((m) => m.id === first.id)) return recent;

  // The window starts mid-thread. Begin it at a user turn so roles alternate after the pinned review.
  const firstUser = recent.findIndex((m) => m.role === "user");
  return [first, ...(firstUser === -1 ? [] : recent.slice(firstUser))];
}

export async function createPrd(input: {
  title: string;
  content: string;
  persona: Persona;
}): Promise<string> {
  const { supabase, user } = await requireUser();

  const { data: prd, error: prdError } = await supabase
    .from("prds")
    .insert({ user_id: user.id, title: input.title, persona: input.persona })
    .select("id")
    .single();
  if (prdError) throw new Error(`createPrd failed: ${prdError.code}`);

  const { error: versionError } = await supabase
    .from("prd_versions")
    .insert({ user_id: user.id, prd_id: prd.id, version_number: 1, content: input.content });
  if (versionError) {
    // Don't leave an empty PRD behind. (Two inserts, not one transaction: a failure here is rare.)
    const { error: cleanupError } = await supabase.from("prds").delete().eq("id", prd.id);
    if (cleanupError) console.error("[data] orphan PRD cleanup failed:", cleanupError.code);
    throw new Error(`createPrd version failed: ${versionError.code}`);
  }
  return prd.id;
}

export type NewMessage = {
  /** Set when the id must be known before saving (an image is stored under the message id). */
  id?: string;
  imagePath?: string;
  imageMime?: string;
  prdId: string;
  versionId: string;
  role: "user" | "assistant";
  persona?: Persona;
  content: string;
  model?: string;
  promptTokens?: number | null;
  completionTokens?: number | null;
  costUsd?: number | null;
  /** Titles of the product documents consulted (assistant messages). */
  sources?: string[];
  /** Explicit so a user message and its reply, saved together, keep their real order. */
  createdAt: Date;
};

/** Saves one or more messages in a single statement, so they land together or not at all. */
export async function addMessages(messages: NewMessage[]): Promise<void> {
  const { supabase, user } = await requireUser();
  const { error } = await supabase.from("messages").insert(
    messages.map((m) => ({
      // Every row gets an id here: in one bulk insert, a row without the key would be sent as NULL, not the default.
      id: m.id ?? randomUUID(),
      image_path: m.imagePath ?? null,
      image_mime: m.imageMime ?? null,
      user_id: user.id,
      prd_id: m.prdId,
      version_id: m.versionId,
      role: m.role,
      persona: m.persona ?? null,
      content: m.content,
      model: m.model ?? null,
      prompt_tokens: m.promptTokens ?? null,
      completion_tokens: m.completionTokens ?? null,
      cost_usd: m.costUsd ?? null,
      sources: m.sources && m.sources.length > 0 ? m.sources : null,
      created_at: m.createdAt.toISOString(),
    })),
  );
  if (error) throw new Error(`addMessages failed: ${error.code}`);
}

/**
 * Atomically takes one of today's AI replies for this user, or returns false when the daily cap is
 * reached. Runs the database function public.reserve_ai_reply (count + insert under a per-user lock),
 * so parallel requests cannot all slip under the cap. Call it BEFORE the OpenRouter call. A failed AI
 * call still counts: usage rows are insert-only and deleting a PRD cannot reset them.
 */
export async function reserveReply(model: string): Promise<boolean> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase.rpc("reserve_ai_reply", { reply_model: model });
  if (error) throw new Error(`reserveReply failed: ${error.code}`);
  return data === true;
}

export async function countPrds(): Promise<number> {
  const { supabase } = await requireUser();
  const { count, error } = await supabase.from("prds").select("id", { count: "exact", head: true });
  if (error) throw new Error(`countPrds failed: ${error.code}`);
  return count ?? 0;
}

export async function deletePrd(prdId: string): Promise<void> {
  const { supabase } = await requireUser();
  // The stored images are not removed by the database cascade: list them first, delete the PRD, then clean up.
  const { data: imageRows, error: listError } = await supabase
    .from("messages")
    .select("image_path")
    .eq("prd_id", prdId)
    .not("image_path", "is", null);
  // Without the list the images could never be found again, so do not delete the PRD blind.
  if (listError) throw new Error(`deletePrd failed: ${listError.code}`);
  const { error } = await supabase.from("prds").delete().eq("id", prdId);
  if (error) throw new Error(`deletePrd failed: ${error.code}`);
  const paths = (imageRows ?? []).flatMap((r) => (typeof r.image_path === "string" ? [r.image_path] : []));
  if (paths.length > 0) await removeMessageImages(paths); // best effort: the PRD is already gone
}

// ---------------------------------------------------------------- message images (private bucket, owner folder)

const IMAGE_BUCKET = "message-images";

/** Stores an image under <user id>/<prd id>/<message id>.<ext> as the signed-in user; returns the path. */
export async function uploadMessageImage(input: {
  prdId: string;
  messageId: string;
  bytes: Uint8Array;
  mime: ImageMime;
}): Promise<string> {
  const { supabase, user } = await requireUser();
  const path = `${user.id}/${input.prdId}/${input.messageId}.${extensionFor(input.mime)}`;
  const { error } = await supabase.storage.from(IMAGE_BUCKET).upload(path, input.bytes, { contentType: input.mime, upsert: false });
  if (error) throw new Error(`uploadMessageImage failed: ${error.name}`);
  return path;
}

/** The image's bytes, or null when it is missing or not the signed-in user's (storage policies decide). */
export async function downloadMessageImage(path: string): Promise<Uint8Array | null> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase.storage.from(IMAGE_BUCKET).download(path);
  if (error || !data) return null;
  return new Uint8Array(await data.arrayBuffer());
}

/** Best effort: failures are logged by name and never thrown (the caller has already done what matters). */
export async function removeMessageImages(paths: string[]): Promise<void> {
  if (paths.length === 0) return;
  try {
    const { supabase } = await requireUser();
    const { error } = await supabase.storage.from(IMAGE_BUCKET).remove(paths);
    if (error) console.error("[data] removing message images failed:", error.name);
  } catch {
    // requireUser() redirects (throws) on a dead session; cleanup must never replace the caller's own outcome.
    console.error("[data] removing message images failed: no valid session");
  }
}

/** How many messages with an image the signed-in user has (for the friendly check before the paid call). */
export async function countMessageImages(): Promise<number> {
  const { supabase } = await requireUser();
  const { count, error } = await supabase.from("messages").select("id", { count: "exact", head: true }).not("image_path", "is", null);
  if (error) throw new Error(`countMessageImages failed: ${error.code}`);
  return count ?? 0;
}

/** The stored path and type of one message's image, or null (no image, or not the signed-in user's message). */
export async function getMessageImage(messageId: string): Promise<{ path: string; mime: string } | null> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase.from("messages").select("image_path, image_mime").eq("id", messageId).maybeSingle();
  if (error) throw new Error(`getMessageImage failed: ${error.code}`);
  return data?.image_path && data.image_mime ? { path: data.image_path, mime: data.image_mime } : null;
}

// ---------------------------------------------------------------- product documents (RAG)

export type KnowledgeDoc = { id: string; title: string; char_count: number; created_at: string; chunk_count: number };

/** The signed-in user's documents, newest first, each with its number of passages. */
export async function listKnowledgeDocs(): Promise<KnowledgeDoc[]> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase
    .from("knowledge_docs")
    .select("id, title, char_count, created_at")
    .order("created_at", { ascending: false });
  if (error) throw new Error(`listKnowledgeDocs failed: ${error.code}`);
  // The library is capped (a few hundred chunks), so counting them here is cheap.
  const { data: chunks, error: chunkError } = await supabase.from("knowledge_chunks").select("doc_id");
  if (chunkError) throw new Error(`listKnowledgeDocs failed: ${chunkError.code}`);
  const perDoc = new Map<string, number>();
  for (const c of chunks as { doc_id: string }[]) perDoc.set(c.doc_id, (perDoc.get(c.doc_id) ?? 0) + 1);
  return (data as Omit<KnowledgeDoc, "chunk_count">[]).map((d) => ({ ...d, chunk_count: perDoc.get(d.id) ?? 0 }));
}

/** How many documents the user has (cheap: a count, no rows). */
export async function countKnowledgeDocs(): Promise<number> {
  const { supabase } = await requireUser();
  const { count, error } = await supabase.from("knowledge_docs").select("id", { count: "exact", head: true });
  if (error) throw new Error(`countKnowledgeDocs failed: ${error.code}`);
  return count ?? 0;
}

/** How many passages the user's library holds. Zero means no retrieval work (and no embedding call) is needed. */
export async function countKnowledgeChunks(): Promise<number> {
  const { supabase } = await requireUser();
  const { count, error } = await supabase.from("knowledge_chunks").select("id", { count: "exact", head: true });
  if (error) throw new Error(`countKnowledgeChunks failed: ${error.code}`);
  return count ?? 0;
}

/** Atomically takes one of today's document uploads, or returns false at the daily cap (see reserve_doc_upload). */
export async function reserveDocUpload(): Promise<boolean> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase.rpc("reserve_doc_upload");
  if (error) throw new Error(`reserveDocUpload failed: ${error.code}`);
  return data === true;
}

/** Saves a document and its embedded passages. Two inserts, not one transaction: if the passages fail the document is removed again. */
export async function createKnowledgeDoc(input: {
  title: string;
  charCount: number;
  chunks: { content: string; embedding: number[] }[];
}): Promise<string> {
  const { supabase, user } = await requireUser();
  const { data: doc, error } = await supabase
    .from("knowledge_docs")
    .insert({ user_id: user.id, title: input.title, char_count: input.charCount })
    .select("id")
    .single();
  if (error || !doc) throw new Error(`createKnowledgeDoc failed: ${error?.code}`);

  const { error: chunkError } = await supabase.from("knowledge_chunks").insert(
    input.chunks.map((c, position) => ({
      user_id: user.id,
      doc_id: doc.id,
      position,
      content: c.content,
      embedding: toVectorLiteral(c.embedding),
    })),
  );
  if (chunkError) {
    const { error: cleanupError } = await supabase.from("knowledge_docs").delete().eq("id", doc.id);
    if (cleanupError) console.error("[data] orphan document cleanup failed:", cleanupError.code);
    throw new Error(`createKnowledgeDoc chunks failed: ${chunkError.code}`);
  }
  return doc.id;
}

export async function deleteKnowledgeDoc(id: string): Promise<void> {
  const { supabase } = await requireUser();
  const { error } = await supabase.from("knowledge_docs").delete().eq("id", id);
  if (error) throw new Error(`deleteKnowledgeDoc failed: ${error.code}`);
}

/** The passages of the signed-in user's library closest to one query vector (cosine). Row Level Security scopes it to the caller. */
export async function matchKnowledgeChunks(embedding: number[], count: number): Promise<Match[]> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase.rpc("match_knowledge_chunks", {
    query_embedding: toVectorLiteral(embedding),
    match_count: count,
  });
  if (error) throw new Error(`matchKnowledgeChunks failed: ${error.code}`);
  return (data as { chunk_id: string; doc_title: string; content: string; similarity: number }[]).map((r) => ({
    chunkId: r.chunk_id,
    docTitle: r.doc_title,
    content: r.content,
    similarity: r.similarity,
  }));
}
