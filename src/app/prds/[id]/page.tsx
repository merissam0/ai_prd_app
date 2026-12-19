import { Suspense } from "react";
import { notFound } from "next/navigation";
import { z } from "zod";
import { deletePrdAction } from "@/app/prds/actions";
import { MarkdownMessage } from "@/components/markdown-message";
import { MessageForm } from "@/components/message-form";
import { OpeningReviewButton } from "@/components/opening-review-button";
import { getPrdWithLatestVersion, listMessages } from "@/lib/data";
import { PERSONA_LABELS } from "@/lib/schemas";
import { formatModelName } from "@/lib/model-name";

const REVIEW_NOTICES: Record<string, string> = {
  limit: "Your PRD was saved, but today's AI reply limit is reached. Run the opening review tomorrow (UTC).",
  unavailable: "Your PRD was saved, but the AI reviewer was unavailable. Run the opening review again below.",
  credits: "Your PRD was saved, but the AI service is out of credits. Add credits to the OpenRouter account, then run the opening review below.",
};

// The reviewer call runs inside this page's Server Actions; give it room (Next.js docs: set maxDuration on the page).
export const maxDuration = 60; // keep equal to MAX_FUNCTION_SECONDS in src/lib/limits.ts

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

  const { review } = await searchParams;
  // Own keys only: a plain-object lookup would turn ?review=__proto__ or ?review=constructor into a
  // non-string value, which React cannot render.
  const reviewNotice =
    typeof review === "string" && Object.hasOwn(REVIEW_NOTICES, review) ? REVIEW_NOTICES[review] : undefined;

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

      <details className="rounded-2xl border border-line bg-surface">
        <summary className="cursor-pointer px-4 py-2 text-sm font-medium">Show PRD text</summary>
        <pre className="max-h-96 overflow-auto whitespace-pre-wrap border-t border-line p-4 font-mono text-xs">
          {version.content}
        </pre>
      </details>

      <div className="space-y-4">
        {messages.length === 0 ? (
          <>
            {reviewNotice && (
              <p role="status" className="rounded-xl bg-warning-soft px-3 py-2 text-sm text-warning-text">
                {reviewNotice}
              </p>
            )}
            <OpeningReviewButton prdId={prd.id} />
          </>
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
                <p className="whitespace-pre-wrap">{m.content}</p>
              )}
              {m.role === "assistant" && m.model && (
                <p className="mt-2 text-xs text-muted">
                  <span title={m.model}>{formatModelName(m.model)}</span>
                  {m.prompt_tokens != null && m.completion_tokens != null
                    ? ` · ${m.prompt_tokens.toLocaleString()} in / ${m.completion_tokens.toLocaleString()} out tokens`
                    : ""}
                </p>
              )}
            </div>
          ))
        )}
      </div>

      {messages.length > 0 && <MessageForm prdId={prd.id} showStarters={messages.length === 1 && messages[0].role === "assistant"} />}
    </div>
  );
}
