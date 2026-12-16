# Code review: PR #7, cross-user privacy check

Reviewer: `ai-code-reviewer` (fresh context, read-only; it did not run the tests). I fixed the findings and re-ran the suite against the live project: 16/16 pass; tsc, lint and 15 unit tests clean.

## Critical (all fixed)
1. `rows()` turned any error body into an empty list, so every "sees nothing / touched no rows" check also passed on an unrelated 400/401/500. **This was real:** after switching to a strict `list()` (demands a 200 and a list), the "cannot erase usage" test failed with `400 DELETE requires a WHERE clause`, meaning it had been passing without testing the policy. Fixed with a proper filter.
2. Signed-out checks were loose (any empty list, 404 accepted). Now exactly 401/403 with code `42501` on every table, the same for `reserve_ai_reply`, plus a garbage-token check (401).
3. 403-or-409 was accepted without the error code. Now `refused()` asserts the exact status and code: RLS 403/`42501`, composite foreign key 409/`23503`, and data verified unchanged afterwards.
4. Cap test: now asserts exactly 39 grants and exactly 5 explicit `false`, each call must return 200, usage rows equal the cap, and a run that crosses midnight UTC fails with a clear message. The cap comes from `DAILY_REPLY_CAP`, not a literal.

## Important (fixed)
5. Added owner positive controls: A can update own PRD and settings and delete own PRD; cleanup deletes in `after()` are asserted.
6. Added cases: B editing `user_id` on own/foreign PRD, user_settings upsert (merge-duplicates) into A's row, settings delete, embedded relations (`prds?select=...,prd_versions(...),messages(...)`), garbage JWT, every table's listing holds only B's rows.
7-9. Header documents the environment (email confirmation off, mailinator, sign-up rate limit), leftover users and `ai_usage` rows, and the order dependency (run alone). A's settings row is now deleted at the end.

## Minor
Fixed: header claims, B's listing checked on every table, `messages` re-read after the edit attempt, `AGENTS.md` note completed.
Not covered (stated): the 50-PRD limit is enforced in the app, not the database, so this suite cannot test it. `--env-file=.env.local` fails when the file is missing (fine locally; documented). Node prints a harmless module-type warning for `limits.ts`.
