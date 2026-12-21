# Cost indicator and images on messages: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show each AI reply's OpenRouter-reported cost, and let a user attach one image to a follow-up message that stays in the conversation and is read by a vision model.

**Architecture:** Part 1 reads `cost` from the streamed usage chunk and stores it in `messages.cost_usd`. Part 2 resizes the image in the browser, posts it with the message to the reply route (multipart), validates it by magic bytes, and after a complete stream stores it in a private owner-scoped bucket with the message; replies send the 3 most recent stored images (plus the new one) to the model as base64 `image_url` parts, and a same-origin route serves images back to the thread.

**Tech Stack:** Next.js 16 (Cache Components), TypeScript, Supabase (Postgres, RLS, Storage), OpenRouter, Playwright, `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-21-cost-and-images-design.md` (approved 2026-12-21). Two PRs: Part 1 (`feat/cost-indicator`, Tasks 1-3), Part 2 (`feat/message-images`, Tasks 4-12), each with its own migration run by the user BEFORE the code reaches an environment.

## Global Constraints
- Read `node_modules/next/dist/docs/` for any route-handler / `formData` / `Request` detail before using it (AGENTS.md).
- Pure-logic files: no `server-only`, no `@/` imports (relative `.ts` imports) so `node --test` loads them.
- Colours only through semantic tokens; no raw colours or per-component `dark:` pairs.
- Every data function calls `requireUser()`; Route Handlers use `getUserOrNull()` (401); never the service_role key; browser never receives a storage URL or key.
- Constants in `src/lib/limits.ts` equal the SQL; a unit test reads the migration and fails on drift.
- No invented numbers: cost is only what OpenRouter reported; absent means `null` and nothing is shown.
- Migration filenames: `20261222000000_message_cost.sql` (Part 1), `20261222010000_message_images.sql` (Part 2). The user runs them on dev, and on production before merging the PR.
- Commit trailer `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`; run `npx tsc --noEmit`, `npm run lint`, `npm test` before each commit.
- Never push or open a PR without the user's explicit go-ahead.

## Review Focus
Failure modes the tasks' tests would not otherwise exercise; each has a test in the task named:
1. A file whose declared type is `image/png` but whose bytes are not an image (HTML, SVG, a renamed PDF): refused before any paid call (Task 5, 8).
2. A phone photo the browser cannot decode (HEIC) or a huge-dimension image: a plain message, no crash, nothing sent (Task 10, e2e).
3. A reply that ends without a complete stream when an image was attached: nothing saved and no stored object left behind (Task 7).
4. A thread with more than 3 image messages: only the newest 3 are sent, older ones become a text marker, and the history never contains an image part for an assistant message (Task 6).
5. A model that cannot read images: its own error message, not "unavailable" (Task 8).

---

## PART 1: Cost indicator (branch `feat/cost-indicator`, from `main`)

### Task 1: Read cost from the stream
**Files:** Modify `src/lib/sse.ts`; Test `tests/unit/sse.test.ts`.
**Interfaces:** Produces: `StreamEvent` usage variant gains `costUsd: number | null`.
- [ ] **Step 1: Failing tests** (add to `sse.test.ts`): `usage chunk with cost 0.000152 gives costUsd 0.000152`; `missing cost gives costUsd null`; `negative, NaN or string cost gives null`; existing usage tests still pass (they now see `costUsd: null`).
- [ ] **Step 2:** `npm test -- tests/unit/sse.test.ts`. Expected: new tests FAIL.
- [ ] **Step 3:** In `eventsFromJson` add `costUsd: toCost(json.usage.cost)` where `toCost(n): number | null` accepts finite `n >= 0`, else null (no rounding).
- [ ] **Step 4:** run again. Expected: PASS.

### Task 2: Store and show the cost
**Files:** Create `supabase/migrations/20261222000000_message_cost.sql`, `src/lib/cost-format.ts`, `tests/unit/cost-format.test.ts`; Modify `src/lib/data.ts` (`StoredMessage.cost_usd: number | null`, `MESSAGE_COLUMNS`, `NewMessage.costUsd`, `addMessages`), `src/lib/chat.ts` (`saveReply` reply param `costUsd: number | null`), `src/app/api/prds/[id]/reply/route.ts` (capture `event.costUsd`, pass to `saveReply`), `src/app/prds/[id]/page.tsx` (render), `supabase/verify_rls.sql` (note the column), `tests/unit/knowledge-sql-limits.test.ts` or a new `message-cost-sql.test.ts` (migration adds the column with `check (cost_usd >= 0)`).
**Interfaces:** Produces: `formatCost(usd: number | null): string | null` in `cost-format.ts`.
- [ ] **Step 1: Failing tests** `cost-format.test.ts`: `null gives null`; `0 gives "$0.0000"`; `0.000152 gives "$0.0002"`; `0.0015 gives "$0.0015"`; `0.0099 gives "$0.0099"`; `0.01 gives "$0.01"`; `0.1234 gives "$0.12"`; `12.5 gives "$12.50"`. Migration test: file exists, contains `cost_usd numeric(12, 6)` and `check (cost_usd >= 0)`.
- [ ] **Step 2:** run; Expected: FAIL (missing modules/file).
- [ ] **Step 3:** Write `formatCost` (under 0.01: 4 decimals; else 2). Write the migration: `alter table public.messages add column cost_usd numeric(12, 6) check (cost_usd >= 0);`. Thread data layer and route as listed. Page: after the token text append ` · ${formatCost}` when non-null, with a `title` "Cost reported by OpenRouter for this reply (document search not included)".
- [ ] **Step 4:** `npx tsc --noEmit && npm run lint && npm test`. Expected: all pass.
- [ ] **Step 5:** Commit `feat: show the cost OpenRouter reports for each reply`.

### Task 3: Live checks, docs, review (Part 1)
**Files:** Modify `tests/integration/cross-user-isolation.test.mjs` (a negative `cost_usd` is refused with 23514; cost round-trips), `tests/e2e/ai-review.spec.ts` (after the real reply, a `$` amount is visible next to the token counts), `README.md`, `AGENTS.md`, `docs/reviews/2026-12-22-cost-review.md`.
- [ ] **Step 1:** Ask the user to run the migration on dev (stop and wait). Then run `npm run test:integration` and `npx playwright test ai-review`. Expected: pass; read the output.
- [ ] **Step 2:** README/AGENTS.md: the cost line, "reported by OpenRouter, not calculated", deploy-order note (migration before code; production before merging).
- [ ] **Step 3:** Run `ai-code-reviewer` on the branch; fix findings test-first; record the report; commit. Ask the user before pushing and opening the PR (PR body: production migration first).

---

## PART 2: Images on messages (branch `feat/message-images`, from `main` after Part 1 merges)

### Task 4: Limits and migration
**Files:** Modify `src/lib/limits.ts` (`MAX_IMAGES_PER_USER = 100`, `MAX_IMAGE_BYTES = 4 * 1024 * 1024`, `IMAGE_MIME_TYPES = ["image/png","image/jpeg","image/webp"]`, `MAX_IMAGES_SENT = 4`, `MAX_IMAGE_LONG_SIDE = 1568`); Create `supabase/migrations/20261222010000_message_images.sql`, `tests/unit/image-sql-limits.test.ts`; Modify `supabase/verify_rls.sql`.
- [ ] **Step 1: Failing test** `image-sql-limits.test.ts` (reads the migration like `knowledge-sql-limits.test.ts`): `SQL image cap equals MAX_IMAGES_PER_USER`; `bucket file_size_limit equals MAX_IMAGE_BYTES`; `bucket allowed_mime_types equal IMAGE_MIME_TYPES`; `bucket is private (public false)`; `storage policies are to authenticated, scoped by bucket_id and the owner folder, and there is no update policy and nothing for anon`; `messages gets image_path and image_mime with the both-or-neither, mime-in-list, role='user' and length checks`; `the limit trigger function is revoked from public, anon and authenticated`.
- [ ] **Step 2:** run; Expected: FAIL.
- [ ] **Step 3:** Write the migration per the spec's Data section: columns and checks on `messages`; `insert into storage.buckets` (id/name `message-images`, `public false`, size and mime limits, `on conflict do nothing`); policies on `storage.objects` (select, insert, delete) with `(storage.foldername(name))[1] = (select auth.uid())::text`; trigger `enforce_image_limit` (security invoker, `set search_path = ''`, advisory lock, counts messages with `image_path is not null`). Add the constants to `limits.ts`.
- [ ] **Step 4:** run; Expected: PASS. Commit `feat: limits and migration for message images`.
- [ ] **Step 5:** Ask the user to run the migration on dev (stop and wait for the go-ahead).

### Task 5: Pure image rules
**Files:** Create `src/lib/image-rules.ts`, `src/lib/image-resize-rules.ts`, `tests/unit/image-rules.test.ts`, `tests/unit/image-resize-rules.test.ts`.
**Interfaces:** Produces: `sniffImage(bytes: Uint8Array): "image/png" | "image/jpeg" | "image/webp" | null`; `extensionFor(mime): "png" | "jpg" | "webp"`; `fitWithin(width: number, height: number, longSide: number): { width: number; height: number }` (never upscales, keeps aspect ratio, rounds, at least 1); `nextQuality(q: number): number | null` (0.9, 0.8, 0.7, 0.6, then null).
- [ ] **Step 1: Failing tests**: `PNG, JPEG, WebP signatures are recognised`; `a WebP needs RIFF....WEBP, a bare RIFF is refused`; `HTML, SVG, GIF, PDF, empty and 3-byte inputs return null`; `a file renamed .png but starting with %PDF returns null` (Review Focus 1); `extensionFor maps the three types`; `fitWithin 4000x2000 to 1568 gives 1568x784`; `800x600 is unchanged`; `1x5000 gives 1x1568 (no zero side)`; `nextQuality steps down and ends with null`.
- [ ] **Step 2:** run; Expected: FAIL. **Step 3:** implement. **Step 4:** run; PASS. **Step 5:** commit `feat: image type and size rules`.

### Task 6: What the model sees
**Files:** Modify `src/lib/thread-messages.ts`, `tests/unit/thread-messages.test.ts`.
**Interfaces:** Produces: `ModelContent = string | ({ type: "text"; text: string } | { type: "image_url"; image_url: { url: string } })[]`; `ThreadMessage.content: ModelContent`; `buildThreadMessages` input `history` items gain optional `image?: { dataUrl: string } | null` and `imageWasAttached?: boolean`, and `userImage?: { dataUrl: string }`.
- [ ] **Step 1: Failing tests**: `a history user message with an image becomes text + image_url parts`; `only the newest MAX_IMAGES_SENT - 1 history images are sent when a new image is attached, MAX_IMAGES_SENT otherwise`; `older image messages keep their text and get the marker "[An image was attached here and is no longer shown to you.]"`; `assistant messages never get image parts`; `with no images anywhere, content stays a plain string and the output equals today's` (silent-change guard); `the new user message carries userImage`.
- [ ] **Step 2:** run; FAIL. **Step 3:** implement (pure; `dataUrl`s are looked up by the caller, which only downloads the images that will be sent). **Step 4:** PASS (existing tests included). **Step 5:** commit.

### Task 7: Storage access and saving
**Files:** Modify `src/lib/data.ts`, `src/lib/chat.ts`, `src/lib/openrouter.ts` (message type accepts parts); Test `tests/integration/message-images.test.mjs` (Task 11 completes it).
**Interfaces:** Produces in `data.ts`: `StoredMessage` gains `image_path: string | null`, `image_mime: string | null`, `MESSAGE_COLUMNS` updated; `uploadMessageImage(input: { prdId: string; messageId: string; bytes: Uint8Array; mime: ImageMime }): Promise<string>` (path `{userId}/{prdId}/{messageId}.{ext}`); `downloadMessageImage(path: string): Promise<Uint8Array | null>`; `removeMessageImages(paths: string[]): Promise<void>`; `NewMessage` gains `id?: string`, `imagePath?: string`, `imageMime?: string`. In `chat.ts`: `prepareReply(prdId, userMessage?, image?: { bytes: Uint8Array; mime: ImageMime })` returns `PreparedReply` with `image` and a pre-generated `userMessageId`; `saveReply` uploads the image, inserts the messages, and if the insert fails removes the uploaded object.
- [ ] **Step 1:** Implement `data.ts` functions (all `requireUser()`; Storage calls as the user). In `prepareReply`, after the daily reservation and retrieval, load the context messages, download only the images `buildThreadMessages` will send (newest 3), convert to data URLs, build messages (Task 6). `deletePrd`: list the PRD's image paths first, call `removeMessageImages` best effort (log by code), then delete the row.
- [ ] **Step 2: Test (unit, with the pure parts):** none new; behaviour is covered by Task 11 (integration) and Task 12 (e2e). Run `npx tsc --noEmit && npm test`. Expected: pass.
- [ ] **Step 3:** Review Focus 3: in the route (Task 8) an incomplete stream never reaches `saveReply`, so no object is uploaded; add an integration assertion in Task 11 that a failed message insert leaves no object (call `saveReply`-equivalent with a violating row).
- [ ] **Step 4:** Commit `feat: store and read message images`.

### Task 8: The reply route accepts an image
**Files:** Modify `src/lib/request-guard.ts` (rename `isJsonRequest` to `isAcceptedRequest(contentType): boolean`, true for `application/json` or `multipart/form-data`), `tests/unit/request-guard.test.ts`, `src/app/api/prds/[id]/reply/route.ts`, `src/lib/ai-errors.ts` (+ test): `classifyOpenRouterStatus` unchanged, add `IMAGE_UNSUPPORTED_MESSAGE` and handling when a 400/404 comes back for a request that carried an image.
- [ ] **Step 1: Failing tests**: guard: `multipart/form-data; boundary=x is accepted`, `text/plain and application/x-www-form-urlencoded are refused`; ai-errors: `a 400 with an image gives the image message`, `a 400 without an image keeps the generic one`.
- [ ] **Step 2:** run; FAIL. **Step 3:** Route: JSON body as today; multipart: `await request.formData()`, field `content` (zod `messageSchema.shape.content`), optional `image` (`File`): `size > MAX_IMAGE_BYTES` gives 413 "That image is too large."; read bytes; `sniffImage` null gives 400 "That file is not a PNG, JPEG or WebP image." (Review Focus 1); an image with no `content` is refused (images only on follow-ups); the `Origin` check stays first and mandatory. Pass `image` to `prepareReply`; on `OpenRouterError` 400/404 with an image return the image message (HTTP 422, code `invalid`). Read the Next docs on `formData()` size/streaming first (Global Constraints).
- [ ] **Step 4:** run unit tests, tsc, lint. Commit `feat: the reply route accepts an image with a follow-up`.

### Task 9: Serve stored images
**Files:** Create `src/app/api/images/[messageId]/route.ts`; Modify `tests/e2e/protected-pages.spec.ts` (signed-out GET is redirected like other API paths), `src/lib/route-access.ts` only if the proxy needs no change (verify; do not widen access).
- [ ] **Step 1:** GET handler: `getUserOrNull()` 401; `z.uuid()` 404; load the message through a new `getMessageImage(messageId): Promise<{ path: string; mime: string } | null>` in `data.ts` (RLS: another user's id gives null, answer 404); `downloadMessageImage`; respond with `Content-Type` = stored mime, `X-Content-Type-Options: nosniff`, `Cache-Control: private, no-store`, `Content-Disposition: inline`.
- [ ] **Step 2:** `npx tsc --noEmit && npm run lint`. Commit `feat: serve a message's image to its owner`.

### Task 10: Browser: attach, resize, show
**Files:** Create `src/lib/image-resize-client.ts` (`prepareImageForUpload(file: File): Promise<{ ok: true; blob: Blob } | { ok: false; error: string }>`, uses `fitWithin`, `nextQuality`, canvas, WebP with JPEG fallback; refuses originals over 15 MB, undecodable files (HEIC; Review Focus 2) and results still over `MAX_IMAGE_BYTES` with plain messages), `src/components/image-attach.tsx` (button, thumbnail, remove, the one-line privacy note); Modify `src/components/message-form.tsx`, `src/components/use-reply-stream.ts` (`start(content, image?)` sends `FormData` when an image is present, JSON otherwise), `src/app/prds/[id]/page.tsx` (user messages with `image_path` render `<img src="/api/images/{id}" alt="Attached image" loading="lazy">` with a max height, plus the cost line is already there).
- [ ] **Step 1:** Unit tests only for what is pure (Task 5). Implement; keep the Send button disabled while an image is being prepared; a failed send gives text and image back (as text does today); an interrupted reply keeps the picked image in the form.
- [ ] **Step 2:** `npx tsc --noEmit && npm run lint && npm test`. Commit `feat: attach an image to a follow-up message`.

### Task 11: Integration test (live dev project)
**Files:** Create `tests/integration/message-images.test.mjs` (users A and B as in `knowledge-isolation.test.mjs`; run with `--test-concurrency=1`).
- [ ] **Step 1:** Tests: `A uploads an object in own folder and reads it back`; `B cannot read, list, overwrite or delete A's object`; `B cannot upload into A's folder`; `an object over MAX_IMAGE_BYTES or of another mime is refused by the bucket`; `a message row cannot have image_path without image_mime, or an unlisted mime, or on an assistant message`; `B cannot point a message at A's path and read it` (the serving route answers 404 for B); `the 100-image cap holds when messages are inserted directly`; `a message insert that fails leaves no object after cleanup`.
- [ ] **Step 2:** `npm run test:integration`. Expected: all pass (read every result; fix real failures). Commit.

### Task 12: Browser test, docs, review (Part 2)
**Files:** Create `tests/e2e/message-image.spec.ts`; Modify `README.md`, `AGENTS.md`; Create `docs/reviews/2026-12-22-images-review.md`; add a generated test image helper in the spec (a solid red square with a text label, drawn with a canvas in the page or a PNG written with `node:zlib` in the test).
- [ ] **Step 1:** Spec: sign up, create a PRD, first review (real call), attach the red-square image to a follow-up "What colour is the large square? Answer in one word.", the thread shows the image, it survives a reload, `/api/images/<id>` is 200 for the owner and 404 for a second user, 401/redirect signed out; the reply matches `/red/i` (the one non-deterministic assertion; comment says so); a text file renamed `.png` shows the "not a PNG, JPEG or WebP image" message and sends nothing; cost shows. Skipped with `E2E_SKIP_AI=1` like the other AI specs.
- [ ] **Step 2:** Run the full suite (`npm test`, `npm run test:integration`, `npx playwright test`) and `npm run build`; read the output. Manual real-browser check with screenshots (attach, thumbnail, thread image, light and dark, phone width) and verify the open assumptions in the spec (1568 px against the model docs; a 4 MB upload on the deployed site after merge, noted as unverified until then).
- [ ] **Step 3:** README and AGENTS.md (feature, limits, privacy line, deploy order: migration first, bucket policies, "reviewer unavailable if the model has no vision" note). Run `ai-code-reviewer`, `supabase-security-scanner` and `nextjs-security-scanner`; fix findings test-first; record the report; commit. Ask the user before pushing and opening the PR (PR body: production migration first).
