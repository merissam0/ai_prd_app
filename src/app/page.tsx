import { Suspense } from "react";
import Link from "next/link";
import { listPrds } from "@/lib/data";
import { PERSONA_LABELS } from "@/lib/schemas";

export default function Home() {
  return (
    <>
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold tracking-tight">Your PRDs</h1>
        <Link
          href="/prds/new"
          className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
        >
          New PRD
        </Link>
      </div>
      <Suspense fallback={<p className="mt-6 text-sm text-zinc-500">Loading…</p>}>
        <PrdList />
      </Suspense>
    </>
  );
}

async function PrdList() {
  const prds = await listPrds();
  if (prds.length === 0) {
    return (
      <p className="mt-6 text-sm text-zinc-500">
        No PRDs yet. Paste one to get a first-pass review and start the conversation.
      </p>
    );
  }
  return (
    <ul className="mt-6 divide-y divide-zinc-200 rounded-lg border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
      {prds.map((prd) => (
        <li key={prd.id}>
          <Link
            href={`/prds/${prd.id}`}
            className="flex items-center justify-between px-4 py-3 hover:bg-zinc-50 dark:hover:bg-zinc-900"
          >
            <span className="font-medium">{prd.title}</span>
            <span className="text-xs text-zinc-500">
              {PERSONA_LABELS[prd.persona]} · {new Date(prd.created_at).toISOString().slice(0, 10)}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
