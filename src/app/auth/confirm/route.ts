import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

/**
 * Where the "Reset password" email link lands: /auth/confirm?token_hash=…&type=recovery.
 * Verifying the one-time token signs the visitor in with a recovery session, then they choose a new password.
 * Only recovery links are accepted here, and the destination is fixed, so this cannot be used as an open redirect.
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type");

  if (tokenHash && type === "recovery") {
    const supabase = await createClient();
    const { error } = await supabase.auth.verifyOtp({ type: "recovery", token_hash: tokenHash });
    if (!error) redirect("/reset-password");
    console.error("[auth] recovery link failed:", error.code ?? error.status);
  }
  redirect("/forgot-password?link=invalid");
}
