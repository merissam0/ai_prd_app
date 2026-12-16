"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { removeAttachmentAction, requestAttachmentUploadsAction } from "@/app/prds/attachment-actions";
import { AttachmentPicker } from "@/components/attachment-picker";
import { toMeta, uploadAll } from "@/lib/attachments/upload-client";

type Item = { id: string; name: string; sizeBytes: number; kind: "image" | "pdf" };

/** The PRD's attachments (images and PDFs), with remove and add. Files load through /api/attachments/{id}, which checks ownership. */
export function AttachmentGallery({
  prdId,
  items,
  imagesEnabled,
  pdfEnabled,
}: {
  prdId: string;
  items: Item[];
  imagesEnabled: boolean;
  pdfEnabled: boolean;
}) {
  const router = useRouter();
  const [broken, setBroken] = useState<Set<string>>(new Set());
  const [chosen, setChosen] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove(id: string) {
    setBusy(true);
    setError(null);
    const res = await removeAttachmentAction(id);
    if (!res.ok) setError(res.error);
    setBusy(false);
    router.refresh();
  }

  async function add() {
    setBusy(true);
    setError(null);
    try {
      const slots = await requestAttachmentUploadsAction(prdId, chosen.map(toMeta));
      if (!slots.ok) {
        setError(slots.error);
        return;
      }
      const failures = await uploadAll(slots.uploads, chosen);
      if (failures.length > 0) setError(failures.map((f) => f.error).join(" "));
      setChosen([]);
    } finally {
      setBusy(false);
      router.refresh();
    }
  }

  return (
    <section className="space-y-3" aria-label="Attachments">
      <h2 className="text-sm font-medium">Attachments ({items.length})</h2>
      {items.length > 0 && (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {items.map((a) => (
            <li key={a.id} className="space-y-1 rounded-lg border border-zinc-200 p-2 text-xs dark:border-zinc-800">
              {a.kind === "pdf" ? (
                // A PDF is never rendered in the page: it is a download served by the ownership-checked route.
                <a
                  href={`/api/attachments/${a.id}`}
                  download="attachment.pdf"
                  className="flex h-28 flex-col items-center justify-center gap-1 rounded bg-zinc-100 text-center text-zinc-700 hover:bg-zinc-200 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
                >
                  <span className="text-lg font-semibold">PDF</span>
                  <span className="underline">Download</span>
                </a>
              ) : broken.has(a.id) ? (
                <p className="flex h-28 items-center justify-center text-center text-zinc-500">
                  Unavailable. Remove it or upload it again.
                </p>
              ) : (
                // Plain <img>: the source is an ownership-checked route, not a static asset next/image can optimise.
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={`/api/attachments/${a.id}`}
                  alt={a.name}
                  loading="lazy"
                  onError={() => setBroken((prev) => new Set(prev).add(a.id))}
                  className="h-28 w-full rounded object-cover"
                />
              )}
              <div className="flex items-center justify-between gap-2">
                <span className="truncate" title={a.name}>
                  {a.name}
                </span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => remove(a.id)}
                  className="shrink-0 text-zinc-500 underline hover:text-zinc-800 disabled:opacity-60 dark:hover:text-zinc-200"
                >
                  Remove
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <AttachmentPicker
        files={chosen}
        onChange={setChosen}
        disabled={!imagesEnabled && !pdfEnabled}
        disabledReason="The configured AI model cannot read images or PDFs, so attachments are switched off."
        imagesEnabled={imagesEnabled}
        pdfEnabled={pdfEnabled}
        alreadyAttached={{
          images: items.filter((a) => a.kind === "image").length,
          pdfs: items.filter((a) => a.kind === "pdf").length,
          bytes: items.reduce((s, a) => s + a.sizeBytes, 0),
        }}
      />
      {chosen.length > 0 && (
        <button
          type="button"
          disabled={busy}
          onClick={add}
          className="rounded-md border border-zinc-300 px-3 py-1 text-sm hover:bg-zinc-100 disabled:opacity-60 dark:border-zinc-700 dark:hover:bg-zinc-900"
        >
          {busy ? "Uploading…" : `Add ${chosen.length} file${chosen.length === 1 ? "" : "s"}`}
        </button>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
      <p className="text-xs text-zinc-500">
        New files are used from the next reply. They are sent with every reply, so remove outdated mock-ups.
      </p>
    </section>
  );
}
