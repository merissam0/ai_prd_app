import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

/**
 * The one place that decides "who is this?". Every data function and Server Action
 * calls this first. getUser() asks the Supabase Auth server to validate the session,
 * so a forged or expired cookie never gets through (unlike reading the cookie alone).
 */
export const requireUser = cache(async () => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) {
    // Not straight to /login: a dead session cookie would bounce back here forever. This clears it first.
    redirect("/auth/reset-session");
  }
  return { supabase, user: data.user };
});

/**
 * Who is this, or nobody? Unlike requireUser() it never redirects: a streaming endpoint is called with fetch(), and a
 * redirect would hand the browser an HTML page instead of an error it can show. getUser() asks the Auth server, so a
 * forged or revoked session is "nobody" (the proxy only checks the cookie's signature).
 */
export async function getUserOrNull(): Promise<{ id: string } | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;
  return { id: data.user.id };
}
