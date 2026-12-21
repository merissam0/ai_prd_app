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
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Product documents</h1>
        <p className="mt-1 text-muted">
          Add specs, architecture notes or earlier PRDs about your product. The reviewer checks your PRDs against them and tells you which documents it
          consulted. Only you can see them.
        </p>
      </div>

      <section className={`${ui.card} p-5`}>
        <h2 className="mb-4 text-lg font-semibold">Add a document</h2>
        <KnowledgeForm />
        <p className="mt-4 border-t border-line pt-3 text-xs text-muted">
          Text is sent to OpenRouter and its model providers to be searched and used in replies. Limits: {MAX_DOCS_PER_USER} documents,{" "}
          {MAX_CHUNKS_PER_USER} passages, {MAX_DOC_CHARS.toLocaleString("en-US")} characters each, {DAILY_DOC_UPLOADS} additions per day (UTC).
        </p>
      </section>

      <Suspense fallback={<p className="text-sm text-muted">Loading…</p>}>
        <Library />
      </Suspense>
    </div>
  );
}

async function Library() {
  const docs = await listKnowledgeDocs();
  const passages = docs.reduce((sum, d) => sum + d.chunk_count, 0);
  return (
    <section aria-label="Your library">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold">Your library</h2>
        <p className="text-sm text-muted">
          {docs.length} of {MAX_DOCS_PER_USER} documents · {passages} of {MAX_CHUNKS_PER_USER} passages
        </p>
      </div>
      {docs.length === 0 ? (
        <div className={`${ui.card} p-6 text-center`}>
          <p className="font-semibold">No documents yet</p>
          <p className="mt-1 text-sm text-muted">
            Reviews use only the PRD until you add some. Good first documents: a spec or architecture note for the part of the product your PRD changes, a
            glossary, or an earlier PRD.
          </p>
        </div>
      ) : (
        <DocList docs={docs} />
      )}
    </section>
  );
}

function DocList({ docs }: { docs: Awaited<ReturnType<typeof listKnowledgeDocs>> }) {
  return (
    <ul className="space-y-2">
      {docs.map((d) => (
        <li key={d.id} className={`${ui.card} flex items-start justify-between gap-4 p-4`}>
          <div className="flex min-w-0 gap-3">
            <span aria-hidden="true" className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent-text">
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
                <path d="M14 3v5h5M9 13h6M9 17h6" />
              </svg>
            </span>
            <div className="min-w-0">
              <p className="truncate font-medium">{d.title}</p>
              <p className="mt-0.5 text-xs text-muted">
                {d.chunk_count} {d.chunk_count === 1 ? "passage" : "passages"} · {d.char_count.toLocaleString("en-US")} characters · added{" "}
                {new Date(d.created_at).toISOString().slice(0, 10)}
              </p>
            </div>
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
