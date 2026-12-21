// The embeddings API response and the pgvector text form. Pure and import-free so plain Node can test it.

/** Keep in step with the vector(1536) column in supabase/migrations/20261221000000_knowledge.sql. */
export const EMBEDDING_MODEL = "openai/text-embedding-3-small";
export const EMBEDDING_DIMENSIONS = 1536;

/** The vectors in request order, or null when the response is not exactly what was asked for. Nothing half-valid is returned. */
export function parseEmbeddingResponse(json: unknown, expectedCount: number): number[][] | null {
  if (typeof json !== "object" || json === null) return null;
  const data = (json as { data?: unknown }).data;
  if (!Array.isArray(data) || data.length !== expectedCount) return null;

  const out: (number[] | undefined)[] = new Array(expectedCount).fill(undefined);
  for (const entry of data) {
    if (typeof entry !== "object" || entry === null) return null;
    const { index, embedding } = entry as { index?: unknown; embedding?: unknown };
    if (typeof index !== "number" || !Number.isInteger(index) || index < 0 || index >= expectedCount) return null;
    if (out[index] !== undefined) return null; // duplicate index
    if (!Array.isArray(embedding) || embedding.length !== EMBEDDING_DIMENSIONS) return null;
    if (!embedding.every((n) => typeof n === "number" && Number.isFinite(n))) return null;
    out[index] = embedding as number[];
  }
  return out as number[][];
}

/** "[0.1,0.2,...]", the text form pgvector accepts. Throws on a number that is not finite. */
export function toVectorLiteral(v: number[]): string {
  if (!v.every((n) => Number.isFinite(n))) throw new Error("vector contains a number that is not finite");
  return `[${v.join(",")}]`;
}
