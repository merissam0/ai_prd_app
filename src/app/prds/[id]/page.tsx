import { Suspense } from "react";
import { notFound } from "next/navigation";
import { z } from "zod";
import { deletePrdAction } from "@/app/prds/actions";
import { MarkdownMessage } from "@/components/markdown-message";
import { DocsNote } from "@/components/docs-note";
import { MessageForm } from "@/components/message-form";
import { OpeningReview } from "@/components/opening-review";
import { getPrdWithLatestVersion, listMessages } from "@/lib/data";
import { DocsUnavailableNotice } from "@/components/docs-unavailable-notice";
import { PERSONA_LABELS } from "@/lib/schemas";
import { formatCost } from "@/lib/cost-format";
import { formatModelName } from "@/lib/model-name";

export default function PrdPage({ params, searchParams }: PageProps<"/prds/[id]">) {
  return (
    <Suspense fallback={<p className="text-sm text-muted">Loading…</p>}>
      <Thread params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Thread({
  params,
  searchParams,
}: {
  params: PageProps<"/prds/[id]">["params"];
  searchParams: PageProps<"/prds/[id]">["searchParams"];
}) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  // null when it doesn't exist OR belongs to another user: both look identical to the visitor.
  const [found, messages] = await Promise.all([getPrdWithLatestVersion(id), listMessages(id)]);
  if (!found) notFound();
  const { prd, version } = found;

  // ?start=1 is set by the new-PRD form: the review of a brand-new PRD begins by itself.
  const { start, docs } = await searchParams;
  const autoStart = start === "1";
  // ?docs=unavailable: the first review ran without the product documents (set by OpeningReview). Only this value is read.
  const docsUnavailable = docs === "unavailable";

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{prd.title}</h1>
          <p className="mt-1 text-sm text-muted">
            Reviewer lens: {PERSONA_LABELS[prd.persona]} · PRD version {version.version_number}
          </p>
        </div>
        <details className="relative text-sm">
          <summary className="cursor-pointer list-none rounded-xl border border-line bg-surface px-3 py-1 hover:bg-accent-soft">
            Delete
          </summary>
          <form
            action={deletePrdAction}
            className="absolute right-0 z-10 mt-2 w-64 rounded-xl border border-line bg-surface p-3 shadow-lg"
          >
            <input type="hidden" name="prdId" value={prd.id} />
            <p className="mb-2">Delete this PRD and its whole conversation? This cannot be undone.</p>
            <button type="submit" className="rounded-xl bg-danger-text px-3 py-1 font-medium text-surface hover:brightness-95">
              Yes, delete
            </button>
          </form>
        </details>
      </div>

      <Suspense fallback={null}>
        <DocsNote />
      </Suspense>

      <details className="rounded-2xl border border-line bg-surface">
        <summary className="cursor-pointer px-4 py-2 text-sm font-medium">Show PRD text</summary>
        <pre className="max-h-96 overflow-auto whitespace-pre-wrap border-t border-line p-4 font-mono text-xs">
          {version.content}
        </pre>
      </details>

      {docsUnavailable && messages.length > 0 && <DocsUnavailableNotice />}

      <div className="space-y-4">
        {messages.length === 0 ? (
          <OpeningReview prdId={prd.id} autoStart={autoStart} />
        ) : (
          messages.map((m) => (
            <div
              key={m.id}
              className={
                m.role === "user"
                  ? "ml-auto max-w-[85%] rounded-2xl bg-accent-soft px-4 py-3 text-sm"
                  : "max-w-[95%] rounded-2xl border border-line bg-surface px-4 py-3 text-sm shadow-sm"
              }
            >
              {m.role === "assistant" ? (
                <MarkdownMessage>{m.content}</MarkdownMessage>
              ) : (
                <>
                  {m.image_path && (
                    // eslint-disable-next-line @next/next/no-img-element -- private, per-user, served by our own route
                    <img
                      src={`/api/images/${m.id}`}
                      alt="Image attached to this message"
                      loading="lazy"
                      className="mb-2 max-h-64 rounded-lg"
                      data-testid="message-image"
                    />
                  )}
                  <p className="whitespace-pre-wrap">{m.content}</p>
                </>
              )}
              {m.role === "assistant" && m.sources && m.sources.length > 0 && (
                <p data-testid="sources" className="mt-2 text-xs text-muted">
                  Documents consulted: {m.sources.join(", ")}
                </p>
              )}
              {m.role === "assistant" && m.model && (
                <p className="mt-2 text-xs text-muted">
                  <span title={m.model}>{formatModelName(m.model)}</span>
                  {m.prompt_tokens != null && m.completion_tokens != null
                    ? ` · ${m.prompt_tokens.toLocaleString()} in / ${m.completion_tokens.toLocaleString()} out tokens`
                    : ""}
                  <CostLabel usd={m.cost_usd} />
                </p>
              )}
            </div>
          ))
        )}
      </div>

      {messages.length > 0 && <MessageForm
          prdId={prd.id}
          savedCount={messages.length}
          showStarters={messages.length === 1 && messages[0].role === "assistant"}
        />}
    </div>
  );
}

function CostLabel({ usd }: { usd: number | null }) {
  const text = formatCost(usd);
  if (!text) return null;
  return (
    <span title="Cost reported by OpenRouter for this reply (the document search is not included)" data-testid="reply-cost">
      {" "}
      · {text}
    </span>
  );
}
