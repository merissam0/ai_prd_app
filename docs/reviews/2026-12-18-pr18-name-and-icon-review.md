# Review: PR #18, PRD Helper name and app icon

Reviewer: `ai-code-reviewer` (fresh context, read-only), 2026-12-18. It ran the new test file; it did not run lint, tsc or the full suite, and did not view the app in a browser (the author did, on a production build).

**Result: no Critical and no Important findings.**

## Verified by the reviewer
- ICO: valid header, three entries 16/32/48, each PNG's real size matches, offsets add up to the file size (2,452 bytes). `apple-icon.png` is 180x180; `icon.svg` is well formed and uses the light-theme `--accent` / `--accent-end` colours.
- Default favicon size in the test comment (15,086 bytes) is correct.
- Header markup: `text-on-accent` exists in `globals.css` and the Tailwind mapping; no raw colours; `aria-hidden` span with visible link text keeps the accessible name; contrast of white on the gradient estimated well above 3:1 in both themes (not computed exactly; `theme-contrast.test.ts` already guards the `on-accent`/`accent` pair).
- The proxy skips `favicon.ico` and image extensions, so the icons load signed out; the CSP (Report-Only) is not affected; OpenRouter requests send no app name.
- Old-name sweep: no user-visible `ai_prd_app` left; remaining mentions are intentional (package name, Vercel URL, history).

## Minor
1. The test's regex on `src/proxy.ts` is fragile: it fails loudly (not falsely) if the matcher is reformatted. **Left as is** (a loud failure is the safe direction; importing the matcher would pull in the Supabase import).
2. The tests partly restated constants and did not check image sizes. **Fixed:** added checks that `apple-icon.png` is 180x180 and that every image inside `favicon.ico` is a PNG whose real size matches its declared 16/32/48. Checked that the new test fails with a wrong-sized icon.
3. The AGENTS.md note said `sharp` is "a Next dependency" (it is not in `package.json`; installed as Next's optional dependency) and gave no recipe for the ICO. **Fixed:** added `scripts/make-icons.mjs` (reproduces the committed files byte for byte) and corrected the note.
4. `docs/PLAN.md` still says "Project name: ai_prd_app": historical plan, left as is.
5. The check in the header logo is 12px: a visual judgement; it was viewed in light and dark mode.

## Not verified by the reviewer
The icon in an actual browser tab, and Next's generated `<link rel="icon">` tags in a production build (the author checked the tags and signed-out loading of all three files on a production build).
