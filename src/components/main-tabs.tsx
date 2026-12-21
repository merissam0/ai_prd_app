import { createClient } from "@/lib/supabase/server";
import { MainNav } from "@/components/main-nav";

/** Tabs for signed-in people only. Presentational, so the cookie's signature check is enough (no network call);
 *  every page and data function still checks the real user. */
export async function MainTabs() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  return data?.claims ? <MainNav /> : null;
}
