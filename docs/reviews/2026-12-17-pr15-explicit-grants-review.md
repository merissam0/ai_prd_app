# PR #15 review: explicit table privileges for the signed-in role (2026-12-17)

Reviewer: `ai-code-reviewer` (fresh context, read-only; it could not run SQL). Result: **no Critical findings.** The grants match every query the app makes (`prds` select/insert/delete and count, `prd_versions` and `messages` select/insert, `reserve_ai_reply` on `ai_usage`, `.insert().select()` needing SELECT); there is no `.update`, `.upsert` or `user_settings` use in `src/`. A fresh project works with five migrations, and the attachment migrations really are the four `20261216…`–`20261218…` files. No sequence/identity columns, so no sequence grants; the trigger function needs no EXECUTE for the inserting role; `reserve_ai_reply` keeps its own EXECUTE. Revoke-then-grant is idempotent and safe inside one SQL Editor run. `anon` is untouched and still has nothing.

## Important (fixed in this PR)
1. **The cross-user integration test would have broken after the migration reaches dev.** Four assertions (`PATCH` on `prd_versions` and `messages`, `DELETE` and `PATCH` on `ai_usage`) expected HTTP 200 with an empty list. With the new grants those writes have no privilege at all and return 403 / `42501`. Verified by reading the test. Fixed with a `noEffect()` helper that accepts either outcome (200 with no rows on a project with the old broad grants, 403 `42501` with the new ones) and keeps the "row survived" assertions, so a wrongly allowed write cannot pass. Result: `npm run test:integration` 18/18 against the dev project as it is now (old grants). **The 403 branch is not verified yet**: it needs the migration applied to dev, then a re-run.
2. **Docs overclaimed**: "query 9 checks it". It only lists privileges. Reworded.
3. **The SMTP/CAPTCHA explanation was written as fact.** Reworded as an inference from the Auth log (not confirmed), noting that sign-up with CAPTCHA on worked once SMTP was fixed.

## Minor (done)
- Query 9 now also lists `anon` (any row is a failure) and says that a table missing from the `authenticated` rows means no privilege (a failure).

## Not verified by anyone
The exact default privileges of a new Supabase project (inferred from the 42501 hint and query 9 on production), and the integration test's 403 branch until the migration is run on dev.
