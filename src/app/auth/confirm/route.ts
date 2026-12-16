import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { confirmLink } from "@/lib/auth-links";
import { createClient } from "@/lib/supabase/server";

/**
 * Where emailed links land: /auth/confirm?token_hash=…&type=recovery (password reset) or type=email (sign-up
 * confirmation). Verifying the one-time token signs the visitor in. Only those two types are accepted and the
 * destinations are fixed in confirmLink, so this cannot be used as an open redirect.
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const tokenHash = searchParams.get("token_hash");
  const link = confirmLink(searchParams.get("type"));

  if (link && tokenHash) {
    const supabase = await createClient();
    const { error } = await supabase.auth.verifyOtp({ type: link.type, token_hash: tokenHash });
    if (!error) redirect(link.success);
    console.error("[auth] emailed link failed:", link.type, error.code ?? error.status);
    redirect(link.failure);
  }
  redirect(link?.failure ?? "/login?link=invalid");
}
