import "server-only";
import { requireUser } from "@/lib/auth";
import { CONTEXT_MESSAGES } from "@/lib/limits";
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
  created_at: string;
};

const MESSAGE_COLUMNS = "id, role, persona, content, model, prompt_tokens, completion_tokens, created_at";

export async function listPrds(): Promise<PrdSummary[]> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase
    .from("prds")
    .select("id, title, persona, created_at")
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
    supabase.from("prds").select("id, title, persona, created_at").eq("id", prdId).maybeSingle(),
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
  const [recentResult, firstResult] = await Promise.all([
    supabase
      .from("messages")
      .select(MESSAGE_COLUMNS)
      .eq("prd_id", prdId)
      .order("created_at", { ascending: false })
      .limit(CONTEXT_MESSAGES),
    supabase
      .from("messages")
      .select(MESSAGE_COLUMNS)
      .eq("prd_id", prdId)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle(),
  ]);
  if (recentResult.error) throw new Error(`listContextMessages failed: ${recentResult.error.code}`);
  if (firstResult.error) throw new Error(`listContextMessages failed: ${firstResult.error.code}`);

  const recent = (recentResult.data as StoredMessage[]).reverse();
  const first = firstResult.data as StoredMessage | null;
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

export async function addMessage(input: {
  prdId: string;
  versionId: string;
  role: "user" | "assistant";
  persona?: Persona;
  content: string;
  model?: string;
  promptTokens?: number | null;
  completionTokens?: number | null;
}): Promise<void> {
  const { supabase, user } = await requireUser();
  const { error } = await supabase.from("messages").insert({
    user_id: user.id,
    prd_id: input.prdId,
    version_id: input.versionId,
    role: input.role,
    persona: input.persona ?? null,
    content: input.content,
    model: input.model ?? null,
    prompt_tokens: input.promptTokens ?? null,
    completion_tokens: input.completionTokens ?? null,
  });
  if (error) throw new Error(`addMessage failed: ${error.code}`);
}

/**
 * Records one AI reply for the daily cap. Lives in its own table (no foreign key to PRDs, no delete
 * policy) so deleting a PRD can never reset a user's usage.
 */
export async function recordUsage(input: {
  model: string;
  promptTokens: number | null;
  completionTokens: number | null;
}): Promise<void> {
  const { supabase, user } = await requireUser();
  const { error } = await supabase.from("ai_usage").insert({
    user_id: user.id,
    model: input.model,
    prompt_tokens: input.promptTokens,
    completion_tokens: input.completionTokens,
  });
  if (error) throw new Error(`recordUsage failed: ${error.code}`);
}

/** AI replies this user has received since 00:00 UTC today (one reply = one LLM call). */
export async function countRepliesToday(): Promise<number> {
  const { supabase } = await requireUser();
  const startOfDay = new Date();
  startOfDay.setUTCHours(0, 0, 0, 0);
  const { count, error } = await supabase
    .from("ai_usage")
    .select("id", { count: "exact", head: true })
    .gte("created_at", startOfDay.toISOString());
  if (error) throw new Error(`countRepliesToday failed: ${error.code}`);
  return count ?? 0;
}

export async function deletePrd(prdId: string): Promise<void> {
  const { supabase } = await requireUser();
  const { error } = await supabase.from("prds").delete().eq("id", prdId);
  if (error) throw new Error(`deletePrd failed: ${error.code}`);
}
