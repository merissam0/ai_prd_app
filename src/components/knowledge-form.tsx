"use client";

import { useActionState, useRef, useState } from "react";
import { addKnowledgeDocAction } from "@/app/knowledge/actions";
import { SubmitButton } from "@/components/submit-button";
import { MAX_DOC_CHARS, MAX_DOC_TITLE_CHARS } from "@/lib/limits";
import { suggestTitle } from "@/lib/prd-import";
import { extractPdfText } from "@/lib/prd-import-client";
import type { FormState } from "@/lib/schemas";
import { ui } from "@/lib/ui";

const field = `mt-1 ${ui.input}`;

/** Adds one product document: pasted text, or a PDF whose text is read in the browser (the file itself is not uploaded). */
export function KnowledgeForm() {
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [importError, setImportError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const pdfInput = useRef<HTMLInputElement>(null);

  async function importPdf(file: File) {
    setImportError(null);
    setImporting(true);
    const result = await extractPdfText(file, MAX_DOC_CHARS, "document");
    setImporting(false);
    if (!result.ok) {
      setImportError(result.error);
      return;
    }
    if (content.trim().length > 0 && !window.confirm("Replace the text in the box with the text from this PDF?")) return;
    setContent(result.text);
    if (title.trim().length === 0) setTitle(suggestTitle(result.text, MAX_DOC_TITLE_CHARS));
  }

  const [state, action] = useActionState<FormState, FormData>(async (prev, formData) => {
    const result = await addKnowledgeDocAction(prev, formData);
    // Added: empty the form. After an error the text stays so nothing is lost.
    if (result.notice) {
      setTitle("");
      setContent("");
    }
    return result;
  }, {});

  return (
    <form action={action} className="space-y-3">
      <label className="block text-sm font-medium">
        Title
        <input
          name="title"
          required
          maxLength={MAX_DOC_TITLE_CHARS}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="For example: Billing architecture"
          className={field}
        />
      </label>
      <label className="block text-sm font-medium">
        Text
        <textarea
          name="content"
          required
          rows={10}
          value={content}
          readOnly={importing}
          onChange={(e) => setContent(e.target.value)}
          placeholder="Paste the document text here, or upload a PDF below…"
          className={`${field} font-mono`}
        />
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <input
          ref={pdfInput}
          type="file"
          hidden
          accept="application/pdf"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void importPdf(f);
          }}
        />
        <button type="button" disabled={importing} onClick={() => pdfInput.current?.click()} className={ui.btn2}>
          {importing ? "Reading PDF…" : "Upload a PDF instead"}
        </button>
        <span className="text-xs text-muted">Text only: images, diagrams and tables are not read. The PDF itself is not stored.</span>
      </div>
      {importError && (
        <p role="alert" className="text-sm text-danger-text">
          {importError}
        </p>
      )}
      {state.error && (
        <p role="alert" className="text-sm text-danger-text">
          {state.error}
        </p>
      )}
      {state.notice && (
        <p role="status" className="text-sm text-success-text">
          {state.notice}
        </p>
      )}
      <SubmitButton pendingText="Adding… this can take a few seconds">Add document</SubmitButton>
    </form>
  );
}
