<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

# ai_prd_app

A signed-in product manager pastes a mostly complete PRD and **chats with an AI reviewer** to find gaps before it goes to review. The reviewer opens with a first-pass critique (biggest gaps first, then open questions) and answers follow-ups. The AI feature exists to help one kind of user (a PM about to share a near-final PRD) do one job (stress-test it).

The full plan and data model are in `docs/PLAN.md`.

## Stack

Next.js 16 (App Router, Cache Components on), TypeScript, Tailwind, Supabase (Auth + Postgres with Row Level Security), OpenRouter for LLM calls, zod for validation.

## How the AI feature works

- The LLM is called **only on the server**, in `src/lib/openrouter.ts` (it imports `server-only`, so it cannot be bundled into the browser). The key is `OPENROUTER_API_KEY` in `.env.local`; the model slug is `OPENROUTER_MODEL`.
- `src/lib/chat.ts` builds each request: system prompt (reviewer lens + the latest PRD version inside `<prd>` tags) + the opening review (always pinned) + the last 20 saved messages + the new message. It reserves one of the user's daily replies *before* calling OpenRouter, and refuses to run the opening review twice.
- The PRD is untrusted text. `src/lib/prompts.ts` neutralises `<prd` / `</prd` inside it and the prompt tells the model to treat it as data. That is a mitigation, not a guarantee: the model is only asked to comply.
- Each reply is saved with its model and token counts. The daily cap (40, UTC day) lives in the database function `public.reserve_ai_reply`, which counts and inserts into `ai_usage` atomically under a per-user lock, so parallel requests cannot exceed it. `ai_usage` is insert-only with no link to PRDs, so deleting a PRD cannot reset usage. The cap is hardcoded in SQL (a parameter could be abused by calling the function directly): keep `DAILY_REPLY_CAP` in `src/lib/limits.ts` equal to it. A failed AI call still uses up a reservation. Each user can also keep at most 50 PRDs.

## Data and security rules

- Tables: `prds`, `prd_versions`, `messages`, `user_settings`, `ai_usage`, `attachments` (plus the private storage bucket `prd-attachments`). Function: `reserve_ai_reply` (security invoker, executable by `authenticated` only). Apply migrations in order. Schema: `supabase/migrations/`. Verification queries: `supabase/verify_rls.sql`.
- Every table has RLS enabled with owner-scoped policies `to authenticated` using `(select auth.uid()) = user_id`, and an index on `user_id`. Child tables use composite foreign keys `(parent_id, user_id)` so a row can only point at a parent the same user owns.
- All database access goes through `src/lib/data.ts` and, for attachments, `src/lib/attachments/store.ts` (both `server-only`). Each function calls `requireUser()` (`src/lib/auth.ts`, uses `getUser()`) first and queries as the signed-in user. **The service_role key is never used.** Only `NEXT_PUBLIC_SUPABASE_URL` and the publishable key are exposed to the browser.
- `src/proxy.ts` redirects signed-out visitors to `/login`. That is a convenience, not the security boundary: data functions and Server Actions re-check the user, and RLS is the final lock.
- Server Actions are public POST endpoints. Every action calls `requireUser()` and validates input with zod (`src/lib/schemas.ts`).
- Auth errors are logged server-side by error code; users see generic messages.
- Never put secrets in `NEXT_PUBLIC_*` variables or commit `.env.local` (`.env.example` lists the variable names).

## Uploading a PDF as the PRD

- On New PRD the user can paste text or choose a PDF. The PDF's text is extracted **in the browser** (`unpdf`, loaded only when a PDF is chosen; `src/lib/prd-import-client.ts`) and put in the PRD box for the user to check and edit. The server only ever receives ordinary PRD text, validated by the same zod schema, so there is no new trust boundary. The PDF itself is not uploaded or stored by this flow, and the reviewer reads text only (no images, designs, layout or tables); the UI says so.
- Pure rules live in `src/lib/prd-import.ts` (unit tested): pages joined, control characters removed, at least 50 characters, never truncated (over 40,000 characters is refused with by-how-much). A scanned PDF (no text), a fake `.pdf` (checked by `%PDF-` bytes) and encrypted/damaged files each get a clear message asking the user to paste instead.

## Image and PDF attachments

- A PRD can have PNG, JPEG or WebP mock-ups (5 MB each, 6 per PRD) and PDFs (10 MB each, 2 per PRD), at most 20 MB in total per PRD and 100 rows per user. They belong to the whole PRD, not to a version, and the AI sees all of them with every reply (they are billed as input tokens each time; a PDF is roughly 1,500 tokens per page, and there is no page cap).
- Upload flow: a Server Action creates a row per file and returns one-use signed upload URLs; the browser `PUT`s each file straight to the private bucket (Vercel's request body limit rules out sending files through a Server Action); `finalizeAttachmentAction` then reads the stored object and checks its real size and magic bytes, deleting object and row on failure. The review runs only after that.
- There is **no "validated" column**: a user can write their own rows, so a flag could be forged. The real bytes are re-checked on every use (serving and sending to the model). Rules live in `src/lib/attachments/rules.ts` (pure, unit tested).
- Files are served only through `GET /api/attachments/[id]`, which checks ownership via RLS, sniffs the type from the bytes, and sends `nosniff`, a restrictive CSP and `no-store`. A missing row, another user's row and a missing object all return the same 404. Storage URLs are never put in page HTML.
- Storage policies (`storage.objects`): owner folder only, no update; insert also requires the matching `attachments` row to exist. The bucket itself enforces a 10 MB limit and the image and PDF types. The `attachments.storage_path` check forces `{user_id}/{prd_id}/{id}.{ext}`.
- PDFs: magic bytes `%PDF-`; sent as a `file` content part with a fixed name (`attachment-N.pdf`) and the request pins `plugins: [{ id: "file-parser", pdf: { engine: "native" } }]`, so OpenRouter's paid OCR engine is never used silently (a model that cannot take files makes the reply fail clearly). PDFs are served as a download (`Content-Disposition: attachment`), never rendered in our origin. Limits are enforced per kind in `rules.ts` and by the `enforce_attachment_limits` trigger (migration `20261217000000`). A 400/413/422 from OpenRouter while attachments are sent is reported as "the model could not read an attachment".
- A missing or invalid attachment fails the reply with a message naming the file; it never silently falls back to text only. File names are never put in the prompt (untrusted text).
- Abandoned uploads count toward the limits; a user's stale rows (older than the 2-hour signed-URL lifetime, with no object) are swept on their next upload request. Deleting a PRD removes its objects first.
- Tests: `npm test` (unit) and `npm run test:integration` (cross-user and storage-lock checks against the live project; creates `att-*@mailinator.com` users).

## Cache Components notes

- Anything that reads the session sits behind `<Suspense>`. User data is never cached with `use cache`.
- `createClient()` awaits `io()` first because supabase-js reads the clock after cookies resolve.

## Workflow

- Features go on a branch and merge through a pull request. Run `npx tsc --noEmit` and `npm run lint` before committing.
- Test accounts: never use `example.com` addresses (Supabase rejects them), and never use a real person's email.
