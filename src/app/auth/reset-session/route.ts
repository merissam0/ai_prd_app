import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

/**
 * Clears a dead session. The proxy only checks the cookie's signature, so after a user is deleted or their
 * sessions are revoked (a password reset signs out other devices) the cookie still looks valid there, while
 * requireUser() finds no user and sends the visitor to /login, which sends them straight back: an endless loop.
 * requireUser() now sends them here instead, and this clears the cookies and goes to /login.
 *
 * A session that is still valid is left alone (the visitor goes home), so another site cannot use this URL to
 * sign someone out.
 */
export async function GET() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (data.user) redirect("/");

  await supabase.auth.signOut({ scope: "local" }); // normally clears the cookies; ignores an already-dead session
  // If that call could not reach Supabase the cookies would stay and the loop would come back: remove them ourselves.
  const store = await cookies();
  for (const cookie of store.getAll()) {
    if (cookie.name.startsWith("sb-")) store.delete(cookie.name);
  }
  redirect("/login");
}
