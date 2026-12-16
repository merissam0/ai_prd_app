# Review: Modern SaaS redesign, theme toggle, landing page

Two fresh-context reviews (read-only): `ai-code-reviewer` and a security review. After fixes: 42 unit tests pass; tsc, lint, build clean; checked live in light and dark.

## Security review
No exploitable issue at the 80% bar. The inline theme script is a fixed string (storage values are validated to "light"/"dark" before use; nothing is rendered as HTML); opening `/` to visitors shows only the static landing page, no protected route became open, and the PRD list still goes through `requireUser()` and RLS; severity pills take their class from a fixed three-value map; the auth forms changed in classNames only. One non-security regression (below).

## Important (fixed)
1. **Dead-session loop at `/`** (both reviews). `/` used to call `requireUser()`, which clears a revoked session; now it showed the landing page, and its Sign in link bounced back to `/`. Fix: when the cookie signature still verifies but the user is gone, redirect to `/auth/reset-session`. My first attempt checked the signature after `getUser()` and did not work (the client forgets the session once `getUser()` fails); the order is now signature first. Verified live by revoking the browser's session: it ends at `/login`, cookies cleared, no loop.
2. **No `color-scheme`.** Native scrollbars, the file picker and `<details>` markers would stay light in dark mode. Set per theme.
3. **Landing copy.** "Private to your account" now says the PRD text is sent to an AI provider to produce the review; "questions already answered" softened to "so you can answer the likely questions first"; the lens is described as chosen when adding a PRD.

## Minor (fixed)
Removed unused `ui.link`. Hover on filled buttons now darkens instead of brightening (brightening lowers white-text contrast). Contrast test now also covers the Delete button, muted-on-tinted, logo, own-message bubble and the 3:1 focus ring (all passed). Stale comments/spec wording corrected; dark CSS block tidied; CSP nonce note added to AGENTS.md.

## Not changed
- Toggle has a fixed label and no pressed state (a screen reader cannot tell which theme is active).
- No render test for `GapHeading` (only `splitSeverity` is unit tested); a heading with bold/code inside the title gets no pill (plain heading fallback).
- `/` looks the user up twice for signed-in visitors (`getUser()` then `requireUser()`).
- Gradient headline text disappears in Windows forced-colors mode.
- The loading skeleton has no status text for screen readers.
