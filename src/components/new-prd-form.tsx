"use client";

import { useActionState, useRef, useState } from "react";
import { createPrdAction } from "@/app/prds/actions";
import { SubmitButton } from "@/components/submit-button";
import { MAX_PRD_CHARS, MAX_TITLE_CHARS } from "@/lib/limits";
import { extractPrdText } from "@/lib/prd-import-client";
import { suggestTitle } from "@/lib/prd-import";
import { PERSONAS, PERSONA_LABELS, type FormState } from "@/lib/schemas";
import { ui } from "@/lib/ui";

const field = `mt-1 ${ui.input}`;

export function NewPrdForm() {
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
  const [state, action] = useActionState<FormState, FormData>(createPrdAction, {});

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
            accept="application/pdf"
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
            className={ui.btn2}
          >
            {importing ? "Reading PDF…" : "Upload a PDF instead"}
          </button>
          <span className="text-xs text-muted">
            The reviewer reads the text only: no images, designs, layout or tables. The PDF itself is not stored.
          </span>
        </div>
        {imported && (
          <p role="status" className="mt-2 text-sm text-foreground">
            Text extracted from “{imported.name}” ({imported.pages} {imported.pages === 1 ? "page" : "pages"}). Check it above and fix
            anything that came out wrong. Images, designs, layout and tables are not included.
          </p>
        )}
        {importError && (
          <p role="alert" className="mt-2 text-sm text-danger-text">
            {importError}
          </p>
        )}
      </div>
      {state.error && (
        <p role="alert" className="text-sm text-danger-text">
          {state.error}
        </p>
      )}
      <div className="flex items-center gap-3">
        <SubmitButton pendingText="Saving…">Get review</SubmitButton>
        <span className="text-xs text-muted">Max {MAX_PRD_CHARS.toLocaleString()} characters.</span>
      </div>
      <p className="text-xs text-muted" data-testid="image-hint">
        After the first review you can attach an image (such as a mockup) to a follow-up question.
      </p>
    </form>
  );
}
