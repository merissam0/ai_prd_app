import Link from "next/link";
import { countKnowledgeDocs } from "@/lib/data";
import { ui } from "@/lib/ui";

/** The two things a signed-in person can add, side by side, above the PRD list. */
export async function HomeCards() {
  const n = await countKnowledgeDocs();
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <section className={`${ui.card} flex flex-col justify-between gap-3 p-4`}>
        <div>
          <h2 className="font-semibold">Review a PRD</h2>
          <p className="mt-1 text-sm text-muted">Paste the text or upload a PDF. The reviewer opens with its biggest gaps, then you talk it through.</p>
        </div>
        <Link href="/prds/new" className={`${ui.btn} self-start`}>
          New PRD
        </Link>
      </section>
      <section className={`${ui.card} flex flex-col justify-between gap-3 p-4`}>
        <div>
          <h2 className="font-semibold">Product documents</h2>
          <p className="mt-1 text-sm text-muted">
            {n === 0
              ? "Add specs and notes about your existing product so reviews check your PRD against how it works today."
              : `${n} ${n === 1 ? "document" : "documents"} · used in every review.`}
          </p>
        </div>
        <Link href="/knowledge" className={`${n === 0 ? ui.btn : ui.btn2} self-start`}>
          {n === 0 ? "Add documents" : "Manage documents"}
        </Link>
      </section>
    </div>
  );
}
