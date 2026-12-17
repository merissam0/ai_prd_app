# Review: PR #17, Content-Security-Policy (Report-Only)

Reviewer: `ai-code-reviewer` (fresh context, read-only), 2026-12-17. It did not run `next build`, a browser or Vercel; the author did (see the PR).

**Result: no Critical findings.** The header is Report-Only, so nothing can break at runtime from this change.

## Important (all addressed in the follow-up commit)
1. **README overstated the protection** ("limits framing" while Report-Only blocks nothing). Fixed: README and AGENTS.md now say plainly that today the CSP protects nothing and the real framing/sniffing protection is the separate headers.
2. **PDF import under enforcement tested with one plain PDF only.** pdf.js may need WebAssembly for JPEG2000/JBIG2 images; a failure would show the misleading "damaged or encrypted" message. Fixed in docs: AGENTS.md lists this as a "before enforcing, test" item and names the narrow fix (`'wasm-unsafe-eval'`). Not tested by us.
3. **Docs closed off a stricter option** ("nonce or hash is incompatible"). Next's guide only says nonces are incompatible with Partial Prerendering; it describes experimental SRI hashes that keep static generation. Fixed: docs now say SRI was not tried and whether it covers Next's inline scripts is unverified.
4. Wording nit on the README `'unsafe-inline'` bullet: covered by the rewrite in item 1.

## Minor
5. `next.config.ts` imported `./src/lib/csp` without extension: now `./src/lib/csp.ts` (needed anyway so node can load the config in the new test). Verified with `next build` and `next start`.
6. `isDev` test (`NODE_ENV === "development"`): reviewer confirmed correct, no change.
7. Directives checked against the app (Turnstile script/frame/connect, self-hosted `next/font`, inline style props, `form-action 'self'` with Server Actions): no gaps found. The Vercel preview toolbar (`vercel.live`) would be reported as a violation on previews (noise only); noted in AGENTS.md.
8. Proxy does not set or override security headers: no conflict.
9. Tests: the "name equals Report-Only" test only restates the constant (kept deliberately so flipping is a conscious two-file edit). Added the two missing tests: no duplicate directive, and `next.config.ts` really emits exactly one CSP header with the built value.
10. Three copies of the "why unsafe-inline" explanation had started to drift. Fixed: one canonical copy in AGENTS.md, a pointer in `csp.ts`.

## Not verified by the reviewer
`next build`/`next dev`/Vercel build with the new import (author then ran `next build` + `next start`: header present once, other headers intact); the live production header; Turnstile under enforcement; PDF fallback beyond one file.
