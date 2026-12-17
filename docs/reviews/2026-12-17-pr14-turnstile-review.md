# PR #14 review: Cloudflare Turnstile on the auth forms (2026-12-17)

Reviewer: `ai-code-reviewer` (fresh context, read-only; it did not run the app or tests). Result: **no Critical findings.**

## Important (fixed in this PR)
1. **Forgot-password / resend swallowed a captcha rejection** (showed "we've sent a link", no email sent). Fixed: Supabase's `captcha_failed` code now shows "The security check could not be verified. Please reload the page and try again." This depends on nothing about the account, so it leaks nothing.
2. **Sign-in / sign-up would have shown "Invalid email or password"** for a refused token (`classifySignInError` maps every unknown code to "invalid"; confirmed by reading it). Fixed the same way.
3. **Enabling CAPTCHA breaks every client of that Supabase project that sends no token** (local sign-in, the integration test). Added to AGENTS.md as a hard reason to keep production and development projects separate. (The reviewer also noted the older go-live checklist should point to the new section: that checklist is in PR #13, not on this branch; add the pointer when #13 merges.)

Tests: `isCaptchaFailure` and the message have unit tests (written first, seen failing). 49 unit tests pass; tsc and lint clean.

## Minor (deferred, not fixed)
- The resend form's own widget mounts only after a failed sign-in, so an instant click on "Resend" can show the wait message (safe, slightly awkward).
- The widget resets after every action result, including ones that spent no token (harmless; forces a fresh challenge).
- `captchaOn()` / token parsing run twice per action and the "enabled but no token" branch of `captchaOptions` is unreachable; the 2048-character cap is redundant with Supabase's own check. No test asserts that each action forwards the token.

## Not verified by anyone
Real enforcement by Supabase and a real Turnstile challenge (only the always-pass test key was used). Verify on production after the Supabase switch.
