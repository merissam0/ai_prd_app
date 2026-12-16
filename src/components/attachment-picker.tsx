"use client";

import { useId, useRef } from "react";
import {
  IMAGE_MIMES,
  MAX_IMAGE_BYTES,
  MAX_IMAGES_PER_PRD,
  MAX_PDF_BYTES,
  MAX_PDFS_PER_PRD,
  PDF_MIME,
  validateUploadRequest,
} from "@/lib/attachments/rules";
import { toMeta } from "@/lib/attachments/upload-client";

const kb = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/**
 * Choose mock-ups and documents (images and PDFs) to attach. The checks here are for fast feedback only: the server checks again,
 * and checks the real bytes after upload.
 */
export function AttachmentPicker({
  files,
  onChange,
  disabled,
  disabledReason,
  imagesEnabled = true,
  pdfEnabled = true,
  alreadyAttached = { images: 0, pdfs: 0, bytes: 0 },
}: {
  files: File[];
  onChange: (files: File[]) => void;
  disabled?: boolean;
  disabledReason?: string;
  /** False when the configured model cannot read images: PDFs still work, images are refused with a message. */
  imagesEnabled?: boolean;
  /** False when the configured model cannot read PDFs: images still work, PDFs are refused with a message. */
  pdfEnabled?: boolean;
  alreadyAttached?: { images: number; pdfs: number; bytes: number };
}) {
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const pdfProblem =
    !pdfEnabled && files.some((f) => f.type === PDF_MIME)
      ? { ok: false as const, error: "The configured AI model cannot read PDFs. Remove the PDF or attach images instead." }
      : !imagesEnabled && files.some((f) => f.type !== PDF_MIME)
        ? { ok: false as const, error: "The configured AI model cannot read images. Remove them or attach a PDF instead." }
        : null;
  const problem = pdfProblem ?? (files.length
    ? validateUploadRequest(files.map(toMeta), {
        prdImageCount: alreadyAttached.images,
        prdPdfCount: alreadyAttached.pdfs,
        prdBytes: alreadyAttached.bytes,
        userCount: 0,
      })
    : null);

  return (
    <div className="space-y-2">
      <p id={`${id}-label`} className="text-sm font-medium">
        Mock-ups, screenshots and PDFs <span className="font-normal text-zinc-500">(optional)</span>
      </p>
      {disabled ? (
        <p className="text-sm text-zinc-500">{disabledReason ?? "Attachments are unavailable."}</p>
      ) : (
        <>
          {/* The browser's own file input looks unfinished, so it is hidden and a real button opens it. */}
          <input
            ref={inputRef}
            id={id}
            type="file"
            multiple
            hidden
            accept={[...(imagesEnabled ? IMAGE_MIMES : []), ...(pdfEnabled ? [PDF_MIME] : [])].join(",")}
            aria-labelledby={`${id}-label`}
            onChange={(e) => {
              onChange([...files, ...Array.from(e.target.files ?? [])].slice(0, MAX_IMAGES_PER_PRD + MAX_PDFS_PER_PRD + 1));
              e.target.value = ""; // allow choosing the same file again
            }}
          />
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            aria-describedby={`${id}-hint`}
            className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
          >
            {files.length > 0 ? "Add more files" : "Choose files"}
          </button>
          <p id={`${id}-hint`} className="text-xs text-zinc-500">
            Images (PNG, JPEG, WebP): up to {MAX_IMAGE_BYTES / 1024 / 1024} MB each, {MAX_IMAGES_PER_PRD} per PRD. PDFs: up
            to {MAX_PDF_BYTES / 1024 / 1024} MB each, {MAX_PDFS_PER_PRD} per PRD. Everything attached is sent to the AI
            reviewer with every reply, so it uses your tokens each time. PDFs use more than images, and longer PDFs use more.
          </p>
        </>
      )}
      {files.length > 0 && (
        <ul className="space-y-1 text-sm">
          {files.map((f, i) => (
            <li key={`${f.name}-${i}`} className="flex items-center justify-between gap-3 rounded-md border border-zinc-200 px-3 py-1 dark:border-zinc-800">
              <span className="truncate">
                {f.name} <span className="text-zinc-500">· {kb(f.size)}</span>
              </span>
              <button
                type="button"
                onClick={() => onChange(files.filter((_, j) => j !== i))}
                className="text-xs text-zinc-500 underline hover:text-zinc-800 dark:hover:text-zinc-200"
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      {problem && !problem.ok && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {problem.error}
        </p>
      )}
    </div>
  );
}
