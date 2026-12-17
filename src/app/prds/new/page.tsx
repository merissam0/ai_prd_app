import { NewPrdForm } from "@/components/new-prd-form";

// The reviewer call runs inside this page's Server Actions; give it room (Next.js docs: set maxDuration on the page).
export const maxDuration = 60; // keep equal to MAX_FUNCTION_SECONDS in src/lib/limits.ts

export default function NewPrdPage() {
  return (
    <>
      <h1 className="text-2xl font-bold tracking-tight">New PRD</h1>
      <p className="mt-1 text-sm text-muted">
        Paste a mostly complete PRD, or upload it as a PDF. The reviewer opens with its biggest concerns, then you talk it through together.
      </p>
      <NewPrdForm />
    </>
  );
}
