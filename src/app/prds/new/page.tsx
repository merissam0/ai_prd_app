import { Suspense } from "react";
import { DocsNote } from "@/components/docs-note";
import { NewPrdForm } from "@/components/new-prd-form";

export default function NewPrdPage() {
  return (
    <>
      <h1 className="text-2xl font-bold tracking-tight">New PRD</h1>
      <p className="mt-1 text-sm text-muted">
        Paste a mostly complete PRD, or upload it as a PDF. The reviewer opens with its biggest concerns, then you talk it through together.
      </p>
      <div className="mt-3">
        <Suspense fallback={null}>
          <DocsNote />
        </Suspense>
      </div>
      <NewPrdForm />
    </>
  );
}
