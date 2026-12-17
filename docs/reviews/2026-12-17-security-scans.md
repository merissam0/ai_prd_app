# Security scans: Supabase, Next.js, Vercel (whole app, `main` after PR #12)

Three read-only scanner agents. They read code and used read-only Vercel CLI commands; they could not see the live database or dashboard settings (listed at the end). **No Critical and no High finding in the code.**

## Fixed in this branch
| Finding | Scanner | Fix |
| --- | --- | --- |
| 50-PRD cap and 4,000-character message limit existed only in app code; a user calling `/rest/v1` directly with their own token could bypass them (unbounded growth) | Supabase H1 | Migration `20261219000000_db_limits.sql`: BEFORE INSERT trigger (per-user advisory lock) and a CHECK constraint; two live tests added to the cross-user suite (need the migration applied) |
| Model call timeout (90 s) longer than `maxDuration` (60 s): a killed function bills a reply and uses a daily reservation but saves nothing | Next.js L8 | `AI_TIMEOUT_MS = 50 s`, unit test that it stays under `MAX_FUNCTION_SECONDS`. (The scanner said `/prds/new` had no `maxDuration`; it does, since PR #12.) |
| Login CSRF through `/auth/confirm`: an attacker's own valid link, sent to a victim, signs the victim in as the attacker on Continue | Next.js M3 | The page now says "You are signed in as X. Continuing replaces this session..." when a session exists (checked live). Partial: the attack still needs the victim to click, and the page cannot show whose link it is |
| `token_hash` only checked for non-empty | Next.js L3 | `isPlausibleTokenHash` (1-256 URL-safe characters), unit tested, checked live |

## Go-live items (not code; the ordered checklist is in `AGENTS.md`)
Open sign-up costs money (Supabase H2, Next.js M1, Vercel High): confirm email + custom SMTP + CAPTCHA + a spend limit on the OpenRouter key. Production has no env variables, and the production domain is public (Vercel standard protection covers deployment URLs only). Separate Production keys/project from Preview. No CSP yet (Next.js M2, Vercel M1): needs a hash/nonce for the inline theme script; start in Report-Only. HSTS is added by Vercel on `*.vercel.app`; set it yourself on a custom domain. Remove `VERCEL_OIDC_TOKEN` from `.env.local`.

## Accepted, documented
- `requireUser()` and `/auth/reset-session` treat any `getUser()` error (even a Supabase outage) as a dead session (Next.js L1).
- `reset-session` clears cookies on a GET, only when the session is already dead (L2).
- Sign-in may reveal an account through `email_not_confirmed` (L4): re-check when confirmation is switched on.
- Public email-sending actions have only Supabase's cooldown (L5): add Vercel Firewall rate limits plus CAPTCHA.
- `/reset-password` does not ask for the current password (L6): enable Supabase "secure password change".
- Supabase M1 (`messages.version_id` may point at another PRD of the same user), M2 (users can forge or delete their own messages and add their own usage rows; the daily cap still holds), M3 (table grants rely on Supabase defaults), M4 (unused `user_settings` table), M5 (leftover `prd-attachments` bucket: check `verify_rls.sql` query 8 returns zero rows).
- Model name and token counts are shown to users (deliberate).

## Clean
No committed secrets (history searched for `service_role`, `sb_secret_`, `sk-or-`, JWT-shaped strings; only prose mentions). Only the Supabase URL and publishable key are public. No row or `user_id` reaches the browser. Every Server Action re-checks the user and validates with zod. No open redirect. Markdown, PDF import and the inline theme script have no injection path. `reserve_ai_reply` is invoker-security with a fixed search path and restricted grants. All five tables have RLS with owner-scoped policies.

## Could not verify (needs the live database or dashboard)
Whether all migrations were applied; actual table and function grants; whether the `prd-attachments` bucket still exists; Supabase Confirm email, SMTP, Site URL, rate limits; the Vercel Sensitive flag (the CLI shows the key as a hidden Secret) and plan limits; OpenRouter spend limit and key separation.
