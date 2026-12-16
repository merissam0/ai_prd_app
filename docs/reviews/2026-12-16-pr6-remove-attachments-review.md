# Code review: PR #6, remove image and PDF attachments

Reviewer: `ai-code-reviewer` (fresh context, read-only; it read the diff and did not run tsc, lint or tests). I ran those myself: tsc, lint and build clean, 15 unit tests pass.

**Critical:** none. The create, review and delete flows, auth checks and RLS on the remaining tables are untouched; no leftover imports or references to attachments in `src` or tests.

## Important (all fixed)
1. The migration cannot delete storage files, and the bucket may not be empty. Comment in the migration and `AGENTS.md` now say to empty the bucket first, then delete it.
2. `docs/reviews/` path checked: it exists.
3. Old attachment plans/specs read as live. Added a "Superseded" banner to the two plans and the design spec; a note on the PDF-as-PRD design.

## Minor
- Fixed: stale comment in `actions.ts` (now lists credits); `PLAN.md` heading date corrected to 2026-12-16 (the migration filename keeps 20261218 because it has already been run); `verify_rls.sql` item 8 now also reports the bucket if it still exists; removed a test that only compared a constant with its own value.
- Deferred: the integration suite was the only live cross-user RLS test, so the repo has none now (a coverage gap, written up in `AGENTS.md`; to be rebuilt for `prds`, `prd_versions` and `messages`).
- No change needed: idempotent migration order (policies, table, function) confirmed correct; `accept="application/pdf"` literal; a bookmarked `?review=files` URL simply shows no notice.
