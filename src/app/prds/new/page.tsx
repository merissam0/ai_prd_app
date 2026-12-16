import { NewPrdForm } from "@/components/new-prd-form";

export default function NewPrdPage() {
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">New PRD</h1>
      <p className="mt-1 text-sm text-zinc-500">
        Paste a mostly complete PRD, or upload it as a PDF. The reviewer opens with its biggest concerns, then you talk it through together.
      </p>
      <NewPrdForm />
    </>
  );
}
