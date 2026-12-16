# ai-code-reviewer report 3: PR #1 after the second round of fixes

- **Date:** 2026-12-15
- **Target:** `git diff main...feat/vertical-slice` at commit `af5d90b` (excluding `package-lock.json`, `.claude/`, `docs/`),
  plus all three migrations.
- **Method:** the named `ai-code-reviewer` subagent, read-only, fresh context. It read the diff, the migrations and the main `src`
  files. It did not run the app or the migrations.
- **Compare with:** reports 1 and 2 in this folder. **Critical: none found** in both report 2 and report 3.

## Report (as returned by the reviewer)

### Critical
None found. Checked specifically: the daily cap is atomic (`reserve_ai_reply` takes a per-user advisory lock and counts and inserts in
one transaction; `security invoker`, execute granted to `authenticated` only); a user cannot reset the cap (`ai_usage` has no update or
delete policy and no foreign key to PRDs); RLS and the composite foreign keys keep each user's data separate; every data function and
Server Action calls `requireUser`.

### Warning
1. **Opening review can run twice (check-then-act race)** (`src/lib/chat.ts` `replyInThread`). It checks `history.length > 0`, then
   reserves a reply and calls the LLM. A double-click or a second tab hitting `requestOpeningReviewAction` passes the "exists" check in
   both requests, giving two reservations, two LLM calls and two opening reviews in the same thread. A DB-side guard (for example a
   partial unique index) would fix it.
2. **`?review=` query value can crash the thread page** (`src/app/prds/[id]/page.tsx`). `REVIEW_NOTICES[review]` on a plain object:
   `?review=__proto__` returns an object and `?review=constructor` returns a function, which React cannot render, so the page returns a
   500. Only affects the visitor's own session, but trivial to trigger.
3. **The LLM reply is lost if saving it fails, and the quota is still used** (`replyInThread`). `addMessages` runs after the paid call
   and the reservation. If the insert fails, both messages are dropped. Partly by design (failures count as attempts), but worth a retry
   on save or a doc note.
4. **`ChatError` codes that the UI does not handle leak into the URL** (`createPrdAction`). `failure = err.code` can be `notfound` or
   `exists`, giving `?review=notfound` with no explanation shown.
5. **The PRD cap and the PRD-plus-version create are not atomic.** `countPrds` then `createPrd` can be exceeded by parallel submits;
   `createPrd` is two inserts with manual cleanup that can orphan a PRD (acknowledged in a code comment).

### Suggestion
1. Duplicated cap constant: `daily_cap := 40` in the SQL function and `DAILY_REPLY_CAP` in `limits.ts` must be kept equal by hand.
2. Duplicated query and cast logic in `data.ts` (`listMessages` / `listContextMessages`; the `prds` column list).
3. `listContextMessages` window-trimming is intricate and has no tests (exactly-20, mid-thread, no-user-in-window cases).
4. `user_settings` and the `custom` persona are unused for now. `ai_usage_insert_own` lets a user insert extra usage rows directly,
   which only lowers their own allowance.
5. `useActionState` wiring in `opening-review-button.tsx` differs from the other forms (works, easy to break).
6. `createClient` calls `io()` on every client creation: a Next-specific workaround; runtime behaviour not verified by the reviewer.
7. `.gitignore` gained `.playwright-mcp/` (unrelated tooling noise, harmless).

## Triage (author, same day)

Checked before acting: Warning 2 reproduced with a plain object lookup (`__proto__` gives an object, `constructor` and `toString` give
functions); Warning 1 is real, and note that my earlier "double-run guard" test clicked the stale tab **after** the first review had
finished, so it covered the sequential case, not two truly simultaneous requests.

| Finding | Verdict | Action |
|---|---|---|
| Warning 2: `?review=__proto__` crash | Real, trivial to trigger | **Fixed** (`Object.hasOwn`) |
| Warning 4: unexplained `?review=` codes | Real, minor | **Fixed**: only `limit` or `unavailable` reach the URL |
| Suggestion 2: repeated column list | Real | **Fixed** for the PRD columns (`PRD_COLUMNS`) |
| Warning 1: two simultaneous opening reviews | Real, narrow: needs two tabs submitting inside the same few seconds of one LLM call. Worst case is one extra paid call and a second review in the thread | **Deferred, documented as a known limitation.** Proper fix is a database guard (a flag column plus a partial unique index, one more migration). The sequential and same-tab cases are already handled |
| Warning 3: reply lost if the save fails | Real, rare | Deferred. Failures already count as attempts and the user sees an error |
| Warning 5: PRD cap and create not atomic | Real, soft limit | Deferred. Storage guard, not a security boundary |
| Suggestion 1: cap duplicated in SQL and TS | Known, documented in both places | No change |
| Suggestion 3: no tests for the context window | Fair | Add with the Playwright and cross-user tests in a later PR |
| Suggestion 4: extra usage inserts | Harmless; the RPC runs as the caller, so the insert policy is required | No change |
| Suggestions 5, 6, 7 | Noted | No change |
