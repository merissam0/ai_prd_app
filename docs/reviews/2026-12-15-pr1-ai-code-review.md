# ai-code-reviewer report: PR #1 (vertical slice)

- **Date:** 2026-12-15
- **Target:** `git diff main...feat/vertical-slice` excluding `package-lock.json`, `.claude/`, `docs/`
- **Method:** the project's `ai-code-reviewer` instructions (`.claude/agents/ai-code-reviewer.md`) run verbatim by a fresh-context
  general-purpose subagent, read-only. The named agent could not be invoked because Claude Code loads new agent files only at
  startup. The reviewer ran no tests, `tsc`, or lint.
- **Note on line numbers:** the cited line numbers are positions within the diff, not file line numbers. Use the file and
  function names. (Files are 72 to 146 lines.)

## Report (as returned by the reviewer)

### Critical

1. **Daily reply cap can be reset by the user** (`src/lib/data.ts` `countRepliesToday`, `src/app/prds/actions.ts` `deletePrdAction`).
   The cap counts assistant rows in `messages`. `messages.prd_id` has an `on delete cascade` foreign key to `prds`
   (`supabase/migrations/20261215000000_init.sql`), and `deletePrd` removes the PRD. A user who hits the 40-reply cap can delete the
   PRD, which wipes today's counted replies, then create a new one and keep going. The cap exists to bound OpenRouter spend, so this
   defeats it. It needs a counter that survives deletes, for example a usage table or token-count rows that are not cascaded.

### Warning

1. **Comment contradicts the behaviour** (`src/lib/chat.ts`). The comment says "Never drop the review itself". But
   `listRecentMessages` takes only the last 20 messages (`CONTEXT_MESSAGES = 20`). In a long thread the opening review falls out of
   the window, and the reply is generated without it. When the window starts on an assistant message, the code puts
   `OPENING_INSTRUCTION` in front of that message. That message is then a mid-thread reply, not the opening review, so the replayed
   turn misdescribes it. This changes what the model sees and is not obvious from the diff.
2. **The PRD is placed in the system prompt with no escaping** (`src/lib/prompts.ts`). The prompt says to treat the `<prd>` content
   as data. A PRD containing `</prd>` followed by instructions can close the tag early and put its own text at system level. The
   impact is limited to the user's own session, but the "treated as data" claim in AGENTS.md is only a request to the model, not
   something enforced.
3. **Failed opening review is swallowed silently** (`src/app/prds/actions.ts` `createPrdAction`). A `ChatError` here is not logged
   and not shown to the user, who is just redirected. That includes "daily limit reached" and "AI unavailable". The user lands on
   "No review yet" with a retry button and no explanation. This is a silent behaviour choice, so it is worth confirming it is intended.
4. **Two concurrent sends can race** (`src/lib/chat.ts` `replyInThread`). The cap check, the LLM call and the inserts are separate
   steps with no lock. A double-click on Send, or two tabs, can pass the cap check together, and one send can exceed the cap by a
   few replies. It can also leave two near-identical user messages. The submit button disables itself only on the client.
5. **A successful signup message is shown as an error** (`src/app/auth-actions.ts` `signUp`, `src/components/auth-form.tsx`).
   "Check your email to confirm your account" is returned in `error` and rendered in red with `role="alert"`. This is a success
   state and should not be styled as a failure.

### Suggestion

1. **`versionId` in `createPrd` is dead.** `src/lib/data.ts` returns `{ prdId, versionId }`, and the only caller uses `prdId` only.
2. **The `listMessages` limit logic is over-engineered** (`src/lib/data.ts`): `ascending: limit ? false : true`, then
   `rows.reverse()`, plus a one-line wrapper `listRecentMessages`. `limit ? false : true` is just `!limit`.
3. **The PRD lookup is duplicated.** `getPrd`, then `getLatestVersion`, then a not-found check appears in
   `src/app/prds/[id]/page.tsx` and `src/lib/chat.ts`, so a reply makes extra round-trips, and in `chat.ts` they run one after the
   other. A single `getPrdWithLatestVersion` would remove both.
4. **`requireUser()` is called twice per action** (in each Server Action and again inside each data function). `cache()` dedupes it
   within a request, so there is no extra cost. It is intentional per AGENTS.md, but the actions' own call is redundant in those that
   only delegate to `data.ts` or `chat.ts`.
5. **`createPrd` is not atomic** (`src/lib/data.ts`). It inserts the PRD, then the version, and tries to clean up with a delete. The
   cleanup's own error is ignored, so a failure there leaves an orphan PRD, which the thread page then 404s on. A single RPC or a
   transaction would be simpler.
6. **`deletePrdAction` returns silently on an invalid id.** The user sees nothing happen.
7. **Import style is inconsistent.** `openrouter.ts`, `prompts.ts` and `schemas.ts` use relative imports such as `./limits`. The
   rest of the code uses `@/lib/...`.
8. **`user_settings` and the `custom` persona are not used yet.** The table, the `custom` check constraints and the `custom_rubric`
   column are in the init migration, but no code reads them. Fine for the schema, but surface nothing exercises yet.

Dead code beyond the items above: none found. Silent behaviour changes beyond Warning 1 and 3: none found.

## Triage (author, same day)

Checked against the code before acting. Confirmed directly: Critical 1 (cap counts `assistant` rows that cascade away on PRD
delete), Warning 3 (`ChatError` swallowed in `createPrdAction`), Suggestion 1 (`versionId` unused by the only caller).

| Finding | Verdict | Plan |
|---|---|---|
| Critical 1: cap resets on delete | Real, defeats cost control | Fix before merge: count from a table that is not cascaded (insert-only usage rows) |
| Warning 1: review can fall out of window | Real, comment is wrong | Fix before merge: always pin the opening review, then the last N messages |
| Warning 2: `</prd>` breakout | Real, self-only impact | Fix before merge: strip or neutralise `</prd` in PRD text. Prompt-level only, not a hard guarantee |
| Warning 3: opening-review error hidden | Real | Fix before merge: show the reason on the thread page |
| Warning 4: concurrent send race | Real, small overshoot | Defer: note as known limitation, revisit with streaming |
| Warning 5: success shown as error | Real, only when email confirmation is on | Fix before merge (cheap) |
| Suggestions 1, 2, 3, 6, 7 | Real, low value | Fix opportunistically in the same pass |
| Suggestion 4: double `requireUser()` | Intentional | No change |
| Suggestion 5: non-atomic `createPrd` | Real, rare | Defer |
| Suggestion 8: unused custom persona | Expected | Used in Phase 5 |
