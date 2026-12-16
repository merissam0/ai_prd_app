> **Superseded (2026-12-16):** image and PDF attachments were removed (PR #6); the reviewer is text only. Kept as history: do not implement from this document.

# Attachments for ai_prd_app: images first, then PDF

Status: draft for approval (2026-12-15), revised after the fresh-reader check. Attachments belong to the whole PRD (user's decision). Project context: `docs/PLAN.md`, `AGENTS.md`.

## Intent and why
A PM reviewing a PRD usually has more than text: the PRD contains mock-ups and sometimes the whole document lives in Notion or
Google Docs. With paste-only input the reviewer sees half the PRD and cannot judge whether the mocks match the written requirements.
The user said paste-only is "a poor user experience" and chose: **images first, then PDF**, uploaded **straight to storage**.
This also covers the rubric's optional "Multimodal input" task (images sent to a vision-capable model through OpenRouter).

## Goals
- Attach PNG, JPEG and WebP images to a PRD, and see them in the thread.
- The AI reviewer sees the attached mocks next to the PRD text and can critique them and compare them with the text.
- Slice 2: attach PDFs (for example a Notion or Google Docs export with embedded mocks) and send them to the model.
- Files are private: only the owner can upload, list, read or delete them, enforced by the database and storage, not just by the UI.
- Large files work after deployment (the server never receives the file bytes during upload).

## Non-goals (v1)
- Attaching files to individual chat messages (files belong to the PRD as a whole, not to a version or a message).
- Word files, SVG, GIF, video, audio, drag-to-reorder, image editing, OCR beyond what the model does natively.
- Notion or Figma link import.
- Stripping EXIF metadata or re-encoding images (files are stored and forwarded as uploaded).
- Automatic re-review when a file is added (the user can simply ask in chat).

## Anti-goals (failure even if it "works")
- Any path where one user can read, list, overwrite or delete another user's file.
- Any secret, storage key, or long-lived storage link reaching the browser or the page HTML.
- A file the app has not validated being sent to the model or served to a browser.
- The paid OCR PDF engine being used silently (it bills $2 per 1,000 pages on top of tokens).
- Storage growing without bound for one user.

## Constraints
- Next.js 16 with Cache Components; session reads behind `<Suspense>`; all data access in `src/lib/data.ts` (`server-only`).
- No Supabase client in the browser (keep this rule). No `service_role` key anywhere.
- OpenRouter only, called from the server. Current model `anthropic/claude-sonnet-5.5` lists `text, image, file` input.
- Supabase signed upload URLs: created with `createSignedUploadUrl(path)`, used by a plain HTTP `PUT` to
  `<project>/storage/v1/object/upload/sign/<bucket>/<path>?token=...`, valid for **2 hours**, need no other auth.
  So a URL must be single-path and handed only to its owner.
- As understood (verify before deploy): Vercel limits a function's request body to about 4.5 MB, and Next.js Server Actions default
  to a 1 MB body. This is why the file bytes do not go through our server.
- Server-side checks must not rely on the browser: file names, declared types and sizes from the client are untrusted.

## Approaches considered
1. **Upload through our server** (Server Action or route). Simplest, validates before saving, but capped by Next.js and Vercel
   body limits, so big mocks and PDFs fail once deployed. Rejected.
2. **Upload straight to storage with a signed upload URL, validate afterwards.** Handles 10 MB files and the deploy limit; more steps;
   validation happens just after the file lands in a private bucket. **Chosen by the user.**
3. Shrink images in the browser, then option 1. Helps images only, changes the mocks the AI sees. Rejected.

## Design

### Storage and data
- **Bucket** `prd-attachments`, created in the migration, **private**, with bucket-level `file_size_limit` = 10 MB and
  `allowed_mime_types` = png, jpeg, webp in slice 1 (pdf added by a slice-2 migration). Storage enforces these on upload as a second lock.
- **Object path:** `{user_id}/{prd_id}/{attachment_id}.{ext}`. `ext` comes from the validated type, never from the user's file name.
- **Storage policies** (on `storage.objects`, role `authenticated`, scoped to this bucket and to the owner's folder,
  `(storage.foldername(name))[1] = (select auth.uid())::text`): select, insert, delete. No update (uploads never overwrite).
- **Table `attachments`**: `id`, `user_id`, `prd_id` (composite foreign key `(prd_id, user_id)` like the other tables,
  `on delete cascade`; files belong to the PRD, not to a version), `kind` (`image` or `pdf`), `mime`, `size_bytes`, `original_name` (display only,
  sanitised, max 200 chars), `storage_path` (unique), `created_at`. RLS enabled, owner-scoped select, insert, delete; **no update policy**.
  Index on `user_id`.
- **No "validated" flag in the database.** A user can write any column of their own rows through the API, so a flag could be forged and
  only the `service_role` key could be trusted to set it. Instead, **every use re-checks the bytes** (see Validation).

### Limits (author's calls; change freely)
- Images: png, jpeg, webp, at most **5 MB** each, at most **6** per PRD.
- PDFs (slice 2): at most **10 MB** each, at most **2** per PRD. Page and provider limits to be confirmed at build time.
- At most **100** attachment rows per user. Total bytes sent to the model per reply at most **20 MB**.
- All limits checked server-side when an upload is requested, and again at finalize.

### Upload flow
1. **Create PRD (existing form, plus a file picker).** The browser sends the title, text, persona and, for each chosen file, only
   `name`, `type` and `size`. The server action (signed-in user required) validates the metadata and the limits, creates the PRD and
   version, inserts one `attachments` row per file (path decided by the server), and returns one signed upload URL per file.
   It does **not** run the review yet. With no files, behaviour is unchanged: create, review, redirect.
2. **Browser uploads** each file with `PUT` to its signed URL (progress shown per file).
3. **Finalize** (Server Action per file): the server reads the stored object's real size and first bytes **as the user** (storage
   select policy), checks magic bytes against the claimed kind (PNG `89 50 4E 47`, JPEG `FF D8 FF`, WebP `RIFF....WEBP`, PDF `%PDF-`)
   and the size limit. On any failure it deletes the object **and** the row and returns a specific error to show.
4. **Start review:** once all files are finalized (or skipped after failure), the browser calls the existing opening-review action and
   is redirected to the thread. If the tab closes mid-way, the PRD exists without a review and the thread page's existing
   "Run opening review" button recovers it. Rows whose upload or finalize never completed show as broken and can be deleted.
- **Adding a file later:** the thread page offers "Add file", same three steps, attached to the PRD, no automatic review. Outdated
  mocks stay until the user removes them, and a new text version never drops or copies attachments.
- **Removing a file:** deletes the object, then the row.
- **Deleting a PRD:** the server first lists the PRD's attachment paths and removes those objects, then deletes the PRD (rows cascade).
  A failed object delete is logged; an orphaned object is accepted (it is private and counted against nothing the user can see).

### Validation (defence in depth)
Declared type and size at request (limits), bucket MIME and size lock at upload, magic bytes and real size at finalize, and magic
bytes again whenever bytes are used: in the serve route and before building the AI request. SVG is not allowed anywhere.

### Serving files to the browser
A route handler `GET /api/attachments/[id]`: requires a signed-in user, loads the row through RLS, downloads the object as the user,
sniffs the bytes, and responds with the sniffed type (allow-list only), `X-Content-Type-Options: nosniff`,
`Content-Security-Policy: default-src 'none'; sandbox`, `Cache-Control: private, no-store`. Images are shown with `<img>`; PDFs open in
a new tab. A non-owner, a missing row, and a missing object all return the same 404. No storage links appear in page HTML.

### What the AI sees
- **All of this PRD's attachments** (and the latest version's text), never another PRD's. The user removes outdated mocks.
- Files cannot sit in the system message, so they are merged into the **first user turn** of the request (before the history), after
  a short text line stating they are attachments for the PRD and are untrusted content (the same data-not-instructions handling as
  the PRD text). Images use `image_url` data URLs; PDFs use a `file` content part with base64 data (exact OpenRouter shapes to be
  confirmed against the live API at build time).
- The server downloads the bytes each time a reply is built, re-checking magic bytes, size and the 20 MB total.
- **Cost warning:** attachments are input tokens on **every** reply in the thread, not once. Token counts per reply are already shown
  and saved. Prompt caching or a per-reply "include attachments" switch are options for the builder, not required for v1.
- **PDF engine:** the current model accepts files natively, which bills as ordinary input tokens. The request must never fall
  back to the paid OCR engine silently (pin the engine or fail with a clear error).
- If the configured model does not accept image input, uploading is disabled with an explanatory message instead of failing mid-review.

### Failure handling
Specific, human messages for: wrong type or content, too big, too many, upload failed, model unavailable, model rejected the file.
A failed finalize removes its row and object. Provider errors are logged by status only (never the file or the key).

## Decisions after the fresh-reader check (author's calls unless marked)
- **Attachments belong to the whole PRD** (user's decision). No `version_id` on `attachments`. Per-PRD limits count all of a PRD's files.
- **No pending/validated column.** The "no flag" rule is about trust decisions. For display, the thread simply shows each attachment; a
  file that fails to load shows "unavailable: remove or re-upload". A PRD with unfinalized files is a normal PRD in the list.
- **The review never silently drops a file.** The opening-review and chat actions re-check every attachment's object and magic bytes. If
  any is missing or invalid, the reply **fails with a message naming the file**; the user removes it (or re-uploads) and retries.
- **Abandoned uploads** (tab closed mid-way) count toward the row limits, so they cannot accumulate. On the user's next upload request
  the server deletes that user's rows older than 2 hours (the signed-URL lifetime) whose object does not exist. No cron job.
- **The 20 MB cap counts raw bytes per PRD and is checked at upload request time** (sum of the PRD's existing files plus the new one),
  so a PRD can never exceed it. Base64 adds about a third on the wire; if the provider still rejects a large request, show
  "model rejected the file" and log the status only.
- **Serving large files:** the serve route checks ownership, reads the first bytes to sniff the type, then **streams** the object
  (server-side fetch of a signed read URL that never leaves the server). If deployed testing shows the platform caps streamed responses,
  fall back to redirecting to a signed read URL valid 60 seconds, generated only after the ownership and type checks and never placed in
  page HTML. Verify on the deployed app.
- **Signed upload URLs are created without overwrite** (`upsert: false`). The user's own insert policy already permits uploads under
  their folder, so the 2-hour token adds convenience (the browser holds no storage client), not extra privilege. Real controls: storage
  policy, bucket size and type lock, finalize check, per-use byte checks.
- **Function limits:** downloading attachments and calling the model must fit the host's maximum function duration and memory; set
  `maxDuration` when deploying.

## Verification plan
- Migration applied by the user in the SQL Editor (bucket plus policies plus table); extend `supabase/verify_rls.sql`.
- Cross-user tests through the REST and storage APIs with the publishable key: user B cannot create an upload URL under A's folder,
  cannot read, list, overwrite or delete A's object, cannot read A's attachment rows, cannot insert a row pointing at A's PRD, and the
  serve route returns 404 for A's file.
- Upload rejection tests: an `.exe` renamed `.png`, an SVG, a 6 MB image, a 7th image, a file whose bytes do not match its claimed type.
- Real vision test with a small generated mock image: the reply must refer to something that is only in the image.
- Delete tests: removing an attachment and deleting a PRD remove the objects.
- `tsc`, `eslint`, `next build`, and an `ai-code-reviewer` run on each PR, recorded in `docs/reviews/`.
- Update `docs/PLAN.md` (the "file upload" non-goal is reversed) and `AGENTS.md`.

## Delivery
- **PR A, `feat/image-attachments`:** migration (bucket, storage policies, table), upload flow, serve route, thread display,
  AI vision input, delete cleanup, tests, docs.
- **PR B, `feat/pdf-attachments`:** bucket allow-list migration, PDF validation and limits, `file` part to OpenRouter, tests, docs.

## Left to the builder
File-picker and progress UI details, exact Server Action and route layout, sanitising of display names, how to batch finalize calls,
exact OpenRouter content-part shapes, error wording, caching strategy for attachment bytes within a request.
