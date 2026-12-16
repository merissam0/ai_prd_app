# Code review: PDF attachments (branch `feat/pdf-attachments`)

Reviewer: `ai-code-reviewer` agent, fresh context, on `git diff main...HEAD`. It read the code only; it did not run the migration or the app. I triaged each finding below.

## Critical
None. The reviewer checked: a non-PDF passing as a PDF (or the reverse) at request, finalize, serve and send-to-model; the user's file name reaching the prompt, a header or a path; the paid OCR engine being used; DB trigger limits vs `rules.ts`; the constraint-dropping `DO` block. No path found for any of them.

## Important
| # | Finding | Decision |
|---|---|---|
| 1 | `classifyOpenRouterStatus` blamed an attachment for any 400/413/422 when any attachment existed (for example a context-length 400 with one small PNG). | **Fixed.** Only blamed when a PDF was sent (`hasPdf`). Tests pin that the same statuses without a PDF stay "unavailable". |
| 2 | The whole picker was gated on image support, so a model that reads PDFs but not images could not attach PDFs, and the label said "images". | **Fixed.** The picker is off only when the model reads neither; each kind is refused client-side with its own message and `accept` follows the model. |
| 3 | UI text claimed "roughly 1,500 tokens per page" with no source. | **Fixed (removed).** The only measurement is 1,624 input tokens for one 1-page test PDF, which includes the prompt text, so it is not a per-page figure. The text now says PDFs use more tokens than images and longer ones more. |
| 4 | Request body is not size-capped; 2 x 10 MB PDFs base64 to about 27 MB of JSON, all in memory, resent every reply. | **Deferred.** Same 20 MB ceiling as images in PR A; OpenRouter/model limits reject it (now reported as "the model could not read an attachment" when a PDF is present). Worth revisiting with a lower PDF total or a page estimate. |

## Minor
- Fixed: stray `;` inside a comment in `schemas.ts`; stale copy ("not valid images", gallery doc comment).
- Deferred: the `DO` block depends on constraint wording (add an assertion that the size and name checks survive); `requestUploads` does not check `modelAcceptsFiles` (the reply is refused later, harmless); `MIN_IMAGE_BYTES` / `prdImageCount` keep image-only names; duplicated `reviewCode` mapping; two cached model-list lookups; picker accessibility (button has no label link); a browser that reports an empty type for a PDF would be refused.
- Missing tests (deferred): `chatCompletion` putting `plugins` in the body only when `pdf` is true; route headers; the `classifyOpenRouterStatus` to `ChatError` mapping; a `%PDF-` row whose object is really a PNG.
- Noted: `CREDITS_MESSAGE` mentions the OpenRouter account, an operational detail shown to end users. Fine for a single-owner tool.
