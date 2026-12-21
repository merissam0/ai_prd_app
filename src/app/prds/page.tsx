import { Suspense } from "react";
import Link from "next/link";
import { PrdList } from "@/components/prd-list";
import { ui } from "@/lib/ui";

// Signed-in only: the proxy sends visitors to /login, and the list itself calls requireUser().
export default function PrdsPage() {
  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight">Your PRDs</h1>
        <Link href="/prds/new" className={ui.btn}>
          New PRD
        </Link>
      </div>
      <Suspense fallback={<div className="mt-6 h-24 animate-pulse rounded-2xl bg-accent-soft" aria-hidden="true" />}>
        <PrdList />
      </Suspense>
    </>
  );
}
