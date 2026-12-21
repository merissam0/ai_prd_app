# Cost indicator and images on messages: design

Status: draft for approval (2026-12-21). Project context: `AGENTS.md`, `docs/PLAN.md`. Earlier attachments design (`2026-12-15-attachments-design.md`) is superseded history: this is a different shape (an image on one message, not files on the PRD).

## Intent
Two optional tasks of the Sprint 3 brief, chosen by the user as the last ones.
1. **Usage / cost indicator.** Each AI reply shows what it cost. The user's decision: **use the cost OpenRouter reports for that call** (never a price-list calculation: no invented numbers).
2. **Multimodal input.** A PM attaches an image (a mock-up, a screenshot) to a follow-up message; a vision-capable model (OpenRouter) sees it and the reply uses what it sees. The user's decision: **the image stays in the conversation** (still shown after a reload, still visible to the model in follow-ups). Approach chosen by the user: **resize in the browser, upload through our server** (option 1 of three).

## Facts checked (2026-12-21)
- A streamed chat reply from OpenRouter ends with a usage chunk that already carries `cost` in USD (live probe: 16 prompt + 12 completion tokens, `cost` 0.000152). No request flag needed. Image tokens are part of `prompt_tokens`, so an image's cost is inside `cost`.
- Replies already store `prompt_tokens` / `completion_tokens` and show "N in / M out tokens" (`src/app/prds/[id]/page.tsx`).
- `anthropic/claude-sonnet-5.5` accepts image input. OpenRouter takes images as `image_url` content parts with a base64 data URL.
- CSP `img-src` already allows `'self'`, `data:`, `blob:`; the browser never talks to Supabase or OpenRouter (keep it so).
- The reply route (`src/app/api/prds/[id]/reply/route.ts`) requires `application/json` and an allowed `Origin`; a reply is saved only after a complete stream (`saveReply`).

## Goals
- Cost per reply, from OpenRouter, shown next to the token counts; older replies without it show tokens only.
- Attach one image to a follow-up message; see it in the thread (also after reload); the reviewer's reply uses it; later follow-ups can still see recent images.
- Images are private: only the owner can store, read or delete them, enforced in the database and storage, not only the UI.
- Nothing about this weakens existing guarantees (daily reply cap, interrupted reply saves nothing, RLS owner scoping, no service_role).

## Non-goals
- Images in the opening review, several images per message, PDFs, GIF/SVG/HEIC, image editing, OCR beyond what the model does, cropping UI, deleting a single image (deleting the PRD deletes its images).
- A per-user cost total, a budget, or a "remaining" meter.
- The document-search embedding cost is not added to a reply's cost (tiny; the tooltip says so).

## Anti-goals
- Any path where one user can read, list, overwrite or delete another user's image.
- Serving user-supplied bytes to a browser without checking them (type, size, magic bytes) and without `nosniff`.
- An invented or estimated cost presented as fact.
- A reply that silently drops the image (the user must know if the model could not read it).
- Image storage growing without bound.

## Approaches (decided with the user)
- **Cost:** OpenRouter-reported cost (chosen) over a price-list estimate (rejected: invented numbers, goes stale).
- **Images, option 1 (chosen):** browser resizes and re-encodes, our server validates and stores in a private bucket, the model gets it from storage via the server. Rejected: option 2 (signed direct upload: file lands before it is validated, more moving parts), option 3 (bytes in a Postgres table: bloat, awkward through the API).

## Design

### Part 1: cost (small; its own PR and migration)
- `src/lib/sse.ts`: the usage event also carries `cost` (finite, non-negative number, else `null`).
- Migration `20261222000000_message_cost.sql`: `messages.cost_usd numeric(12,6)` null, `check (cost_usd >= 0)`. No new grants needed (table-level).
- `saveReply` stores `cost_usd` with the tokens; `reply-events`/types carry it; the thread page shows `· $0.0123` after the token counts. Format: under $0.01 show four decimals (`$0.0015`), otherwise two (`$0.12`); unit tested. Hover text: "Cost reported by OpenRouter for this reply (document search not included)".
- Old rows and replies whose stream carried no cost: `null`, nothing shown.
- **Deploy order:** the code writes `cost_usd` on every reply, so the migration runs on each environment BEFORE the code.

### Part 2: images (own PR and migration)
**Data**
- Migration `20261222010000_message_images.sql`:
  - `messages.image_path text` (null) and `messages.image_mime text` (null); checks: both null or both set; mime in (`image/png`, `image/jpeg`, `image/webp`); only on `role = 'user'`; `char_length(image_path) <= 200`.
  - Private bucket `message-images` (created in the migration) with `file_size_limit` = 4 MB and `allowed_mime_types` png/jpeg/webp (second lock).
  - Policies on `storage.objects` for `authenticated`, bucket-scoped and owner-folder-scoped (`(storage.foldername(name))[1] = (select auth.uid())::text`): select, insert, delete. No update.
  - Trigger: at most 100 images per user (advisory lock, same pattern as the other limits). `MAX_IMAGES_PER_USER` in `limits.ts` equals the SQL; a unit test reads the migration.
  - Object path: `{user_id}/{prd_id}/{message_id}.{ext}` (ext from the validated type, never from the file name). A message's id is generated by the server before saving.
  - Deleting a PRD cascades to its messages; storage objects are removed by the delete-PRD action before the row goes (best effort, logged by code; orphaned objects are private and bounded by the per-user cap).
- Existing explicit-grants rule: `messages` already has table-level grants; verify with `supabase/verify_rls.sql` (extend its checks for the bucket policies).

**Browser (`src/lib/image-resize-client.ts`, `message-form.tsx`)**
- Attach button next to Send, on follow-ups only. Accepts png/jpeg/webp. Shows a thumbnail with a remove button, and a note: "The image is sent to the AI provider."
- Resize: longest side at most **1568 px** (assumption: the value Anthropic recommends; confirm in the model docs before building), re-encode as WebP quality 0.9 (JPEG where the browser cannot encode WebP), which also removes EXIF. If the result is over 4 MB, lower quality in steps, then refuse with a plain message. Original over 15 MB is refused before decoding. Pure size/format rules are unit tested; canvas work is browser-tested.

**Server**
- Reply route accepts `multipart/form-data` (`content` text, optional `image` file) as well as JSON. The `Origin` check stays mandatory for both (multipart is a form-like content type, so Origin is the cross-site check; the session cookie is the real lock). `isJsonRequest` becomes `isAcceptedRequest`.
- Validation before anything paid: size at most 4 MB; magic bytes decide the type (PNG, JPEG, WebP signatures; the declared type and file name are ignored); a non-matching file is a 400 with a plain message. Pure `sniffImage(bytes)` in `src/lib/image-rules.ts`, unit tested.
- `prepareReply` is unchanged in order (found, exists, reserve, retrieve); the image bytes ride along in memory.
- Storage write happens in `saveReply` after a complete stream, together with the message insert (an interrupted reply saves nothing, image included). If the upload fails the reply is `save_failed` like any save failure; if the insert fails the uploaded object is deleted.
- **What the model sees (`thread-messages.ts`, pure, tested):** the three most recent image-bearing messages in the history window, plus the new one, go as `image_url` data URLs (the server downloads them from storage as the user, so RLS applies). Older images become a text marker in the message ("[image attached here, no longer shown]"), so the conversation still makes sense. `MAX_IMAGES_SENT = 4` (3 stored + the new one).
- **Serving:** `GET /api/images/[messageId]`: `getUserOrNull()` (401), UUID check, load the message as the user (RLS: another user's id is a 404), download from storage as the user, respond with the stored mime, `X-Content-Type-Options: nosniff`, `Cache-Control: private, no-store`. The thread uses it as an `<img src>` on our own origin (CSP unchanged).
- **A model that cannot read images** (OpenRouter 400 for an image input): the reply fails with its own message ("This model cannot read images"), not the generic "unavailable"; the daily slot is used as for any failed call. Documented, because the model slug is an environment variable.
- The image is part of the saved user message; the daily reply cap already bounds images per day (40).

**Privacy and cost notes**
- The image leaves the database for OpenRouter and its provider (like PRD text). The attach UI says so in one line; README/AGENTS.md say it. (`data_collection: "deny"` is not set on chat calls today; out of scope here, noted.)
- Image tokens raise `prompt_tokens` and cost; Part 1 makes that visible.

### Tests
- Unit: cost parse/format, `sniffImage`, resize rules, `buildThreadMessages` with images (last 3 only, marker for older), limits-vs-SQL (`MAX_IMAGES_PER_USER`, size, mimes), request-guard.
- Integration (live dev project): B cannot read, list, overwrite or delete A's object; B cannot point a message at A's folder; size and mime limits hold when called directly; the 100-image cap; `image_path` only on user messages.
- Playwright: attach a generated test image (a solid red square with a text label) to a follow-up; the thread shows it, it survives reload, a signed-out request and another user get 401/404 for its URL; a real vision reply to "What colour is the large square?" mentions red (one real model call; the only non-deterministic assertion, stated in the test); cost shows after a reply; a failed or oversized image shows a plain message.

## Constraints
- Next.js 16 / Cache Components rules in `AGENTS.md`; read the relevant docs in `node_modules/next/dist/docs/` before writing route-handler or `formData` code.
- Only the user runs migrations (two: cost first, images second) on dev and production; code must not run on an environment before its migration.
- Vercel's request body limit (about 4.5 MB, to be verified) is why the upload is capped at 4 MB after resizing.
- No `service_role`; the browser never gets a storage URL or key.

## Left to the builder
Exact thumbnail layout and copy, WebP quality steps, error wording, file names. Anything that changes a number above or a rule in Goals/Anti-goals comes back to the user.

## Open assumptions (verify while building)
1. 1568 px long side is the right size for this model (check the model docs).
2. Vercel's body limit allows a 4 MB multipart body to a route handler.
3. Supabase auth cookies are `SameSite=Lax`, so a cross-site form POST carries no session (the Origin check is the second lock either way).
4. The configured production model accepts images.
