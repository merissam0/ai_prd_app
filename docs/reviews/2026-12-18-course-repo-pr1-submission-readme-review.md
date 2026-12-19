# Review: course repository PR #1, Submission section in the README

Reviewer: `ai-code-reviewer` (fresh context, read-only), 2026-12-18. Docs only. It checked each claim against the repository; it could not check the live site, the PR comments on GitHub, or whether the course reviewer can open the private development repository.

**Result: no Critical findings.** Verified true: the three `docs/reviews/` files exist; `.claude/agents/ai-code-reviewer.md` exists; replies show model and token counts (when recorded); the integration test exists; streaming, Playwright and RAG are not in the code.

## Important (fixed)
1. "a direct PRD URL shows nothing" was vague. Now: any `/prds/...` URL redirects to `/login` (confirmed from `src/proxy.ts`, `src/lib/supabase/proxy.ts`, `src/lib/route-access.ts`; `src/lib/data.ts` re-checks the user).
2. The optional-task list and the "Not built" list differed, and "usage indicator" could read as "no usage tracking". Now says "a remaining-replies indicator in the UI (the daily cap itself is enforced in the database)".

## Minor
3. "PRs #1 to #10 ... 17 merged" and "this repository holds the same code and history" read as inconsistent: fixed ("17 merged in total"; "the pull requests themselves exist only in that repository; this repository has the same commits").
4. "posted as a comment on its PR" cannot be checked from the repository (it was done for #14, #15, #17).
5. Links to PRs #14/#15/#17 point to a private repository; the README says access is needed but not whether it was granted. **Open: the student must make sure the course reviewer can open it.**
6. The screenshot row says "not added yet". **Open: the assignment requires a screenshot; add it before submitting.**
7. "Attachments removed" is not an optional task: reworded as a note.
8. "Every reply shows the model" is slightly strong: model and token counts are nullable and hidden when null; now says "when they were recorded".
