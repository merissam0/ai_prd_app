import { Suspense } from "react";
import { redirect } from "next/navigation";
import Link from "next/link";
import { HomeCards } from "@/components/home-cards";
import { Landing } from "@/components/landing";
import { listPrds } from "@/lib/data";
import { PERSONA_LABELS } from "@/lib/schemas";
import { createClient } from "@/lib/supabase/server";
import { ui } from "@/lib/ui";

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

async function PrdList() {
  const prds = await listPrds();
  if (prds.length === 0) {
    return (
      <div className={`${ui.card} mt-6 p-8 text-center`}>
        <p className="font-semibold">No PRDs yet</p>
        <p className="mt-1 text-sm text-muted">Paste one to get a first-pass review and start the conversation.</p>
        <Link href="/prds/new" className={`${ui.btn} mt-4`}>
          Add your first PRD
        </Link>
      </div>
    );
  }
  return (
    <ul className="mt-6 space-y-3">
      {prds.map((prd) => (
        <li key={prd.id}>
          <Link
            href={`/prds/${prd.id}`}
            className={`${ui.card} flex items-center justify-between gap-3 px-4 py-3 hover:border-accent`}
          >
            <span className="font-semibold">{prd.title}</span>
            <span className="flex shrink-0 items-center gap-2 text-xs text-muted">
              <span className={ui.pill}>{PERSONA_LABELS[prd.persona]}</span>
              {new Date(prd.created_at).toISOString().slice(0, 10)}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
