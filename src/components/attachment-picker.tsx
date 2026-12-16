"use client";

import { useId } from "react";
import {
  IMAGE_MIMES,
  MAX_IMAGE_BYTES,
  MAX_IMAGES_PER_PRD,
  validateUploadRequest,
} from "@/lib/attachments/rules";
import { toMeta } from "@/lib/attachments/upload-client";

const kb = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/**
 * Choose mock-ups to attach. The checks here are for fast feedback only: the server checks again,
 * and checks the real bytes after upload.
 */
export function AttachmentPicker({
  files,
  onChange,
  disabled,
  disabledReason,
  alreadyAttached = { images: 0, pdfs: 0, bytes: 0 },
}: {
  files: File[];
  onChange: (files: File[]) => void;
  disabled?: boolean;
  disabledReason?: string;
  alreadyAttached?: { images: number; pdfs: number; bytes: number };
}) {
  const id = useId();
  const problem = files.length
    ? validateUploadRequest(files.map(toMeta), {
        prdImageCount: alreadyAttached.images,
        prdPdfCount: alreadyAttached.pdfs,
        prdBytes: alreadyAttached.bytes,
        userCount: 0,
      })
    : null;

  return (
    <div className="space-y-2">
      <label htmlFor={id} className="block text-sm font-medium">
        Mock-ups and screenshots <span className="font-normal text-zinc-500">(optional)</span>
      </label>
      {disabled ? (
        <p className="text-sm text-zinc-500">{disabledReason ?? "Attachments are unavailable."}</p>
      ) : (
        <>
          <input
            id={id}
            type="file"
            multiple
            accept={IMAGE_MIMES.join(",")}
            onChange={(e) => {
              onChange([...files, ...Array.from(e.target.files ?? [])].slice(0, MAX_IMAGES_PER_PRD + 1));
              e.target.value = ""; // allow choosing the same file again
            }}
            className="block text-sm"
          />
          <p className="text-xs text-zinc-500">
            PNG, JPEG or WebP, up to {MAX_IMAGE_BYTES / 1024 / 1024} MB each, {MAX_IMAGES_PER_PRD} per PRD. They are sent
            to the AI reviewer with every reply, so more images use more of your tokens.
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
