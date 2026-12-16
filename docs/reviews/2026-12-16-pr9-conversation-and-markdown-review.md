# Review: conversational wording, Markdown replies, starter prompts

Two fresh-context reviews (read-only), before the PR was opened: `ai-code-reviewer` and a security review of the Markdown path (it read react-markdown's source, not only our config). After fixes: 30 unit tests pass; tsc, lint, build clean; re-checked live with real model calls.

## Security review
No vulnerability at the 80% bar: raw HTML cannot reach the page (no HTML plugin, `skipHtml`), unsafe URL protocols are stripped, images (inline and reference-style) are removed before rendering, remark-gfm autolinks/footnotes/tables create no automatic requests, old stored replies go through the same safe path, user messages stay plain text. Hardening notes: no site CSP yet (belongs to the deploy hardening; the Vercel scan will flag it); clickable links were a phishing path.

## Code review: Critical
None.

## Important (fixed)
1. **Clickable links from a prompt-injected PRD** (both reviews). Links are now plain text (`disallowedElements: ["img","a"]` with `unwrapDisallowed`); the words stay. Test-first: the new link test failed (bare URL auto-linked) before the change. The `a` component override was deleted.
2. **react-markdown's `node` prop was spread onto DOM elements** (would produce `node="[object Object]"`), and our `className` could be overridden. Fixed: `node` is removed before spreading; inline-code chip styling no longer doubles up inside code blocks. Checked live: no `node` attribute, no console warnings.
3. **Weak tests.** Image test no longer claims what `skipHtml` proves; added reference-style image and bare-URL tests; the vacuous "constants equal themselves" test was removed. Still not covered by unit tests: the component's Tailwind styling and heading mapping (Node cannot import JSX; checked visually).
4. **Message form.** Clearing after Send no longer wipes text typed while the reply was coming; starter chips are disabled while the box has text (they never overwrite it); the unused `values` echo for messages was removed; the box has a label and the chips a `group` role.
5. **Prompt template.** Placeholders are now `<angle brackets>` so the model does not copy them literally; word budget lowered to 450 (the 2,000-token reply cap could otherwise cut a reply mid-structure); the "quote the PRD" rule is relaxed for short follow-ups.

## Minor
Fixed: starters show only when the single message is the assistant's; the email-limit claim in the deploy checklist now cites its source.
Not changed: headings inside each reply add `h2`/`h3` under the page `h1` (repeated "Biggest gaps" headings are noise for screen-reader heading navigation); `h5`/`h6` unstyled; a stale error message stays after a chip click; the PDF mention in the New PRD subtitle is outside this feature's scope but is accurate; `react-markdown` adds about 1,600 lines to the lockfile (pinned exactly).
