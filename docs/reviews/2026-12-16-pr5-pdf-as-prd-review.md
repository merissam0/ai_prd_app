# Code review: PDF as the PRD (branch `feat/pdf-as-prd`)

Reviewer: `ai-code-reviewer` agent, fresh context, on `git diff main...HEAD`. It read the code and the `unpdf` source; it did not run the build or the browser. I triaged each finding.

## Critical
None. Trust boundary confirmed: only the PRD text reaches the server, through the unchanged zod schema; the magic-byte check uses bytes only; `unpdf` is imported only from a client module, pinned exactly, no secrets.

## Important
| # | Finding | Decision |
|---|---|---|
| 1 | Stale closure/race: typing or pasting while a PDF is being read, then the PDF overwrites it with no prompt. | **Fixed.** Title and PRD box are read-only while a PDF is read. |
| 2 | Memory leak: a document opened with `getDocumentProxy` is not destroyed by `extractText`. | **Fixed.** `extractText(bytes)` lets unpdf open and destroy it. Re-verified live with a real PDF. |
| 3 | Attach-section label said "Mock-ups and screenshots" while the same picker (also used on the thread page) takes PDFs. | **Fixed (reverted the rename).** Label is "Mock-ups, screenshots and PDFs" again; the PDF-import hint now says that attached mock-ups use more tokens on every reply. Importing and attaching the same PDF would pay twice; the hint explains the difference but nothing prevents it (deferred). |
| 4 | "Exactly at the limit" test did not test the limit (trailing space trimmed). | **Fixed.** Inclusive boundary tests at MAX/MAX+1 and MIN-1/MIN; removed the meaningless assertion. |

## Minor
- Fixed: `\r\n` / `\r` normalised before blank-line collapsing (test RED→GREEN); dead trailing-space replace removed; `suggestTitle` caps by UTF-16 length and never splits a surrogate pair (test RED→GREEN); a failed import clears the previous "extracted" notice.
- Deferred: zero-width, bidi and C1 control characters are not stripped (the text is as untrusted as pasted text; `AGENTS.md` says "control characters", which is accurate for C0 only); parsing runs on the main thread so a very large PDF can freeze the page briefly (10 MB cap only; no page or time cap); `window.confirm` is blocked in some embedded contexts and cancelling leaves the previous notice; `createPrdAction` still echoes `title`/`content` in `values` though the form no longer reads them; the design doc line about attaching the PDF is superseded by the text-only decision.
