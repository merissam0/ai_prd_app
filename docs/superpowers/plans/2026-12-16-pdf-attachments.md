> **Superseded (2026-12-16):** image and PDF attachments were removed (PR #6); the reviewer is text only. Kept as history: do not implement from this document.

# PDF Attachments (PR B) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A signed-in user can attach PDFs (for example a Notion or Google Docs export with embedded mocks) to a PRD, and the AI reviewer reads them, on top of the image attachments shipped in PR A.

**Architecture:** Reuse PR A's flow unchanged (signed upload URLs, finalize byte check, per-use re-check, serve route, database trigger). Generalise the pure rules and store from "image" to "attachment kind" (`image` | `pdf`), add a `file` content part for the model with the PDF engine pinned to `native`, and show PDFs as file cards.

**Tech Stack:** Next.js 16 (Cache Components), Supabase Storage + Postgres RLS, OpenRouter, zod, `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-15-attachments-design.md` (slice 2). PR A plan for context: `docs/superpowers/plans/2026-12-15-image-attachments.md`. Branch: `feat/pdf-attachments`.

## Global Constraints

- PDFs: `application/pdf` only, magic bytes `%PDF-` (`25 50 44 46 2D`), **10 MB** each, **2** per PRD. Images unchanged (5 MB, 6 per PRD). **20 MB** raw total per PRD and **100** rows per user across both kinds.
- Bucket `prd-attachments` allowed types become png, jpeg, webp, pdf; bucket limit stays 10 MB.
- `attachments`: `kind` in (`image`,`pdf`); mime must match kind (image mimes with `image`, `application/pdf` with `pdf`); `size_bytes` between 12 and 10485760; path shape `{user_id}/{prd_id}/{id}.{png|jpg|webp|pdf}`. No "validated" column. No update policy.
- The database trigger enforces the same limits per kind (6 images, 2 PDFs, 5 MB image, 10 MB PDF, 20 MB per PRD, 100 per user).
- **PDF engine pinned:** every request containing a PDF sends `plugins: [{ id: "file-parser", pdf: { engine: "native" } }]`. Never fall back to the paid OCR engine silently. Verified live 2026-12-16: a 1-page PDF returns the exact text with the native pin, using 1,624 input tokens (about $0.004).
- PDF content part shape (verified live): `{ type: "file", file: { filename, file_data: "data:application/pdf;base64,..." } }`. `filename` is a fixed generic name (`attachment-N.pdf`), never the user's file name.
- PDFs are served as a **download** (`Content-Disposition: attachment`), never rendered inside our origin. Other serve headers unchanged (`nosniff`, `default-src 'none'; sandbox`, `no-store`, uniform 404).
- A missing or invalid attachment fails the reply naming the file. If the model cannot take `file` input, PDF selection is disabled with a message.
- Every Server Action starts with `requireUser()`; follow `AGENTS.md`. Run `npx tsc --noEmit && npm run lint` before each commit.

## Review Focus

- A file named `report.pdf` whose bytes are an image, HTML or an executable: rejected at finalize, object and row deleted (Task 4 tests).
- A PDF declared as `image/png` or an image declared as `application/pdf` at request time: rejected by the mime/kind pairing (Task 1 and Task 2).
- A 3rd PDF, an 11 MB PDF, and a PRD with 2 PDFs + 6 images totalling over 20 MB: refused in the app and by the database (Tasks 1, 2, 3).
- A PDF the model cannot read (encrypted, corrupt body after a valid header): the reply fails with a readable "model rejected the file" message naming no secrets, and the user can remove it (Task 6).
- Cost: PDFs bill about 1.6k input tokens per page on every reply; the UI says so before upload (Task 7).

---

## File Structure

- Modify `src/lib/attachments/rules.ts` (kinds, PDF limits, `sniffAttachment`), `src/lib/attachments/store.ts` (kind-aware), `src/lib/attachments/parts.ts` (file part), `src/lib/attachments/model.ts` (file modality), `src/lib/openrouter.ts` (plugins), `src/lib/chat.ts`, `src/app/api/attachments/[id]/route.ts`, `src/components/attachment-picker.tsx`, `src/components/attachment-gallery.tsx`, `src/components/new-prd-form.tsx`, `src/app/prds/[id]/page.tsx`, `src/app/prds/new/page.tsx`, `src/lib/schemas.ts`, `tests/unit/*.test.ts`, `tests/integration/attachments-isolation.test.mjs`, `AGENTS.md`, `docs/PLAN.md`.
- New: `supabase/migrations/20261217000000_pdf_attachments.sql`.

## Task 1: Rules generalised to kinds (pure, unit tested)

**Files:** Modify `src/lib/attachments/rules.ts`, `tests/unit/rules.test.ts`.

**Interfaces — Produces:**
- `PDF_MIME = "application/pdf"`, `MAX_PDF_BYTES = 10*1024*1024`, `MAX_PDFS_PER_PRD = 2`; `type AttachmentMime = ImageMime | "application/pdf"`; `type AttachmentKind = "image" | "pdf"`.
- `kindOf(mime: AttachmentMime): AttachmentKind`
- `sniffAttachment(bytes: Uint8Array): AttachmentMime | null` (replaces `sniffImage`, which is removed; PDF = `%PDF-` at offset 0).
- `extensionFor(mime: AttachmentMime): "png"|"jpg"|"webp"|"pdf"`
- `Existing = { prdImageCount: number; prdPdfCount: number; prdBytes: number; userCount: number }`
- `validateUploadRequest(files, existing)` handles both kinds: per-kind size and count limits, mime allow-list now includes PDF, shared 20 MB and 100-row limits; error text names the file.
- `attachmentBytesOk(actual, declared, mime)` (max by kind), `checkReplyAttachments(files: { sizeBytes: number; mime: AttachmentMime }[])` (counts per kind + 20 MB).

- [ ] **Step 1: Write failing tests** (update the existing ones for the renamed/extended API, then add): `sniffAttachment` returns `"application/pdf"` for `%PDF-1.7` padded to 32 bytes and still the three image types; null for `%PD`, `<html>`, `MZ`; `extensionFor("application/pdf") === "pdf"`; `validateUploadRequest` rejects a 3rd PDF, a 10 MB + 1 PDF, a PDF over 20 MB total with images, `application/x-msdownload`; accepts 2 PDFs of 9 MB plus 1 image of 1 MB? (19 MB ok) and rejects when it makes 20 MB + 1; `attachmentBytesOk(10*MB, 10*MB, "application/pdf") === true` and `attachmentBytesOk(10*MB, 10*MB, "image/png") === false`; `checkReplyAttachments` rejects 3 PDFs.
- [ ] **Step 2: Run** `npm test`. Expected: FAIL (missing exports).
- [ ] **Step 3: Implement** to the signatures above.
- [ ] **Step 4: Run** `npm test`. Expected: all PASS. Then `npx tsc --noEmit` will fail in callers: fix call sites minimally in Task 4 (commit this task with `// kept compiling` shims only if needed; otherwise do Tasks 1 and 4 on one branch state and commit once `tsc` is clean).
- [ ] **Step 5: Commit** `feat(pdf): generalise attachment rules to kinds`.

## Task 2: Migration

**Files:** Create `supabase/migrations/20261217000000_pdf_attachments.sql`. Modify `supabase/verify_rls.sql`.

- [ ] **Step 1: Write the migration:** update the bucket's `allowed_mime_types`; drop the existing CHECK constraints on `public.attachments` that mention `kind`, `mime` or `storage_path` (look them up by `pg_get_constraintdef` in a `DO` block, since two were unnamed) and add named replacements: kind in (`image`,`pdf`); kind/mime pairing; path regex with `pdf` added. Replace `enforce_attachment_limits()` with the per-kind version from Global Constraints (same advisory lock; errors use `check_violation`).
- [ ] **Step 2: Extend `verify_rls.sql`:** show the bucket's allowed types (expect 4) and list the `attachments` check constraints.
- [ ] **Step 3: Checkpoint (needs the user):** the user runs the migration and `verify_rls.sql`. Coding of Tasks 4–7 continues meanwhile.
- [ ] **Step 4: Commit** `feat(db): allow PDF attachments`.

## Task 3: Integration tests (write first, green after the migration)

**Files:** Modify `tests/integration/attachments-isolation.test.mjs`.

- [ ] **Step 1: Add tests:** owner inserts a PDF row (201) and uploads a `%PDF-` body through a signed URL (200) with `content-type: application/pdf`; a row with `kind: "pdf"` but `mime: "image/png"` is refused; a row with `kind: "image"` and `mime: "application/pdf"` is refused; a 3rd PDF row on one PRD is refused; a PDF row with `size_bytes` 10 MB + 1 is refused; the bucket still refuses `text/html`; another user cannot download the PDF object (4xx).
- [ ] **Step 2: Run** `npm run test:integration` before the migration: the PDF-accepting tests FAIL. After: all PASS.
- [ ] **Step 3: Commit** `test(pdf): integration tests for PDF rows and storage`.

## Task 4: Store is kind-aware

**Files:** Modify `src/lib/attachments/store.ts`, `src/lib/schemas.ts` (file list max: 6 images + 2 PDFs = 8).

**Interfaces:** `Attachment` gains `kind: AttachmentKind` and `mime: AttachmentMime`; `readAttachmentBytes(a)` returns `{ bytes, mime }` using `sniffAttachment` and `attachmentBytesOk(actual, declared, a.mime)`; `requestUploads` counts images and PDFs separately and sets `kind` from the mime; `finalizeUpload`'s sibling race check applies per kind (images by count, PDFs by count) plus 20 MB total; the select column list includes `kind`.

- [ ] **Step 1: Unit tests** for any new pure helper you extract (for example a function that decides which sibling rows are surplus), asserting earlier-created rows win per kind.
- [ ] **Step 2: Implement.** `npx tsc --noEmit && npm run lint && npm test`. Expected: clean.
- [ ] **Step 3: Commit** `feat(pdf): kind-aware attachment store`.

## Task 5: Serve route

**Files:** Modify `src/app/api/attachments/[id]/route.ts`.

- [ ] **Step 1: Implement:** for `application/pdf` send `content-disposition: attachment; filename="attachment.pdf"` (a fixed ASCII name, never the stored name); everything else unchanged.
- [ ] **Step 2: Verify in Task 8** (live): owner gets 200 `application/pdf` with the attachment disposition; non-owner and signed-out as for images.
- [ ] **Step 3: Commit** `feat(pdf): serve PDFs as downloads`.

## Task 6: AI input

**Files:** Modify `src/lib/attachments/parts.ts`, `src/lib/attachments/model.ts`, `src/lib/openrouter.ts`, `src/lib/chat.ts`, `tests/unit/parts.test.ts`.

**Interfaces:** `ContentPart` gains `{ type: "file"; file: { filename: string; file_data: string } }`. `attachmentParts(files: { mime: AttachmentMime; bytes: Uint8Array }[])` emits image parts and file parts in upload order, filenames `attachment-1.pdf`, `attachment-2.pdf`, never user names. `chatCompletion(messages, options?: { pdf?: boolean })` adds `plugins: [{ id: "file-parser", pdf: { engine: "native" } }]` to the body when `pdf` is true. `modelAcceptsFiles(): Promise<boolean>` (same cache pattern as `modelAcceptsImages`, modality `"file"`). `replyInThread` passes `pdf: true` when any attachment is a PDF and refuses with an "attachment" `ChatError` when the model lacks `file` input.

- [ ] **Step 1: Write failing tests** in `parts.test.ts`: a PDF yields `{type:"file", file:{filename:"attachment-1.pdf", file_data:"data:application/pdf;base64,<b64>"}}`; user names never appear; mixed input keeps order; `withAttachmentsInFirstUserTurn` still appends to the first user turn only.
- [ ] **Step 2: Run** `npm test`. Expected: FAIL. **Step 3: Implement.** **Step 4: Run** `npm test` + `tsc` + `lint` + `npm run build`. Expected: pass.
- [ ] **Step 5: Commit** `feat(pdf): send PDFs to the model with the native engine pinned`.

## Task 7: UI

**Files:** Modify `src/components/attachment-picker.tsx`, `src/components/attachment-gallery.tsx`, `src/components/new-prd-form.tsx`, `src/app/prds/[id]/page.tsx`, `src/app/prds/new/page.tsx`.

- [ ] **Step 1: Picker:** accept images and PDF (`application/pdf`); heading stays "Mock-ups and screenshots (optional)" but copy covers PDFs ("Images up to 5 MB, PDFs up to 10 MB; 2 PDFs, 6 images per PRD"); add the cost sentence: "PDFs use roughly 1,500 tokens per page on every reply." When the model lacks `file` input, PDF files are refused client-side with a message (images still work).
- [ ] **Step 2: Gallery:** items carry `kind`; PDFs render as a card (name, size, "Download" link to `/api/attachments/{id}`); images unchanged; remove and add work for both.
- [ ] **Step 3: Verify** `npx tsc --noEmit && npm run lint && npm run build`. Browser check in Task 8.
- [ ] **Step 4: Commit** `feat(pdf): picker and gallery support PDFs`.

## Task 8: Verification, docs, review, PR (needs the migration applied)

- [ ] **Step 1:** `npm test` and `npm run test:integration` pass.
- [ ] **Step 2: Browser:** create a PRD with a real PDF whose text includes a distinctive phrase; the review quotes it. Download link works and returns a PDF. An HTML file renamed `.pdf` is rejected with no row or object left. A 3rd PDF is refused. Another user gets 404 on the PDF; signed-out is redirected. Deleting the PRD removes the PDF object.
- [ ] **Step 3:** Update `AGENTS.md` (PDF limits, engine pin, download-only serving, cost) and `docs/PLAN.md`.
- [ ] **Step 4:** Run `ai-code-reviewer` on `git diff main...HEAD` (code only); save the report in `docs/reviews/`; fix Important findings with a failing test first.
- [ ] **Step 5:** Push and open PR B (title `feat: PDF attachments`) listing the migration to apply; post the report as a PR comment. The user merges.
