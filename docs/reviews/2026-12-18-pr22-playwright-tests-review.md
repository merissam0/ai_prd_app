# Review: PR #22, Playwright browser tests

Reviewer: `ai-code-reviewer` (fresh context, read-only), 2026-12-18. It read the code statically and ran `tsc` and lint (both pass); it ran no tests, builds or servers (they cost money and create accounts).

**Result: no Critical findings.** Verified by the reviewer: the localhost guard rejects `localhost.evil.com`, `0.0.0.0`, `localhost@evil.com` and `evil.com#@localhost`; `npm test` only globs `tests/unit`, so unit runs never start the browser tests; nothing runs them in the Vercel build; the selectors match the real components; a failed AI call cannot render the token-count line (the row is only saved after a successful call); the post-create redirect has no query string.

## Important (all fixed)
1. **`reuseExistingServer: true`** could send the AI test to a server already on port 3210 that was started with other settings. Fixed: it never reuses a server.
2. **Which environment the build uses was not guarded**: shell variables or a `.env.production.local` from `vercel env pull` take priority over `.env.local`, and the README said the tests "cannot hit the live site". Fixed: the config now reads the environment the way `next build` does (`@next/env`) and refuses to run if `NEXT_PUBLIC_SUPABASE_URL` is the production project. New pure function `checkE2eTarget` with 6 unit tests (written first, seen failing). Checked in the real config: exporting the production address, a CAPTCHA key, or a non-local base URL each stops the run with a clear message. Docs reworded: it is a **denylist** of one address and cannot tell development from some other non-production project.
3. **The CAPTCHA precondition was vacuous** (`toHaveCount(0)` passes before the widget loads). Fixed: replaced by the environment check above (a CAPTCHA key set is refused up front).
4. **The `/prds/<uuid>` test could not show data is protected** (nonexistent id). Fixed: test names no longer claim "shows no data"; the AI test now signs out, opens the real PRD's exact URL in a fresh browser context and checks it redirects to `/login` and shows neither the PRD title nor its reply.

## Minor
5. Weak redirect assertions: the meaningless "Biggest gaps" check was removed; the tests now check the URL, the "Sign in" heading, no "Sign out", and on the home page the "Create your account" link and no "Your PRDs" heading.
6. The reload comment claimed "no new AI call" without checking it: reworded to "read back from the database".
7. Timeout: raised to 150 s (sign-up + the 50 s AI limit + reload); removed the redundant `retries`.
8. The AGENTS.md note was buried in another bullet: now its own bullet.
9. The optional-tasks line in the README also changed things beyond Playwright (deployed, cost estimate, multimodal wording): intended, to keep the optional-task status accurate.

## Not verified by the reviewer
Real runtime behaviour (the author then ran the full suite: 5 passed, AI test 18.6 s), exported shell variables on the author's machine, and whether `next build` and `next dev` conflict in `.next`.
