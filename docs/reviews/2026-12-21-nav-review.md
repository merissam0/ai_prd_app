# Review of `feat/nav-and-home` (header tabs, home cards, document hints), 2026-12-21

`ai-code-reviewer` and `nextjs-security-scanner` ran on the branch. Security scan: no Critical, High or Medium findings. Code review: no Critical.

## Fixed
- Phone menu stayed open after Back or any navigation other than a menu link: it is now open "for" one path and closes when the path changes. Escape closes it too. Both covered by the phone e2e test (not negative-controlled against the old behaviour).
- Home page heading order (an h2 card title came before the h1): an `sr-only` h1 now leads, "Your PRDs" is an h2.
- Duplicated desktop/phone link lists: one `NavLinks` helper.
- `aria-controls` pointed at an element that did not exist while closed.
- Indentation of the new header wrapper.

## Accepted, documented
- Tabs are shown on a signature-only session check (`getClaims`), so a person whose session was revoked still sees the two tab labels until a page redirects them to `/auth/reset-session`. No data is exposed (every page and data function re-checks the user). Added to AGENTS.md.
- The New PRD button moved from the "Your PRDs" heading row into the home card above the list.
- The email in the header is hidden below `md` (was `sm`) and truncated, to make room for the tabs.
- Landing steps are laid out 2x2 (four steps).
- Not fixed: the tabs have no placeholder while they stream in (a small shift); focus is not returned to the menu button; no outside-click close.
- Not verified: whether the project's Supabase JWT signing is asymmetric (then `getClaims` is a local check; with a symmetric secret supabase-js falls back to a network call). The proxy already relies on the same call.
