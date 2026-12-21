"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { addKnowledgeDocAction } from "@/app/knowledge/actions";
import { SubmitButton } from "@/components/submit-button";
import { MAX_DOC_CHARS, MAX_DOC_TITLE_CHARS } from "@/lib/limits";
import { addDocumentState, serverLength, suggestDocTitle } from "@/lib/knowledge-form-rules";
import { extractPdfText } from "@/lib/prd-import-client";
import type { FormState } from "@/lib/schemas";
import { ui } from "@/lib/ui";

const field = `mt-1.5 ${ui.input}`;

/** Adds one product document: pasted text, or a PDF whose text is read in the browser (the file itself is not uploaded). */
export function KnowledgeForm() {
  const [title, setTitle] = useState("");
  const [titleTouched, setTitleTouched] = useState(false);
  const [content, setContent] = useState("");
  const [importError, setImportError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [dragging, setDragging] = useState(false);
  const pdfInput = useRef<HTMLInputElement>(null);
  const banner = useRef<HTMLDivElement>(null);

  const [state, action] = useActionState<FormState, FormData>(async (prev, formData) => {
    const result = await addKnowledgeDocAction(prev, formData);
    // Added: empty the form. After an error the text stays so nothing is lost.
    if (result.notice) {
      setTitle("");
      setTitleTouched(false);
      setContent("");
    }
    return result;
  }, {});

  // The confirmation stays until the person starts the next document: any edit, typed or imported, dismisses it.
  const [seenFor, setSeenFor] = useState<unknown>(null);
  // The title follows the first line of the text until the person writes their own.
  function changeContent(text: string) {
    setSeenFor(state);
    setContent(text);
    if (!titleTouched) setTitle(suggestDocTitle(text, MAX_DOC_TITLE_CHARS));
  }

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
    changeContent(result.text);
  }

  const showNotice = Boolean(state.notice) && seenFor !== state;
  useEffect(() => {
    if (state.notice) banner.current?.scrollIntoView({ block: "nearest", behavior: "auto" });
  }, [state]);

  const { canAdd, hint } = addDocumentState(title, content);
  const length = serverLength(content);
  const over = length > MAX_DOC_CHARS;

  return (
    <form
      action={action}
      className="space-y-5"
      onDragOver={(e) => {
        e.preventDefault(); // otherwise the browser opens a dropped file and the typed text is lost
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        const files = Array.from(e.dataTransfer.files);
        if (importing || files.length === 0) return;
        if (files.length > 1) setImportError("Drop one PDF at a time.");
        else void importPdf(files[0]);
      }}
    >
      {/* Always mounted, so screen readers announce the confirmation when it appears. */}
      <div ref={banner} role="status">
        {showNotice && (
          <div className="flex items-start gap-3 rounded-xl border border-success-text/30 bg-success-soft p-4 text-success-text">
          <span aria-hidden="true" className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-success-text text-success-soft">
            <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 12.5l4.5 4.5L19 7.5" />
            </svg>
          </span>
          <div>
            <p className="font-semibold">{state.notice}</p>
            <p className="mt-0.5 text-sm">It is in your library below, and the reviewer will use it in your next review.</p>
          </div>
        </div>
        )}
      </div>

      <div
        className={`flex flex-wrap items-center gap-3 rounded-xl border-2 border-dashed px-4 py-3 ${dragging ? "border-accent bg-accent-soft" : "border-line"}`}
      >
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
          {importing ? "Reading PDF…" : "Upload a PDF"}
        </button>
        <span className="text-sm">or drop a PDF here</span>
        <p className="basis-full text-xs text-muted">Only the text is read (images, diagrams and tables are skipped). The PDF itself is not stored.</p>
      </div>
      <div className="flex items-center gap-3 text-xs font-medium uppercase tracking-wide text-muted" aria-hidden="true">
        <span className="h-px flex-1 bg-line" />
        or paste your text
        <span className="h-px flex-1 bg-line" />
      </div>
      {importError && (
        <p role="alert" className="text-sm text-danger-text">
          {importError}
        </p>
      )}

      <label className="block text-sm font-medium">
        Title
        <input
          name="title"
          required
          maxLength={MAX_DOC_TITLE_CHARS}
          value={title}
          onChange={(e) => {
            setTitle(e.target.value);
            setTitleTouched(e.target.value !== ""); // clearing it hands the title back to the text
            setSeenFor(state);
          }}
          placeholder="For example: Billing architecture"
          className={field}
        />
      </label>

      <div>
        <label htmlFor="doc-text" className="block text-sm font-medium">
          Text
        </label>
        <textarea
          id="doc-text"
          name="content"
          required
          rows={9}
          value={content}
          readOnly={importing}
          onChange={(e) => changeContent(e.target.value)}
          placeholder="Paste the document text here…"
          className={`${field} font-mono`}
        />
        <p className={`mt-1 text-right text-xs ${over ? "text-danger-text" : "text-muted"}`}>
          {length.toLocaleString("en-US")} / {MAX_DOC_CHARS.toLocaleString("en-US")} characters
        </p>
      </div>

      {state.error && (
        <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger-text">
          {state.error}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton pendingText="Adding… this can take a few seconds" disabled={!canAdd || importing} describedBy="add-hint">
          Add document
        </SubmitButton>
        <span id="add-hint" className="text-sm text-muted">
          {hint}
        </span>
      </div>
    </form>
  );
}
