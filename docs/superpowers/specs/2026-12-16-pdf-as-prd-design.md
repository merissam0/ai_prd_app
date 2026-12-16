> **Note (2026-12-16):** the separate attachment picker mentioned below was removed in PR #6. Only the text-extraction design here still applies.

# Upload a PDF as the PRD — design (short)

## Intent
A PM's PRD is often a PDF export. Today the PRD text box is required and a PDF can only be an extra attachment, so a PDF-only user hits "PRD is required". Users should be able to paste text OR choose a PDF, and the review runs either way. PDF upload is expected to be the most common path.

## Goals / non-goals
- Goal: on New PRD, choosing a PDF fills the PRD text box with the PDF's text; the user can read and fix it, then gets the normal review.
- Goal: the UI says plainly that **the reviewer reads text only** (not layout, tables, images) unless the user also attaches the PDF.
- Non-goal: OCR for scanned PDFs. Anti-goal: silently reviewing a near-empty or garbled extraction.

## Approaches considered
1. **Extract text in the browser, then review like a pasted PRD (chosen).** Cheap, editable, versionable; no server upload limit; loses layout/tables/images; scans have no text.
2. Model reads the PDF as the PRD: no editable text or versions, tokens on every reply.
3. Model transcribes once: handles scans, but an extra AI call and possibly inexact text.

## Design (decisions)
- **Where:** client-side extraction with a PDF text library, loaded only when a PDF is chosen (not in the main bundle). The server is unchanged: it still receives ordinary PRD text, validated by the same zod schema (1–40,000 characters), so no new trust boundary. The extracted text is user-editable before submit.
- **UI:** an "Upload a PDF instead" control next to the PRD box. After extraction: the text box is filled, with a notice "Text extracted from <name>. The reviewer reads this text only: no images, designs, layout or tables. Check it, fix anything that came out wrong." The text box stays required, so the existing validation applies.
- **Original PDF:** never stored or attached by this flow (decided by the user: text only, no images or designs). The notice says so. Mock-ups can still be attached separately with the existing attachment picker.
- **Failures, each a clear message and no silent fallback:** no selectable text (scanned PDF: "paste the text instead"); fewer than a minimum of characters; over 40,000 characters (not truncated: tell the user how far over and let them trim); unreadable/encrypted PDF; file over 10 MB or not a PDF (checked by bytes `%PDF-`, not by name).
- **Existing text:** choosing a PDF when the box already has text asks before replacing it.
- **Pure logic, unit tested:** a function that takes extracted pages and returns normalised text or a reason (empty, too short, too long); joins pages, collapses runs of blank lines, strips control characters.
- **Untrusted content:** extracted text is treated exactly like pasted text (it already goes in the prompt inside `<prd>` tags with the existing neutralising).

## Left to the builder
Choice of library (must run in the browser, be maintained, and have a worker that works under Next 16/Turbopack; verify the build), exact minimum length, exact wording, whether the first line of the PDF suggests a title when the title is empty (my proposal: yes, editable).

## Verification
Unit tests for the extraction rules; a real text PDF fills the box and the review quotes it; a scanned/blank PDF and a fake `.pdf` give clear messages; the PDF itself is not stored; build/lint/types clean; code review on the diff.
