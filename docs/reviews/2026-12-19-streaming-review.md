# Review: streaming AI replies (branch `feat/streaming`)

Two read-only reviews ran on the branch before the pull request: `ai-code-reviewer` (diff against `origin/main`) and `nextjs-security-scanner` (the reply endpoint and what it calls). Neither ran tests or a live model call. This records what each found and what was done.

## Security scan
No Critical or High finding.
- **Medium: no Origin / content-type check on the Route Handler** (Next.js checks Origin for Server Actions only). **Fixed:** `src/lib/request-guard.ts` (`originAllowed`, `isJsonRequest`, 6 unit tests); the endpoint answers 403 for a foreign Origin and 415 for a non-JSON body. The session cookie (SameSite Lax by the library default, not verified here) was already the main protection.
- **Medium: "opening review only once" is not atomic.** **Accepted, as designed** (no migration): the save re-checks that the thread is empty; a very small window remains between that check and the insert. A database-level guard would need a migration the owner runs. Documented in README and AGENTS.md.
- Low: a PRD with no version reads as "not found"; `messages.version_id` can point at another PRD of the same user (already listed as accepted); logged error text carries codes only (traced, nothing sensitive). No change.

## Code review
- **Important: a stream cut off upstream was saved as complete.** **Fixed:** the endpoint now requires `[DONE]`; a stream that closes without it saves nothing.
- **Important: `?start=1` re-spent a slot on every reload after a failure.** **Fixed:** the parameter is removed from the address as soon as the request starts; the retry button is the only way to run it again.
- **A discarded duplicate review was reported as done.** The data is right (the page shows the review that was saved); the discard is now logged. The UI does not say a slot was used. Left as is.
- **Every post-reservation failure uses a slot without saying so.** Product call, left as is (documented under known limits).
- **Stale saved-count flash after a quick second send.** **Fixed:** Send stays disabled until the saved reply has replaced the streamed one.
- **`"error": null` counted as an error.** **Fixed** with a test (red, then green).
- **Dead code.** **Fixed:** the unreachable `credits` stream error code removed; `opening-review-button.tsx` renamed `opening-review.tsx`; `controller.close()` guarded.
- **README:** a broken line break fixed; the tab-close behaviour is stated as checked locally, not on Vercel.
- Not verified by the reviewer or me: that `request.signal` aborts on Vercel (it does against a local production build: closing the tab mid-reply saved nothing).

## After the fixes
`tsc` and lint clean; 133 unit tests pass; 6 Playwright tests pass (a real streamed review and follow-up, two model calls); `npm run build` succeeds.
