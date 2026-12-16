"use client";

import { useActionState, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createPrdAction, requestOpeningReviewAction } from "@/app/prds/actions";
import { AttachmentPicker } from "@/components/attachment-picker";
import { toMeta, uploadAll } from "@/lib/attachments/upload-client";
import { SubmitButton } from "@/components/submit-button";
import { MAX_PRD_CHARS, MAX_TITLE_CHARS } from "@/lib/limits";
import { extractPrdText } from "@/lib/prd-import-client";
import { suggestTitle } from "@/lib/prd-import";
import { PDF_MIME } from "@/lib/attachments/rules";
import { PERSONAS, PERSONA_LABELS, type FormState } from "@/lib/schemas";

const field =
  "mt-1 w-full rounded-md border border-zinc-300 bg-transparent px-3 py-2 text-sm dark:border-zinc-700";

export function NewPrdForm({ imagesEnabled, pdfEnabled }: { imagesEnabled: boolean; pdfEnabled: boolean }) {
  const router = useRouter();
  const [files, setFiles] = useState<File[]>([]);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [imported, setImported] = useState<{ name: string; pages: number } | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const pdfInput = useRef<HTMLInputElement>(null);

  async function importPdf(file: File) {
    setImportError(null);
    setImporting(true);
    const result = await extractPrdText(file);
    setImporting(false);
    if (!result.ok) {
      setImported(null);
      setImportError(result.error);
      return;
    }
    // Only ask once the PDF is known to be readable, so a bad file never shows a pointless prompt.
    if (content.trim().length > 0 && !window.confirm("Replace the text in the PRD box with the text from this PDF?")) return;
    setContent(result.text);
    if (title.trim().length === 0) setTitle(suggestTitle(result.text, MAX_TITLE_CHARS));
    setImported({ name: file.name, pages: result.pages });
  }
  const [state, action] = useActionState<FormState, FormData>(async (prev, formData) => {
    // Files go to storage directly from the browser: the server only sees their names, types and sizes here.
    if (files.length > 0) formData.set("files", JSON.stringify(files.map(toMeta)));
    const created = await createPrdAction(prev, formData);
    if (!created.prdId || !created.uploads) return created;

    // The PRD exists. Upload and check the files, then run the review so it can see them.
    const failures = await uploadAll(created.uploads, files);
    if (failures.length > 0) {
      router.push(`/prds/${created.prdId}?review=files`);
      return {};
    }
    const review = await requestOpeningReviewAction(created.prdId); // redirects to the thread on success
    if (review.error) router.push(`/prds/${created.prdId}?review=${review.reviewCode ?? "unavailable"}`);
    return {};
  }, {});

  return (
    <form action={action} className="mt-6 space-y-4">
      <label className="block text-sm font-medium">
        Title
        <input
          name="title"
          required
          maxLength={MAX_TITLE_CHARS}
          value={title}
          readOnly={importing}
          onChange={(e) => setTitle(e.target.value)}
          className={field}
        />
      </label>
      <label className="block text-sm font-medium">
        Reviewer lens
        <select name="persona" defaultValue={state.values?.persona ?? "cto"} className={field}>
          {PERSONAS.map((p) => (
            <option key={p} value={p}>
              {PERSONA_LABELS[p]}
            </option>
          ))}
        </select>
      </label>
      <div>
        <label className="block text-sm font-medium">
          PRD
          <textarea
            name="content"
            required
            rows={16}
            maxLength={MAX_PRD_CHARS}
            value={content}
            readOnly={importing}
            onChange={(e) => {
              setContent(e.target.value);
              setImported(null);
            }}
            placeholder="Paste your PRD here, or upload a PDF below…"
            className={`${field} font-mono`}
          />
        </label>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <input
            ref={pdfInput}
            type="file"
            hidden
            accept={PDF_MIME}
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = ""; // allow choosing the same file again
              if (f) void importPdf(f);
            }}
          />
          <button
            type="button"
            disabled={importing}
            onClick={() => pdfInput.current?.click()}
            className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm font-medium hover:bg-zinc-100 disabled:opacity-60 dark:border-zinc-700 dark:hover:bg-zinc-900"
          >
            {importing ? "Reading PDF…" : "Upload a PDF instead"}
          </button>
          <span className="text-xs text-zinc-500">
            The reviewer reads the text only: no images, designs, layout or tables. The PDF itself is not stored. To also
            show it mock-ups, attach them below (they use more tokens on every reply).
          </span>
        </div>
        {imported && (
          <p role="status" className="mt-2 text-sm text-zinc-700 dark:text-zinc-300">
            Text extracted from “{imported.name}” ({imported.pages} {imported.pages === 1 ? "page" : "pages"}). Check it above and fix
            anything that came out wrong. Images, designs, layout and tables are not included.
          </p>
        )}
        {importError && (
          <p role="alert" className="mt-2 text-sm text-red-600 dark:text-red-400">
            {importError}
          </p>
        )}
      </div>
      <AttachmentPicker
        files={files}
        onChange={setFiles}
        disabled={!imagesEnabled && !pdfEnabled}
        disabledReason="The configured AI model cannot read images or PDFs, so attachments are switched off."
        imagesEnabled={imagesEnabled}
        pdfEnabled={pdfEnabled}
      />
      {state.error && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {state.error}
        </p>
      )}
      <div className="flex items-center gap-3">
        <SubmitButton pendingText={files.length > 0 ? "Uploading and reviewing… this can take a minute or two" : "Reviewing… this can take up to a minute"}>Get review</SubmitButton>
        <span className="text-xs text-zinc-500">Max {MAX_PRD_CHARS.toLocaleString()} characters.</span>
      </div>
    </form>
  );
}
