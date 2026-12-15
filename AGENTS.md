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

- Tables: `prds`, `prd_versions`, `messages`, `user_settings`, `ai_usage`. Function: `reserve_ai_reply` (security invoker, executable by `authenticated` only). Apply migrations in order. Schema: `supabase/migrations/`. Verification queries: `supabase/verify_rls.sql`.
- Every table has RLS enabled with owner-scoped policies `to authenticated` using `(select auth.uid()) = user_id`, and an index on `user_id`. Child tables use composite foreign keys `(parent_id, user_id)` so a row can only point at a parent the same user owns.
- All database access goes through `src/lib/data.ts` (`server-only`). Each function calls `requireUser()` (`src/lib/auth.ts`, uses `getUser()`) first and queries as the signed-in user. **The service_role key is never used.** Only `NEXT_PUBLIC_SUPABASE_URL` and the publishable key are exposed to the browser.
- `src/proxy.ts` redirects signed-out visitors to `/login`. That is a convenience, not the security boundary: data functions and Server Actions re-check the user, and RLS is the final lock.
- Server Actions are public POST endpoints. Every action calls `requireUser()` and validates input with zod (`src/lib/schemas.ts`).
- Auth errors are logged server-side by error code; users see generic messages.
- Never put secrets in `NEXT_PUBLIC_*` variables or commit `.env.local` (`.env.example` lists the variable names).

## Cache Components notes

- Anything that reads the session sits behind `<Suspense>`. User data is never cached with `use cache`.
- `createClient()` awaits `io()` first because supabase-js reads the clock after cookies resolve.

## Workflow

- Features go on a branch and merge through a pull request. Run `npx tsc --noEmit` and `npm run lint` before committing.
- Test accounts: never use `example.com` addresses (Supabase rejects them), and never use a real person's email.
