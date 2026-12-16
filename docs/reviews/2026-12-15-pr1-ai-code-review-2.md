# ai-code-reviewer report 2: PR #1 after fixes

- **Date:** 2026-12-15
- **Target:** `git diff main...feat/vertical-slice` at commit `2031dd5` (excluding `package-lock.json`, `.claude/`, `docs/`),
  plus both migrations.
- **Method:** the named `ai-code-reviewer` subagent (`.claude/agents/ai-code-reviewer.md`), read-only, fresh context. It read the
  diff and files and did not run, build, or test anything. It cites files and functions, not line numbers.
- **Compare with:** report 1, `docs/reviews/2026-12-15-pr1-ai-code-review.md`. The Critical finding from report 1 (cap reset by
  deleting a PRD) is gone: this report lists **Critical: none found**.

## Report (as returned by the reviewer)

### Critical
None found. Specifically: every data function and Server Action calls `requireUser()`; RLS policies and the composite foreign keys
look correct; `ai_usage` has no update or delete policy, so a user cannot erase their own usage; the service_role key is never used;
the `server-only` imports are in place; `--font-sans` is defined in globals.css.

### Warning

1. **The opening review can be re-run on a thread that already has messages** (`src/app/prds/actions.ts`
   `requestOpeningReviewAction` -> `src/lib/chat.ts` `replyInThread`). The action never checks that the thread is empty. The button is
   only hidden in the UI, and Server Actions are public POST endpoints. A double-click, a second tab, or a direct call appends a second
   assistant "opening review", stored without its instruction. The history then has two assistant messages in a row, which breaks the
   user/assistant alternation the code assumes, and some providers reject that. Fix: reject the call when messages already exist.
2. **The daily cap is check-then-act, so concurrent requests can exceed it** (`replyInThread`). `countRepliesToday()` runs first, and the
   usage row is only written after the LLM call returns, which can take up to 90 seconds. N parallel requests at 39/40 all pass the check
   and all make paid calls. Reserving the usage row before the call, or an atomic check, would close it.
3. **The doc comment on `replyInThread` promises more than the code guarantees.** It says a failure "never leaves an unanswered
   message", but `recordUsage` and the two message inserts are separate. If the assistant insert fails after the user insert succeeds, the
   thread keeps an unanswered user message and the next call sends consecutive user turns. Use one insert of both rows or soften the comment.
4. **No limit on PRD creation, and the cap check comes too late** (`createPrdAction`, `createPrd`). `createPrd` runs before any cap check,
   so a user at the daily cap can still create unlimited PRDs of up to 40,000 characters each. A storage-abuse path, not an LLM-spend path.

### Suggestion

1. **Dead index in the init migration.** `messages_user_id_created_at_idx` says it supports the daily cap, but the cap now counts
   `ai_usage`. `messages_user_id_idx` is also redundant (a prefix of the composite). Removal needs a new migration, or leave it.
2. **`UserNav` does its own `getUser()` instead of going through `requireUser()`** (`src/components/user-nav.tsx`). A deliberate
   non-redirecting variant, but a small shared `getCurrentUser()` helper would remove the duplicated pattern.
3. **The version machinery is plumbing for something that does not exist yet** (`getPrdWithLatestVersion`, `version_id` on every
   message). Every PRD has exactly one version today. Groundwork for a later slice per the plan.
4. **`listContextMessages` always runs two queries.** The second (first message) is wasted whenever the thread is 20 messages or
   shorter. Skip it when `recent.length < CONTEXT_MESSAGES`. It also near-duplicates `listMessages`, and `persona` and `created_at` are
   selected but never read.
5. **Zod response parsing can discard a paid reply** (`src/lib/openrouter.ts`). `usage` is `.optional()` but not `.nullable()`, and token
   counts must be integers. If OpenRouter returns `usage: null` or a fractional or null count, `parse` throws, the user sees "unavailable",
   and nothing is recorded in `ai_usage` even though the call was billed. Consider `.nullish()` and tolerant token parsing.
6. **`/prds/[id]` can show a stale `?review=` notice.** It stays in the URL and reappears on reload or when shared. The `notfound`
   entry is effectively unreachable.
7. **A long AI call may exceed the host's function timeout.** There is a 90-second abort and "up to a minute" copy, but no `maxDuration`
   export. Confirm the target platform's limit.
8. **Sign-in applies the sign-up password rule** (`signIn` via `credentialsSchema`). An existing account whose password is under 8 or over
   72 characters can never sign in. Validate only presence on sign-in.
9. **Prompt-injection mitigation is narrow** (`neutraliseTags`). ASCII `<prd` and `</prd` only. The comments already say it is a mitigation.

## Triage (author, same day)

Checked in the code before triage: Warning 1 (no empty-thread check in `requestOpeningReviewAction`), Warning 2 (cap check precedes the
LLM call, usage is recorded after it), Warning 3 (comment says a failure "never leaves an unanswered message"), Suggestion 8 (sign-in uses
the sign-up schema with its 8-character minimum).

| Finding | Verdict | Plan |
|---|---|---|
| Warning 1: re-run on non-empty thread | Real, easy to hit with a double-click | Fix: reject when messages exist |
| Warning 2: cap race | Real. Same as report 1 Warning 4, now with the 90-second window spelled out | Fix: write the usage row before the LLM call, accepting that a failed call still counts as an attempt |
| Warning 3: overstated comment | Real | Fix: soften the comment |
| Warning 4: PRD creation unbounded | Real, storage only | Fix: cap PRDs per user (needs a count query) |
| Suggestion 5: paid reply lost on odd `usage` | Real, cheap to prevent | Fix: tolerant parsing |
| Suggestion 8: sign-in blocked for odd passwords | Real bug | Fix: presence check only on sign-in |
| Suggestion 6: stale `?review=` | Real, minor | Fix: drop unreachable entry, and clear the param after the user retries |
| Suggestion 7: no `maxDuration` | Real before deploy | Handle in the Vercel step |
| Suggestion 4: second query on short threads | Real, small | Fix: skip when under the window |
| Suggestions 1, 2, 3, 9 | Noted | No change now (3 and 9 are expected; 1 would need another migration; 2 optional) |
