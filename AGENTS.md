<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

# PRD Helper (ai_prd_app)

A signed-in product manager pastes a mostly complete PRD and **chats with an AI reviewer** to find gaps before it goes to review. The reviewer opens with a first-pass critique (biggest gaps first, then open questions) and answers follow-ups. The AI feature exists to help one kind of user (a PM about to share a near-final PRD) do one job (stress-test it).

The full plan and data model are in `docs/PLAN.md`.

## Stack

Next.js 16 (App Router, Cache Components on), TypeScript, Tailwind, Supabase (Auth + Postgres with Row Level Security), OpenRouter for LLM calls, zod for validation.

## How the AI feature works

- The LLM is called **only on the server**, in `src/lib/openrouter.ts` (it imports `server-only`, so it cannot be bundled into the browser). The key is `OPENROUTER_API_KEY` in `.env.local`; the model slug is `OPENROUTER_MODEL`.
- `src/lib/chat.ts` builds each request: system prompt (reviewer lens + the latest PRD version inside `<prd>` tags) + the opening review (always pinned) + the last 20 saved messages + the new message. It reserves one of the user's daily replies *before* calling OpenRouter, and refuses to run the opening review twice.
- The PRD is untrusted text. `src/lib/prompts.ts` neutralises `<prd` / `</prd` inside it and the prompt tells the model to treat it as data. That is a mitigation, not a guarantee: the model is only asked to comply.
- Each reply is saved with its model and token counts. The daily cap (40, UTC day) lives in the database function `public.reserve_ai_reply`, which counts and inserts into `ai_usage` atomically under a per-user lock, so parallel requests cannot exceed it. `ai_usage` is insert-only with no link to PRDs, so deleting a PRD cannot reset usage. The cap is hardcoded in SQL (a parameter could be abused by calling the function directly): keep `DAILY_REPLY_CAP` in `src/lib/limits.ts` equal to it. A failed AI call still uses up a reservation. Each user can also keep at most 50 PRDs (a database trigger, `20261219000000_db_limits.sql`, counts under a per-user lock; the app checks first for a friendly message), and a user message is at most 4,000 characters (a CHECK constraint). Keep `MAX_PRDS_PER_USER` and `MAX_MESSAGE_CHARS` in `src/lib/limits.ts` equal to the SQL. The model call times out at `AI_TIMEOUT_MS` (50 s), before the 60 s `maxDuration` on the pages that run it.

## Reviewer replies and wording

- The reviewer writes Markdown; assistant replies are rendered with `react-markdown` + `remark-gfm` (`src/components/markdown-message.tsx`). The user's own messages stay plain text. Safety settings are in `src/lib/markdown-config.ts` (unit tested by rendering real Markdown): raw HTML is skipped, **images are removed** (an image URL in a reply could make the browser send model-chosen text to a stranger) and **links are shown as plain text** (a clickable link written by a prompt-injected PRD is a phishing path; replies never need one). The site CSP (see "Content-Security-Policy" below) is a second layer.
- The opening review has a fixed shape (set in `OPENING_INSTRUCTION` in `src/lib/prompts.ts`): "Biggest gaps" as numbered headings with a severity tag, a quoted PRD passage, "Why it matters", "Suggested fix"; then "Questions to answer before sharing"; "What is solid"; and a closing line inviting the PM to continue. A blank line between the two bold labels matters: without it Markdown merges them into one paragraph. The model follows the shape but it is a request, not a guarantee: the renderer works with any Markdown.
- Model name: `src/lib/model-name.ts` (`formatModelName`, unit tested) turns the stored OpenRouter slug into a readable name for the UI ("Claude Sonnet 5.5 (Anthropic)"); the raw slug stays in the database and in the hover tooltip. An unknown provider is shown as written, and anything that is not a slug is returned unchanged.
- Tone: the app invites a conversation, not an argument. Avoid "push back" / "argue" in UI copy and prompts. Three starter prompts appear under the message box after the opening review; they only fill the box.

## Data and security rules

- Tables: `prds`, `prd_versions`, `messages`, `user_settings`, `ai_usage`. Function: `reserve_ai_reply` (security invoker, executable by `authenticated` only). Apply migrations in order. Schema: `supabase/migrations/`. Verification queries: `supabase/verify_rls.sql`.
- Every table has RLS enabled with owner-scoped policies `to authenticated` using `(select auth.uid()) = user_id`, and an index on `user_id`. Child tables use composite foreign keys `(parent_id, user_id)` so a row can only point at a parent the same user owns.
- All database access goes through `src/lib/data.ts` (`server-only`). Each function calls `requireUser()` (`src/lib/auth.ts`, uses `getUser()`) first and queries as the signed-in user. **The service_role key is never used.** Only `NEXT_PUBLIC_SUPABASE_URL` and the publishable key are exposed to the browser.
- `src/proxy.ts` redirects signed-out visitors to `/login`. That is a convenience, not the security boundary: data functions and Server Actions re-check the user, and RLS is the final lock.
- Server Actions are public POST endpoints. Every action calls `requireUser()` and validates input with zod (`src/lib/schemas.ts`).
- Auth errors are logged server-side by error code; users see generic messages.
- Never put secrets in `NEXT_PUBLIC_*` variables or commit `.env.local` (`.env.example` lists the variable names).

## Password reset and password field

- Flow: `/forgot-password` (action `requestPasswordReset`) calls `resetPasswordForEmail`; the email link is `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery` (set in Supabase > Authentication > Email Templates > Reset Password); `/auth/confirm` is a page with a **Continue button**, and only the button (Server Action `confirmEmailLink`) spends the one-time token with `verifyOtp`, because email security scanners open links before people do and a plain GET would use the token up; only `recovery` and `email` types are accepted with fixed destinations (no open redirect), and the token creates a recovery session; `/reset-password` (action `updatePassword`) checks `getUser()`, sets the password, signs out other sessions, and redirects home.
- The forgot-password answer never says whether an email has an account, and email failures are logged by code only.
- Because the link is built from the **Site URL** (Supabase > Authentication > URL Configuration), that must be the real address of the app: `http://localhost:3200` for development, the Vercel URL once deployed. Supabase's built-in email sender is very limited (its docs, https://supabase.com/docs/guides/auth/passwords, said 2 emails an hour when this was written; limits change, check the docs); use a custom SMTP provider for real users.
- Dead sessions: the proxy only checks the cookie's signature, so after a user is deleted or sessions are revoked (a password reset signs out other devices) the cookie still passes there while `getUser()` fails. `requireUser()` therefore redirects to `/auth/reset-session`, which (only if the session really is dead) signs out locally, deletes the `sb-*` cookies and goes to `/login`; a healthy session is sent home, so the URL cannot be used to sign someone out. Without this the browser looped between `/login` and `/` showing "Loading…" with no Sign out button. Checked live by revoking a session with a global sign-out.
- Which pages are open to whom lives in `src/lib/route-access.ts` (unit tested). `/auth/confirm` is never redirected; `/reset-password` needs a session.
- Sign-up confirmation (code ready, **dashboard toggle "Confirm email" stays OFF until deploy**): with it on, sign-up returns no session and shows "We sent a confirmation link"; the Confirm signup template link is `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email`; the confirm page accepts only `recovery` and `email` (`src/lib/auth-links.ts`, unit tested), with fixed destinations; an unconfirmed user signing in is told so (Supabase code `email_not_confirmed`; we believe it is reported only after the right password, which is unverified: check when switching it on) and can resend (`resendConfirmation`). Turn it on together with custom SMTP and the Vercel Site URL. While it is on, the integration test cannot sign up its two users (it expects a session): use a separate test project or switch it off for the run.
- Known trade-offs: `/reset-password` works for any signed-in session and does not ask for the current password (Supabase's "secure password change" setting can require a recent sign-in); the recovery link signs the user in before they choose a password; `signOut({ scope: "others" })` after a reset is assumed to work from a recovery session and a failure is only logged; the email-sending endpoints are public (Supabase's cooldown and the email cap are the only throttles).
- `src/components/password-field.tsx` is the password input with the show/hide eye (hidden by default), used on sign-in, sign-up and reset.

## Uploading a PDF as the PRD

- On New PRD the user can paste text or choose a PDF. The PDF's text is extracted **in the browser** (`unpdf`, loaded only when a PDF is chosen; `src/lib/prd-import-client.ts`) and put in the PRD box for the user to check and edit. The server only ever receives ordinary PRD text, validated by the same zod schema, so there is no new trust boundary. The PDF itself is not uploaded or stored by this flow, and the reviewer reads text only (no images, designs, layout or tables); the UI says so.
- Pure rules live in `src/lib/prd-import.ts` (unit tested): pages joined, control characters removed, at least 50 characters, never truncated (over 40,000 characters is refused with by-how-much). A scanned PDF (no text), a fake `.pdf` (checked by `%PDF-` bytes) and encrypted/damaged files each get a clear message asking the user to paste instead.

## Look and theme

- "Modern SaaS" look (cool whites, indigo-violet accent, rounded cards), chosen by the user from three mockups. Colours are semantic tokens in `src/app/globals.css` (`bg-surface`, `text-muted`, `border-line`, `bg-accent-soft`, `text-danger-text`...); shared class strings (buttons, input, card, pill, chip) are in `src/lib/ui.ts`. Do not add raw `zinc`/`red` colours or per-component `dark:` colour pairs: change the tokens.
- Light/dark: `<html data-theme>` is set before first paint by `THEME_SCRIPT` (`src/lib/theme.ts`, a fixed string, unit tested: saved choice, else OS setting, else light if storage is blocked); the header toggle (`theme-toggle.tsx`) flips it and saves it in `localStorage`. Tailwind's `dark:` variant follows `data-theme` (`@custom-variant` in `globals.css`). `tests/unit/theme-contrast.test.ts` reads the real CSS and fails if any text/background pair is under 4.5:1 contrast in either theme (it caught a dark-mode button at 4.47:1). Keep every token a 6-digit hex.
- App name and icon: the product is called **PRD Helper** (repo, npm package and Vercel project keep the name `ai_prd_app` / `ai-prd-app`). Icons are static files in `src/app/` (`favicon.ico`, `icon.svg`, `apple-icon.png`: the indigo-violet gradient square with a white check, same colours as `--accent` / `--accent-end`). Keep them static with an extension: a code-generated `icon.tsx` lives at `/icon`, which `src/proxy.ts` would redirect to `/login` for signed-out visitors, so the sign-in page would lose its icon (`tests/unit/app-icons.test.ts` guards this). `favicon.ico` and `apple-icon.png` are generated from `icon.svg` by `node scripts/make-icons.mjs` (rerun it if the design changes; it needs `sharp`, which is not in `package.json` but is normally installed as an optional dependency of Next).
- Signed-out landing page: `/` shows `src/components/landing.tsx` to visitors and the PRD list to signed-in users (`routeAccess` allows `/` for everyone; the list itself still calls `requireUser()`).
- Gap headings "N. Title (Severity: High|Medium|Low)" in a review become a coloured pill (`splitSeverity` in `src/lib/severity.ts`, unit tested; anything else renders as a plain heading).
- `THEME_SCRIPT` is an inline script in `<head>`; the CSP allows inline scripts (see "Content-Security-Policy"), so it needs no nonce.
- `/` for a visitor whose cookie signature still verifies but whose user is gone (revoked session) redirects to `/auth/reset-session`, like `requireUser()`; without that the landing page's Sign in link bounced back to `/` in a loop (found by both reviews, re-checked live by revoking a session).
- After editing `globals.css`, the dev server may keep serving the old compiled CSS (a plain `touch` did not refresh it; a real content change did).

## Text only: no attachments

- The reviewer reads PRD text only. Image and PDF attachments were built (PRs #3 and #4) and then **removed** because the product decision is text only; the history is in git and `docs/reviews/`. Migration `20261218000000_remove_attachments.sql` drops the `attachments` table, its trigger function and the storage policies; the `prd-attachments` bucket is emptied and deleted by hand in the dashboard (Supabase blocks bucket deletes in SQL).
- Browser tests: `npm run test:e2e` (Playwright, `tests/e2e/`, config `playwright.config.ts`): signed-out redirects (free) and one real AI review (one model call per run, leaves an `att-e2e-*@mailinator.com` user in the dev project; `E2E_SKIP_AI=1` skips it). It builds and serves the app on port 3210 and **refuses to run** unless the base URL is localhost, the Supabase URL the build will use (read with `@next/env`, shell variables included) is not the production project, and `NEXT_PUBLIC_TURNSTILE_SITE_KEY` is unset (`tests/e2e/target-guard.ts`, unit tested; the production address is a denylist entry: update it if production moves). It never reuses a server already on port 3210. Needs `npx playwright install chromium` once.
- Tests: `npm test` (unit) and `npm run test:integration` (cross-user privacy check, `tests/integration/cross-user-isolation.test.mjs`). The integration run needs `.env.local`, the live project with all migrations applied and "Confirm email" off; run it alone (tests share state and depend on order). It signs up two `att-*@mailinator.com` users each run and cannot remove them or their insert-only `ai_usage` rows: delete the users in Supabase now and then. The cap it checks comes from `DAILY_REPLY_CAP`, which must equal the SQL constant.

## Deploy checklist: turn on sign-up email confirmation

The code is ready (see "Password reset and password field"); the dashboard toggle is OFF until deploy. In this order, so nobody can sign up before it all works:
1. **Site URL:** Supabase > Authentication > URL Configuration: set Site URL to the Vercel address. Emailed links are built from it.
2. **Custom SMTP:** Authentication > Emails (SMTP Settings): add a provider (for example Resend) and verify the sender. The built-in sender is far too limited (its docs, https://supabase.com/docs/guides/auth/passwords, said 2 emails an hour when this was written; limits change).
3. **Template:** Authentication > Email Templates > Confirm signup: link `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email`, then Save. (Reset Password uses `type=recovery`.)
4. **Toggle:** Authentication > Providers > Email: switch on **Confirm email**, save.
5. **Test with your own inbox:** sign up shows "We sent a confirmation link"; the link shows a Continue button, then lands signed in; signing in unconfirmed shows "Please confirm your email first" with Resend (check that a wrong password still shows only "Invalid email or password"); signing up with an existing address gives the same notice as a new one; accounts created while the toggle was off should still sign in (assumed, unverified).
6. **Tests:** `npm run test:integration` signs up its own users and expects a session, so run it with the toggle off or against a separate test project.
Also at deploy: Vercel environment variables and the security scans. Done in `next.config.ts` and the two AI pages: basic security headers (nosniff, frame deny, referrer policy, permissions policy) and `maxDuration = 60` on `/prds/new` and `/prds/[id]` (the reviewer call runs in their Server Actions). The Content-Security-Policy is in place as Report-Only (see "Content-Security-Policy" below).

## Security scans (2026-12-17) and the go-live checklist

Three scans (Supabase, Next.js, Vercel) ran on `main` after PR #12; findings and what was done are in `docs/reviews/2026-12-17-security-scans.md`. No Critical or High finding in the code. Still to do before the first real production deploy, in this order:
1. Decide public vs private for the production domain. Vercel's standard protection covers deployment URLs, **not** the production domain: once Production has env variables the app is public.
2. A separate OpenRouter key for Production with a spend limit (the daily cap is per user, not global); `OPENROUTER_API_KEY` Sensitive, Production only.
3. Ideally a separate Supabase project for Production (apply all migrations in order, run `supabase/verify_rls.sql`); otherwise previews and tests share real data.
4. Supabase: Site URL = the production domain; custom SMTP; Confirm signup and Reset Password templates; **Confirm email ON**; CAPTCHA on sign-up (Supabase supports Turnstile/hCaptcha) so throwaway accounts cannot multiply the spend (order and caveats: see "Sign-up CAPTCHA" below). Then re-check the unconfirmed-sign-in message (see "Password reset and password field").
5. Add the Production environment variables in Vercel, redeploy `main`, and test: 200 on the home page, signed-out `/prds/new` redirects to `/login`, sign-up, sign-in, reset, a first review within 60 s.
6. Content-Security-Policy: done as Report-Only, see "Content-Security-Policy" below (enforcing it is a one-line change after a soak).
7. Remove `VERCEL_OIDC_TOKEN` from `.env.local` (the Vercel CLI added it); never copy it into env variables. Run `npm run test:integration` against a test project, not production, then delete the `att-*` users.
Known and accepted: `requireUser()` treats any `getUser()` error (including a Supabase outage) as a dead session and clears the cookies, so a blip can sign people out; `messages.version_id` can point at another PRD of the same user (own-data inconsistency only); table grants rely on Supabase defaults (RLS is the gate); `user_settings` is unused and exposed through the API for its owner only.

## Sign-up CAPTCHA (Cloudflare Turnstile)

- Purpose: each account gets 40 AI replies a day, so scripted throwaway accounts multiply the OpenRouter spend; email confirmation alone does not stop that. The widget (`src/components/captcha-field.tsx`, package `@marsidev/react-turnstile`, pinned) sits in the sign-in, sign-up, forgot-password and resend-confirmation forms. Cloudflare writes a one-time token into the form (`cf-turnstile-response`); the Server Actions in `src/app/auth-actions.ts` pass it to Supabase as `options.captchaToken` (helpers and tests: `src/lib/captcha.ts`, `tests/unit/captcha.test.ts`). `/reset-password` needs a session, so it has no widget.
- **On/off is `NEXT_PUBLIC_TURNSTILE_SITE_KEY`** (public site key). Unset = no widget, no token, nothing changes: local development and the dev Supabase project run that way, which keeps `npm run test:integration` working (it signs up users without a token). With the key set, an empty token is answered with "Please wait for the security check to finish" before Supabase is called.
- The **secret key lives only in the Supabase dashboard** (Authentication > Attack Protection > CAPTCHA > Turnstile). Supabase, not this app, verifies the token with Cloudflare. Never put the secret in an env var here.
- **Order matters at go-live:** (1) merge this code; (2) add `NEXT_PUBLIC_TURNSTILE_SITE_KEY` in Vercel (Production only, plain config) and redeploy; (3) only then switch CAPTCHA on in the production Supabase project. Switching it on first makes Supabase refuse every sign-in and sign-up, because the old forms send no token.
- **A refused token is shown as such.** Supabase answers `captcha_failed`; the actions show "The security check could not be verified. Please reload the page and try again." instead of "Invalid email or password." (sign-in) or the "we've sent a link" notice (forgot-password, resend). That message does not depend on the account, so it leaks nothing. After go-live step 3, a wrong site key, hostname or secret shows up as this message; check the server log for `captcha_failed`.
- **Enabling CAPTCHA in a Supabase project breaks every client of that project that sends no token**, including local `.env.local` sign-in and `npm run test:integration`. This is a hard reason to keep production and development in separate Supabase projects (CAPTCHA on in production only).
- Cloudflare site settings: hostname `ai-prd-app.vercel.app` (add `localhost` only for a local try). Cloudflare's published test keys (site `1x00000000000000000000AA` always passes) were used for the browser check; they show a red "for testing only" banner.
- The CSP already allows `https://challenges.cloudflare.com` in `script-src`, `frame-src` and `connect-src` (`src/lib/csp.ts`).
- Checked live (always-pass test key locally; real Turnstile on production): the widget renders inside the card; a real token is accepted by sign-in, forgot-password and (once email sending is not hanging, see the lessons below) sign-up; a forged or missing token is refused by Supabase (`captcha_failed`) and the form shows the retry message, not "wrong password"; a wrong password still shows only "Invalid email or password."; with no site key no widget appears. The Cloudflare challenge frame logs console errors in automated browsers; they are Cloudflare's, not the app's.
- Known limits: with the widget visible, the sign-in page can show two widgets when "Resend confirmation email" appears (one per form); each token is single use and the widget resets after every submit.

## Lessons from the first production go-live (2026-12-17)

Things that cost a debugging round each; check them first next time.
- **`NEXT_PUBLIC_SUPABASE_URL` is the bare project address** `https://<ref>.supabase.co`: no path, no trailing slash, not the dashboard link. A value ending in `/rest/v1` made every auth call a 404, which the app showed as "Invalid email or password". Server logs show the real code (`vercel logs -e production`); the Supabase gateway log shows the path.
- **A new Supabase project does not grant table privileges to the signed-in role.** Policies are not enough: without `GRANT` every query fails with Postgres 42501 and `/` shows "This page couldn't load". Migration `20261220000000_explicit_grants.sql` grants exactly what the policies allow (no TRUNCATE etc.); `supabase/verify_rls.sql` query 9 lists the privileges (compare with the expected list in that file's header; it does not assert). Run the migration on every project, new or old.
- **A fresh project runs five migrations** (init, ai_usage, reserve_ai_reply, db_limits, explicit_grants); the four attachment migrations are history that only an existing project needs.
- **Custom SMTP: the host is the provider's mail server**, never the app's own address (it was set to the Vercel domain: sign-up hung for 10 s and failed). The Auth log showed `request_timeout` / `context deadline exceeded` for each sign-up, each followed about a second later by a `captcha_failed` / `timeout-or-duplicate`. Most likely the failed request was retried (by Supabase's side, not confirmed) and the retry reused the single-use CAPTCHA token, which made it look like a CAPTCHA bug; this is inferred from the log, and after SMTP was fixed sign-up with CAPTCHA on worked with no further error. Supabase's built-in sender only delivers to organization team members (2 messages an hour), so real users need custom SMTP with a domain you own and have verified with the provider.
- **No domain yet (current state): custom SMTP off, "Confirm email" off, CAPTCHA on.** Consequences: email addresses are not verified, and password-reset emails only reach team members. Anti-abuse is CAPTCHA plus the OpenRouter key's credit limit ($50). Revisit when a domain exists (then use the "Deploy checklist" above).
- **Debugging tools that worked:** `npx vercel logs -e production --since 10m --json` (app errors by code), Supabase Logs > Auth and API Gateway exports, and calling the Supabase endpoints directly from a browser on the production origin with a real Turnstile token.

## Content-Security-Policy

- Built in `src/lib/csp.ts` (`buildCsp`, unit tested in `tests/unit/csp.test.ts`) and sent by `next.config.ts` for every path as **`Content-Security-Policy-Report-Only`**: the browser lists what it *would* block in the DevTools console ("[Report Only] Refused to ...") and blocks nothing. **To enforce, change `CSP_HEADER_NAME` in `src/lib/csp.ts` to `Content-Security-Policy`** (one line), after browsing the production site with DevTools open and seeing no unexpected violations.
- **Today the CSP protects nothing.** It is Report-Only: it only logs. The real anti-framing and sniffing protection currently comes from the separate headers (`X-Frame-Options: DENY`, `nosniff`, ...). `frame-ancestors`, `form-action` and the rest only start to matter when the header is flipped to enforcing.
- **Why scripts allow `'unsafe-inline'`:** a nonce policy needs every page rendered per request, which Next.js's own guide (`node_modules/next/dist/docs/app/guides/content-security-policy.md`) says is incompatible with Partial Prerendering (Cache Components, which this app uses). Next's inline hydration scripts and our theme script are inline. So `script-src` is a weak XSS defence here; once enforced, the policy's value is `frame-ancestors 'none'`, `object-src 'none'`, `base-uri`, `form-action 'self'`, and `connect-src` / `img-src` / `frame-src` limiting where the page can talk to or load from. Markdown from the model cannot make scripts, images or links anyway (`src/lib/markdown-config.ts`). **Not tried:** the guide also describes an experimental hash-based option (`experimental.sri`) that keeps static generation; whether it also covers Next's inline hydration scripts and our theme script is unverified, so a stricter `script-src` may be possible later.
- **Hosts:** only Cloudflare Turnstile (`https://challenges.cloudflare.com` in script, frame and connect). The browser never talks to Supabase or OpenRouter (all calls are server-side; the Supabase key is not even in the browser bundle), so they are not allowed in `connect-src`. If a browser-side Supabase client or a new third-party script is ever added, add its host here or it will be reported (and blocked once enforced).
- **Checked (production build, real browser, with a `securitypolicyviolation` listener; a deliberate bad image proved the listener works):** public pages incl. Turnstile, sign-up, theme toggle and reload, PRD list, PDF upload, creating a PRD and its review page (Markdown, severity pill), PRD page, sign-out, sign-in: **no violations except two when a PDF is chosen**. Those two are the PDF library (`pdf.js` inside `unpdf`) probing `eval` and WebAssembly. They were also tested with the policy **enforced** (by rewriting the header in the browser): the PDF import still extracted its text, so it falls back when they are refused. **Before enforcing, test:** a PDF with images (JPEG2000/JBIG2 use WebAssembly) and with embedded fonts, since only one plain one-page text PDF was tried enforced; if import fails there, the UI shows the "damaged or encrypted" message, which would be misleading. The narrow fix is adding `'wasm-unsafe-eval'` (WebAssembly only, much safer than `'unsafe-eval'`) to `script-src`. Also untested: older browsers, and the Vercel preview toolbar (`vercel.live`), which previews would report as a violation (noise only, until enforced).
- **Not covered:** no violation-report endpoint (reports only appear in each visitor's own DevTools console), so a soak means someone browsing with DevTools open; `upgrade-insecure-requests` is omitted (HSTS already forces https on Vercel); no `report-to`.

## Cache Components notes

- Anything that reads the session sits behind `<Suspense>`. User data is never cached with `use cache`.
- `createClient()` awaits `io()` first because supabase-js reads the clock after cookies resolve.

## Workflow

- Features go on a branch and merge through a pull request. Run `npx tsc --noEmit` and `npm run lint` before committing.
- Test accounts: never use `example.com` addresses (Supabase rejects them), and never use a real person's email.
