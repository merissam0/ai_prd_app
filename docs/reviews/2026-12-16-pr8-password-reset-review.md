# Review of PR #8: forgot password, show/hide password, sign-up confirmation

Two fresh-context reviews (read-only): `ai-code-reviewer` (code) and a security review. After the fixes below: 25 unit tests pass; tsc, lint and build clean; the flows were re-checked live in the browser.

## Security review
No vulnerability at or above the 80% confidence bar. It checked open redirect, token leakage, account enumeration (sign-up, reset, resend, sign-in), Server Action CSRF, recovery-session scope and the proxy rules. Notes below the bar, recorded as accepted trade-offs in `AGENTS.md`: opening a link signs you in with that link's token (standard Supabase pattern); no current-password check on `/reset-password`; the email-sending actions are public (Supabase's own cooldown and email cap are the throttles).

## Code review: Critical
None.

## Important
1. **Any signed-in session can use `/reset-password` as a change-password page with no current-password check.** Not changed: making the page require a *recovery* session would mean relying on how Supabase marks that session, which I have not verified. Recorded as a known trade-off (Supabase's "secure password change" setting can require a recent sign-in).
2. **Email security scanners open links first and would spend the one-time token on a plain GET** (likely for PMs on corporate email). **Fixed:** `/auth/confirm` is now a page with a Continue button; only the button's Server Action calls `verifyOtp`. Checked live: opening the link shows the button and does nothing else; pressing it uses the token; bad type or missing token shows "This link is not valid" with no button.
3. **A signed-in visitor opening an expired link was silently bounced home and never saw the message.** **Fixed test-first** (`routeAccess(path, signedIn, search)` keeps `/login` and `/forgot-password` reachable when `?link=invalid`; RED then GREEN) and checked live.
4. **Eye button accessibility.** **Fixed:** button moved out of the `<label>`, label tied with `htmlFor`/`useId`, fixed name "Show password" plus `aria-pressed`, `spellCheck` and `autoCapitalize` off, icon offset removed.
5. **Unverified Supabase claims in the docs.** **Fixed:** the 2-emails-an-hour limit now cites its source and says limits change; the "only after the right password" claim is marked unverified in the doc and in the code comment; the design doc now links its source and states that localhost was also added to the redirect allow-list although this flow does not use it. Still assumed, now written down: `signOut({ scope: "others" })` works from a recovery session (a failure is logged only).

## Minor
- Fixed: misplaced comment above `canResend`/`reviewCode` in `schemas.ts`; the `same_password` message now says "different from your current one"; a test title that did not match its assertions.
- Not changed: the route-level `verifyOtp` flow and the sign-in "unconfirmed" branch have no automated test (they need a live Supabase with confirmation on); `ConfirmLink.type` repeats the input type (harmless); no `aria-describedby` linking error text to the field; no Cache-Control or Referrer-Policy on the confirm page (it redirects straight away after the button).

## Added after the reviews: stale-session loop
Found while testing: a revoked or deleted session left the browser looping between `/login` and `/` ("Loading…", no Sign out). Reproduced live first (40 navigations in 6 s, stuck), then fixed with `/auth/reset-session` (see `AGENTS.md`); after the fix the same scenario ends on `/login` after 4 navigations with the cookie cleared, and a healthy session visiting the route stays signed in. The route is not unit tested (it needs a live Supabase session); the check above is the evidence.
