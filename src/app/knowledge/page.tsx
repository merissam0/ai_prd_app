import { Suspense } from "react";
import { deleteKnowledgeDocAction } from "@/app/knowledge/actions";
import { KnowledgeForm } from "@/components/knowledge-form";
import { listKnowledgeDocs } from "@/lib/data";
import { DAILY_DOC_UPLOADS, MAX_CHUNKS_PER_USER, MAX_DOCS_PER_USER, MAX_DOC_CHARS } from "@/lib/limits";
import { ui } from "@/lib/ui";

// The add-document Server Action runs under this page: allow it the embedding time (30 s) plus saving.
export const maxDuration = 60;

export default function KnowledgePage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Product documents</h1>
        <p className="mt-1 text-sm text-muted">
          Add documents about your existing product (specs, architecture notes, a glossary, earlier PRDs). When the reviewer reads a PRD, it uses the
          passages that match it, so it can spot conflicts with how the product works today. Each reply lists the documents it consulted. Only you can see
          your documents, and they apply to all your PRDs.
        </p>
        <p role="note" className="mt-3 rounded-xl bg-warning-soft px-3 py-2 text-sm text-warning-text">
          Privacy: the text of your documents is not only stored in the database. It is sent to OpenRouter and its model providers to be turned into
          search data and to write replies. Do not add anything you are not allowed to share with them.
        </p>
      </div>

      <section className={`${ui.card} p-4`}>
        <h2 className="mb-3 text-sm font-semibold">Add a document</h2>
        <KnowledgeForm />
        <p className="mt-3 text-xs text-muted">
          Up to {MAX_DOCS_PER_USER} documents and {MAX_CHUNKS_PER_USER} passages in total, {MAX_DOC_CHARS.toLocaleString("en-US")} characters each, and
          {" "}{DAILY_DOC_UPLOADS} additions per day (UTC).
        </p>
      </section>

      <Suspense fallback={<p className="text-sm text-muted">Loading…</p>}>
        <DocList />
      </Suspense>
    </div>
  );
}

async function DocList() {
  const docs = await listKnowledgeDocs();
  if (docs.length === 0) {
    return (
      <div className={`${ui.card} p-6 text-center`}>
        <p className="font-semibold">No documents yet</p>
        <p className="mt-1 text-sm text-muted">
          Reviews use only the PRD until you add some. Good first documents: a spec or architecture note for the part of the product your PRD changes, a
          glossary, or an earlier PRD. Add them above.
        </p>
      </div>
    );
  }
  return (
    <ul className="space-y-2">
      {docs.map((d) => (
        <li key={d.id} className={`${ui.card} flex items-start justify-between gap-4 p-4`}>
          <div className="min-w-0">
            <p className="truncate font-medium">{d.title}</p>
            <p className="mt-0.5 text-xs text-muted">
              {d.chunk_count} {d.chunk_count === 1 ? "passage" : "passages"} · {d.char_count.toLocaleString("en-US")} characters · added{" "}
              {new Date(d.created_at).toISOString().slice(0, 10)}
            </p>
          </div>
          <details className="relative shrink-0 text-sm">
            <summary className="cursor-pointer list-none rounded-xl border border-line bg-surface px-3 py-1 hover:bg-accent-soft">Delete</summary>
            <form action={deleteKnowledgeDocAction} className="absolute right-0 z-10 mt-2 w-64 rounded-xl border border-line bg-surface p-3 shadow-lg">
              <input type="hidden" name="docId" value={d.id} />
              <p className="mb-2">Delete this document? Reviews will no longer use it. Replies that already mention it keep its title.</p>
              <button type="submit" className="rounded-xl bg-danger-text px-3 py-1 font-medium text-surface hover:brightness-95">
                Yes, delete
              </button>
            </form>
          </details>
        </li>
      ))}
    </ul>
  );
}
