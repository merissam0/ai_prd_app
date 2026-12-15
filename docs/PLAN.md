# PRD Review: plan (v2, chat-based, approved 2026-12-15)

Working name: **PRD Review** (rename freely).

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
1. Plan (this file) -> approval.
2. Scaffold into the empty folder, `git init`, first commit, `.gitignore` for `.env*` (keep `.env.example`), `.vercel`.
   Keep generated AGENTS.md, add an app section below it. Create GitHub repo.
3. Supabase setup (you act in the dashboard): create project, keys into `.env.local`, disable Confirm email for dev,
   apply migrations via the SQL Editor.
4. Thin vertical slice: sign up -> paste PRD -> AI opening review -> one follow-up -> reload and see history.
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
File upload (paste only), teams or sharing, PRD import from Notion, structured scorecards, RAG.
