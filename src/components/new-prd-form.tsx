"use client";

import { useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import { createPrdAction, requestOpeningReviewAction } from "@/app/prds/actions";
import { AttachmentPicker } from "@/components/attachment-picker";
import { toMeta, uploadAll } from "@/lib/attachments/upload-client";
import { SubmitButton } from "@/components/submit-button";
import { MAX_PRD_CHARS, MAX_TITLE_CHARS } from "@/lib/limits";
import { PERSONAS, PERSONA_LABELS, type FormState } from "@/lib/schemas";

const field =
  "mt-1 w-full rounded-md border border-zinc-300 bg-transparent px-3 py-2 text-sm dark:border-zinc-700";

export function NewPrdForm({ imagesEnabled, pdfEnabled }: { imagesEnabled: boolean; pdfEnabled: boolean }) {
  const router = useRouter();
  const [files, setFiles] = useState<File[]>([]);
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
          defaultValue={state.values?.title}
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
      <label className="block text-sm font-medium">
        PRD
        <textarea
          name="content"
          required
          rows={16}
          maxLength={MAX_PRD_CHARS}
          defaultValue={state.values?.content}
          placeholder="Paste your PRD here…"
          className={`${field} font-mono`}
        />
      </label>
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
