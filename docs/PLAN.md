# ai_prd_app: plan (v2, chat-based, approved 2026-12-15)

Project name: **ai_prd_app**.

## What it is
A signed-in PM pastes a mostly-complete PRD, then **chats with an AI reviewer** about it. The server calls an
LLM via OpenRouter with the PRD as context. The reviewer pushes back, finds gaps, and answers follow-ups.
PRDs, versions, and the full conversation are saved per user.

User: a PM with a near-final PRD. Job: find holes before reviewers do, by arguing with a reviewer.

## Product decisions (expensive to change later)
- Accounts: multi-user, Supabase Auth email/password. Each user sees only their own rows.
- Interaction: **chat**, one conversation thread per PRD. Pasting a PRD starts the thread, and the AI opens with
  a first-pass review (biggest gaps first, then open questions) without the user having to ask.
- Reviewer lens (persona): Skeptical CTO, Customer, Engineer, plus a user-saved custom rubric.
  Persona is stored on the PRD and can be switched mid-thread. Each assistant message records which persona wrote it.
- Versions: pasting a revised PRD adds version N+1 to the same thread, with a visible divider in the chat
  ("Version 2 added"). The model always sees the **latest** version plus recent chat. Older versions are kept in the
  database for history but not sent to the model.
- Context control: system prompt + latest PRD version + last N messages (N fixed in code). Max PRD length enforced.
- Deletes: hard delete with ON DELETE CASCADE (prd -> versions -> messages), behind a confirm dialog.
- Time: all timestamps `timestamptz` (UTC), shown in the browser's timezone.
- Cost guard: max PRD length and a per-user daily message cap, enforced server-side.

## Data model (all tables: RLS on, `to authenticated`, `(select auth.uid()) = user_id`, index on user_id)
- `prds` (id, user_id, title, persona, created_at)
- `prd_versions` (id, user_id, prd_id, version_number, content, created_at)
- `messages` (id, user_id, prd_id, version_id, role, persona, content, model, prompt_tokens, completion_tokens, created_at)
  - `version_id` = the PRD version that was in context when the message was sent.
- `user_settings` (user_id pk, default_persona, custom_rubric)
- `ai_usage` (id, user_id, model, created_at): insert-only, no FK to PRDs. Added after code review (see below). Written only by `reserve_ai_reply()`.
Separate select/insert/update/delete policies per table.
Dropped from v1: structured scorecards and the version-compare view.

## Architecture
- Next.js (App Router), TypeScript, `@supabase/ssr`, zod.
- `proxy.ts` refreshes the session and redirects signed-out visitors (convenience only).
- Server-only data layer (`import "server-only"`) re-checks `getUser()` on every call.
- Chat endpoint: a server route that verifies the user, loads the PRD and recent messages, calls OpenRouter,
  **streams** the reply to the browser, then saves the user message and the assistant message.
  Key lives in `.env.local` as `OPENROUTER_API_KEY`, never `NEXT_PUBLIC_`. Model slug comes from env `OPENROUTER_MODEL`.
- Auth errors logged server-side by code, generic messages shown to users.

## Phases
Status as of 2026-12-15: phases 1 to 4 done, phase 5 next. See "Status and decisions made while building" at the bottom.

1. Plan (this file) -> approval. DONE
2. DONE. Scaffold into the empty folder, `git init`, first commit, `.gitignore` for `.env*` (keep `.env.example`), `.vercel`.
   Keep generated AGENTS.md, add an app section below it. Create GitHub repo.
3. DONE. Supabase setup (you act in the dashboard): create project, keys into `.env.local`, disable Confirm email for dev,
   apply migrations via the SQL Editor.
4. DONE. Thin vertical slice: sign up -> paste PRD -> AI opening review -> one follow-up -> reload and see history.
   Two-user RLS check.
5. Features, each on its own branch and PR: streaming, personas and custom rubric, versions, usage and model display.
6. Security scan, then ai-code-reviewer on a PR (record the report), README, deploy to Vercel.

## Rubric mapping
- Server-side LLM, key never in browser: phase 4
- Auth plus RLS plus incognito lockout check: phase 4 and 6
- README plus merged PR with ai-code-reviewer report: phase 6
- AGENTS.md: phase 2
- Bonus: cross-user privacy test (user B cannot read user A's PRDs or messages)
- Optional picks (proposed): streaming, model display, usage indicator, Vercel deploy, Playwright

## Non-goals (v1)
Teams or sharing, PRD import from Notion, structured scorecards, RAG.

## Status and decisions made while building

Done (phases 1 to 4, branch `feat/vertical-slice`): auth (sign up, sign in, sign out), proxy redirect for signed-out
visitors, PRD creation, opening review, follow-up chat saved per user, delete, token counts and model shown per reply.
Verified: signed-out lockout, 20 cross-user RLS checks, key absent from the browser bundle, production build passes.

Decisions that differ from or add to the plan above:
- **Composite foreign keys.** Child tables reference `(parent_id, user_id)`, not just `parent_id`. RLS does not check
  foreign keys, so without this a user could attach their own rows to another user's PRD.
- **Immutable history.** `prd_versions` and `messages` have no update policy. A revision is a new row.
- **Limits** (`src/lib/limits.ts`, with matching DB checks): PRD 40,000 characters, chat message 4,000, title 200,
  custom rubric 4,000 (DB), 40 AI replies per user per UTC day, last 20 messages sent to the model, 2,000 reply tokens.
- **Opening review is stored without its instruction.** When replaying history that starts with an assistant message,
  the opening instruction is restored in front of it. (A first attempt dropped the review from context; fixed.)
- **Server Actions, not a chat route handler, for the slice.** Streaming (phase 5) adds a route handler.
- **Cache Components is on** (scaffold default). Session reads sit behind `<Suspense>`, user data is never cached with
  `use cache`, and `createClient()` awaits `io()` first because supabase-js reads the clock after cookies resolve.
- **No Supabase client in the browser.** All data access is server-side, so the browser only ever holds the session cookie.
- **Model:** `anthropic/claude-sonnet-5.5` via `OPENROUTER_MODEL`. Observed on one sample PRD: 444 input and
  1,145 output tokens for the opening review (about $0.012 at the listed $2 / $10 per million tokens).

Still to do:
- Phase 5, each on its own branch and PR: markdown rendering of replies (they currently show raw `**` and `##`),
  streaming, custom persona with saved rubric (`user_settings`), PRD versions with divider, readable model name.
- Phase 6: `/security-scan`, ai-code-reviewer on a PR (record the report), README, Vercel deploy with an incognito
  check, re-enable email confirmation with real SMTP before real users.
- Bonus: turn the throwaway cross-user check into a committed automated test. Playwright for the AI feature.
- Housekeeping: delete the 3 test users from Supabase (Authentication > Users). Silence the stray-lockfile warning
  with `turbopack.root`.

### Changes after the first code review (PR #1, `docs/reviews/2026-12-15-pr1-ai-code-review.md`)
- **Daily cap moved to `ai_usage`.** It used to count assistant rows in `messages`, which cascade-delete with the PRD, so a user at
  the cap could delete the PRD and reset it. `ai_usage` has no foreign key to PRDs and no update or delete policy. Migration
  `20261215010000_ai_usage.sql`. Replies made before this migration are not backfilled.
- **Opening review is pinned** at the front of the context for long threads, then the last 20 messages.
- **`<prd` tags inside a PRD are neutralised** before the text goes into the prompt. A mitigation only.
- **Opening-review failures are explained** on the thread page (`?review=limit|unavailable`) instead of being swallowed.
- **Sign-up "check your email" is a neutral notice**, not a red error.
- **Known and deferred:** `createPrd` is two inserts, not one transaction (an orphan is logged if cleanup fails).

### Changes after the second code review (`docs/reviews/2026-12-15-pr1-ai-code-review-2.md`)
- **Atomic cap.** `reserve_ai_reply()` (migration `20261215020000`) counts and inserts under a per-user advisory lock, called
  before the AI call. This replaces the earlier check-then-act and closes the concurrent-send race. A failed AI call still counts as an
  attempt. The cap (40) is hardcoded in the function; the token columns on `ai_usage` were dropped (tokens live on `messages`).
- **Opening review can only run on an empty thread** (enforced in `replyInThread`, not just hidden in the UI).
- **User message and reply are saved in one insert**, with explicit timestamps, so a thread never gains an unanswered user message.
- **At most 50 PRDs per user.**
- **Sign-in checks presence only**, so accounts with short or long passwords can still sign in.
- **Tolerant parsing of OpenRouter `usage`**, so a billed reply is never discarded.
- **Cleanup:** dropped the unused `messages_user_id_created_at_idx`; skip the extra query on short threads; the stale `?review=` notice is
  cleared after a retry.
- **Deferred:** Vercel function duration (`maxDuration`) is handled in the deploy step.

### After the third code review (`docs/reviews/2026-12-15-pr1-ai-code-review-3.md`)
- Fixed: `?review=` accepts only known keys (a crafted value such as `__proto__` crashed the page); only `limit` or `unavailable`
  can reach that parameter; one shared column list for PRD queries.
- **Known limitations (deferred on purpose):**
  - Two tabs submitting the opening review within the same few seconds can both pass the "no review yet" check, costing one extra
    paid call and saving a second review. Fix when needed: a flag column plus a partial unique index on `messages` (another migration).
  - If saving a reply fails after the paid call, the reply is lost and the reservation stays used.
  - The 50-PRD limit is checked before the insert, so parallel submits can slightly exceed it.
  - No automated tests yet for the context-window logic; add with the Playwright and cross-user tests.

## Attachments (added 2026-12-15, reverses the earlier "paste only" non-goal)

PRDs often contain mock-ups, so a text-only paste was a poor experience. PR A added image attachments (PNG, JPEG, WebP); PR B adds PDF (10 MB, 2 per PRD, native parsing engine pinned, download-only serving). Plan B: `docs/superpowers/plans/2026-12-16-pdf-attachments.md`. Design: `docs/superpowers/specs/2026-12-15-attachments-design.md`. Plan: `docs/superpowers/plans/2026-12-15-image-attachments.md`. Rules and flow are summarised in `AGENTS.md`.

Found by verifying against the live project (not by reading code): the abandoned-upload sweep never removed anything, because storage `exists()` reports a missing object as `data: false` together with a `NoSuchKey` error and the code treated any error as "unsure". Fixed with a unit-tested `isObjectMissing`.
