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

export async function listPrds(): Promise<PrdSummary[]> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase
    .from("prds")
    .select("id, title, persona, created_at")
    .order("created_at", { ascending: false });
  if (error) throw new Error(`listPrds failed: ${error.code}`);
  return data as PrdSummary[];
}

/** Returns null when the PRD doesn't exist OR belongs to someone else (RLS hides it). */
export async function getPrd(prdId: string): Promise<PrdSummary | null> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase
    .from("prds")
    .select("id, title, persona, created_at")
    .eq("id", prdId)
    .maybeSingle();
  if (error) throw new Error(`getPrd failed: ${error.code}`);
  return data as PrdSummary | null;
}

export async function getLatestVersion(prdId: string): Promise<PrdVersion | null> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase
    .from("prd_versions")
    .select("id, version_number, content")
    .eq("prd_id", prdId)
    .order("version_number", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`getLatestVersion failed: ${error.code}`);
  return data as PrdVersion | null;
}

/** Oldest to newest. Pass `limit` to get only the most recent N. */
export async function listMessages(prdId: string, limit?: number): Promise<StoredMessage[]> {
  const { supabase } = await requireUser();
  let query = supabase
    .from("messages")
    .select("id, role, persona, content, model, prompt_tokens, completion_tokens, created_at")
    .eq("prd_id", prdId)
    .order("created_at", { ascending: limit ? false : true });
  if (limit) query = query.limit(limit);
  const { data, error } = await query;
  if (error) throw new Error(`listMessages failed: ${error.code}`);
  const rows = data as StoredMessage[];
  return limit ? rows.reverse() : rows;
}

export const listRecentMessages = (prdId: string) => listMessages(prdId, CONTEXT_MESSAGES);

export async function createPrd(input: {
  title: string;
  content: string;
  persona: Persona;
}): Promise<{ prdId: string; versionId: string }> {
  const { supabase, user } = await requireUser();

  const { data: prd, error: prdError } = await supabase
    .from("prds")
    .insert({ user_id: user.id, title: input.title, persona: input.persona })
    .select("id")
    .single();
  if (prdError) throw new Error(`createPrd failed: ${prdError.code}`);

  const { data: version, error: versionError } = await supabase
    .from("prd_versions")
    .insert({ user_id: user.id, prd_id: prd.id, version_number: 1, content: input.content })
    .select("id")
    .single();
  if (versionError) {
    // Don't leave an empty PRD behind.
    await supabase.from("prds").delete().eq("id", prd.id);
    throw new Error(`createPrd version failed: ${versionError.code}`);
  }
  return { prdId: prd.id, versionId: version.id };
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

/** AI replies this user has received since 00:00 UTC today (one reply = one LLM call). */
export async function countRepliesToday(): Promise<number> {
  const { supabase } = await requireUser();
  const startOfDay = new Date();
  startOfDay.setUTCHours(0, 0, 0, 0);
  const { count, error } = await supabase
    .from("messages")
    .select("id", { count: "exact", head: true })
    .eq("role", "assistant")
    .gte("created_at", startOfDay.toISOString());
  if (error) throw new Error(`countRepliesToday failed: ${error.code}`);
  return count ?? 0;
}

export async function deletePrd(prdId: string): Promise<void> {
  const { supabase } = await requireUser();
  const { error } = await supabase.from("prds").delete().eq("id", prdId);
  if (error) throw new Error(`deletePrd failed: ${error.code}`);
}
