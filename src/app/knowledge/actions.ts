"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { CREDITS_MESSAGE, classifyOpenRouterStatus } from "@/lib/ai-errors";
import { requireUser } from "@/lib/auth";
import {
  countKnowledgeChunks,
  countKnowledgeDocs,
  createKnowledgeDoc,
  deleteKnowledgeDoc,
  reserveDocUpload,
} from "@/lib/data";
import { knowledgeDocSchema } from "@/lib/knowledge-schema";
import { DAILY_DOC_UPLOADS, MAX_CHUNKS_PER_USER, MAX_DOCS_PER_USER } from "@/lib/limits";
import { OpenRouterError, embedTexts } from "@/lib/openrouter";
import { chunkText } from "@/lib/rag-text";
import type { FormState } from "@/lib/schemas";

// Server Actions are public POST endpoints: each one re-checks the session itself and validates its input.

const EMBED_TIMEOUT_MS = 30_000;

export async function addKnowledgeDocAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireUser();
  const raw = { title: String(formData.get("title") ?? ""), content: String(formData.get("content") ?? "") };
  const parsed = knowledgeDocSchema.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0].message, values: raw };

  if ((await countKnowledgeDocs()) >= MAX_DOCS_PER_USER) {
    return { error: `You can keep up to ${MAX_DOCS_PER_USER} documents. Delete one to add another.`, values: raw };
  }
  const chunks = chunkText(parsed.data.content);
  if (chunks.length === 0) return { error: "That document has no text to use.", values: raw };
  // Friendly check before anything is paid or reserved (the database trigger stays the real limit).
  if ((await countKnowledgeChunks()) + chunks.length > MAX_CHUNKS_PER_USER) {
    return { error: "Your library is full. Delete a document to add another.", values: raw };
  }
  // Reserved BEFORE the paid embedding call; adding and deleting in a loop cannot reset it.
  if (!(await reserveDocUpload())) {
    return { error: `Daily limit of ${DAILY_DOC_UPLOADS} documents added reached. Try again tomorrow (UTC).`, values: raw };
  }

  try {
    const vectors = await embedTexts(
      chunks.map((c) => c.content),
      AbortSignal.timeout(EMBED_TIMEOUT_MS),
    );
    await createKnowledgeDoc({
      title: parsed.data.title,
      charCount: parsed.data.content.length,
      chunks: chunks.map((c, i) => ({ content: c.content, embedding: vectors[i] })),
    });
  } catch (err) {
    // Codes and statuses only: never the document text.
    console.error("[knowledge] add failed:", err instanceof OpenRouterError ? `status ${err.status}` : err instanceof Error ? err.message : "unknown error");
    if (err instanceof OpenRouterError && classifyOpenRouterStatus(err.status) === "credits") {
      return { error: CREDITS_MESSAGE, values: raw };
    }
    if (err instanceof Error && err.message.includes("23514")) {
      return { error: "A storage limit was reached (documents or passages). Delete a document and try again.", values: raw };
    }
    return { error: "The document could not be processed right now, so nothing was saved. Please try again.", values: raw };
  }
  revalidatePath("/knowledge");
  return { notice: `Added “${parsed.data.title}” (${chunks.length} ${chunks.length === 1 ? "passage" : "passages"}).` };
}

export async function deleteKnowledgeDocAction(formData: FormData) {
  await requireUser();
  const id = z.uuid().safeParse(formData.get("docId"));
  if (id.success) await deleteKnowledgeDoc(id.data);
  revalidatePath("/knowledge");
}
