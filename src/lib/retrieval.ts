import "server-only";
import { countKnowledgeChunks, matchKnowledgeChunks } from "@/lib/data";
import { MATCHES_PER_QUERY, RETRIEVAL_TIMEOUT_MS } from "@/lib/limits";
import { OpenRouterError, embedTexts } from "@/lib/openrouter";
import { mergeMatches, type Match } from "@/lib/rag-text";

/**
 * Finds the passages of the signed-in user's product documents that match the queries (PRD sections, or a question).
 * Never throws and never takes longer than RETRIEVAL_TIMEOUT_MS: when anything goes wrong it returns
 * `failed: true`, and the caller answers without documents and says so. An empty library returns at once with no
 * embedding call, so users without documents pay nothing for this feature.
 */
export async function retrieveContext(queries: string[]): Promise<{ matches: Match[]; failed: boolean }> {
  const texts = queries.map((q) => q.trim()).filter(Boolean);
  if (texts.length === 0) return { matches: [], failed: false };

  const signal = AbortSignal.timeout(RETRIEVAL_TIMEOUT_MS);
  const work = (async () => {
    if ((await countKnowledgeChunks()) === 0) return [] as Match[];
    const vectors = await embedTexts(texts, signal); // one batched call for all queries
    const perQuery = await Promise.all(vectors.map((v) => matchKnowledgeChunks(v, MATCHES_PER_QUERY)));
    return mergeMatches(perQuery);
  })();
  // The database calls take no abort signal, so the deadline is a race.
  const deadline = new Promise<never>((_, reject) => {
    signal.addEventListener("abort", () => reject(new Error("retrieval timed out")), { once: true });
  });
  work.catch(() => {}); // if the deadline wins, a late failure of `work` must not become an unhandled rejection

  try {
    return { matches: await Promise.race([work, deadline]), failed: false };
  } catch (err) {
    // Codes and statuses only: never the PRD or document text.
    console.error("[retrieval] failed:", err instanceof OpenRouterError ? `status ${err.status}` : err instanceof Error ? err.message : "unknown error");
    return { matches: [], failed: true };
  }
}
