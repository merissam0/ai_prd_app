import { Suspense } from "react";
import { notFound } from "next/navigation";
import { z } from "zod";
import { deletePrdAction } from "@/app/prds/actions";
import { AttachmentGallery } from "@/components/attachment-gallery";
import { MessageForm } from "@/components/message-form";
import { OpeningReviewButton } from "@/components/opening-review-button";
import { modelAcceptsFiles, modelAcceptsImages } from "@/lib/attachments/model";
import { listAttachments } from "@/lib/attachments/store";
import { getPrdWithLatestVersion, listMessages } from "@/lib/data";
import { PERSONA_LABELS } from "@/lib/schemas";

const REVIEW_NOTICES: Record<string, string> = {
  limit: "Your PRD was saved, but today's AI reply limit is reached. Run the opening review tomorrow (UTC).",
  unavailable: "Your PRD was saved, but the AI reviewer was unavailable. Run the opening review again below.",
  credits: "Your PRD was saved, but the AI service is out of credits. Add credits to the OpenRouter account, then run the opening review below.",
  files: "Your PRD was saved, but some files could not be uploaded or were not valid images or PDFs. Add them again below, then run the opening review.",
};

export default function PrdPage({ params, searchParams }: PageProps<"/prds/[id]">) {
  return (
    <Suspense fallback={<p className="text-sm text-zinc-500">Loading…</p>}>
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
  const [found, messages, attachments, imagesEnabled, pdfEnabled] = await Promise.all([
    getPrdWithLatestVersion(id),
    listMessages(id),
    listAttachments(id),
    modelAcceptsImages(),
    modelAcceptsFiles(),
  ]);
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
          <h1 className="text-2xl font-semibold tracking-tight">{prd.title}</h1>
          <p className="mt-1 text-sm text-zinc-500">
            Reviewer lens: {PERSONA_LABELS[prd.persona]} · PRD version {version.version_number}
          </p>
        </div>
        <details className="relative text-sm">
          <summary className="cursor-pointer list-none rounded-md border border-zinc-300 px-3 py-1 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900">
            Delete
          </summary>
          <form
            action={deletePrdAction}
            className="absolute right-0 z-10 mt-2 w-64 rounded-md border border-zinc-300 bg-white p-3 shadow dark:border-zinc-700 dark:bg-zinc-950"
          >
            <input type="hidden" name="prdId" value={prd.id} />
            <p className="mb-2">Delete this PRD and its whole conversation? This cannot be undone.</p>
            <button type="submit" className="rounded-md bg-red-600 px-3 py-1 text-white hover:bg-red-700">
              Yes, delete
            </button>
          </form>
        </details>
      </div>

      <details className="rounded-lg border border-zinc-200 dark:border-zinc-800">
        <summary className="cursor-pointer px-4 py-2 text-sm font-medium">Show PRD text</summary>
        <pre className="max-h-96 overflow-auto whitespace-pre-wrap border-t border-zinc-200 p-4 font-mono text-xs dark:border-zinc-800">
          {version.content}
        </pre>
      </details>

      <AttachmentGallery
        prdId={prd.id}
        items={attachments.map((a) => ({ id: a.id, name: a.name, sizeBytes: a.sizeBytes, kind: a.kind }))}
        imagesEnabled={imagesEnabled}
        pdfEnabled={pdfEnabled}
      />

      <div className="space-y-4">
        {messages.length === 0 ? (
          <>
            {reviewNotice && (
              <p role="status" className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200">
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
                  ? "ml-auto max-w-[85%] rounded-lg bg-zinc-100 px-4 py-3 text-sm dark:bg-zinc-900"
                  : "max-w-[95%] rounded-lg border border-zinc-200 px-4 py-3 text-sm dark:border-zinc-800"
              }
            >
              <p className="whitespace-pre-wrap">{m.content}</p>
              {m.role === "assistant" && m.model && (
                <p className="mt-2 text-xs text-zinc-500">
                  {m.model}
                  {m.prompt_tokens != null && m.completion_tokens != null
                    ? ` · ${m.prompt_tokens.toLocaleString()} in / ${m.completion_tokens.toLocaleString()} out tokens`
                    : ""}
                </p>
              )}
            </div>
          ))
        )}
      </div>

      {messages.length > 0 && <MessageForm prdId={prd.id} />}
    </div>
  );
}
