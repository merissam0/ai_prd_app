import { Suspense } from "react";
import { redirect } from "next/navigation";
import { HomeCards } from "@/components/home-cards";
import { Landing } from "@/components/landing";
import { PrdList } from "@/components/prd-list";
import { createClient } from "@/lib/supabase/server";

export default function Home() {
  // Reads the session, so it sits behind Suspense: visitors see the pitch, signed-in users their PRDs.
  return (
    <Suspense fallback={<div className="h-40 animate-pulse rounded-2xl bg-accent-soft" aria-hidden="true" />}>
      <HomeContent />
    </Suspense>
  );
}

async function HomeContent() {
  const supabase = await createClient();
  // Same order as the proxy: the cookie's signature first (local), then the user. After getUser() fails the client
  // forgets the session, so the signature has to be read before it.
  const { data: claims } = await supabase.auth.getClaims();
  const { data } = await supabase.auth.getUser();
  if (!data.user) {
    // A signature that still verifies while the user is gone (deleted user, revoked session) would bounce /login back
    // here forever, so clear it the way requireUser() does.
    if (claims?.claims) redirect("/auth/reset-session");
    return <Landing />;
  }
  return (
    <>
      <h1 className="sr-only">PRD Helper</h1>
      <Suspense fallback={<div className="h-32 animate-pulse rounded-2xl bg-accent-soft" aria-hidden="true" />}>
        <HomeCards />
      </Suspense>
      <h2 className="mt-8 text-2xl font-bold tracking-tight">Your PRDs</h2>
      <PrdList />
    </>
  );
}
