# Code review: image attachments (feat/image-attachments)

Reviewer: the project's named `ai-code-reviewer` agent, fresh context, read-only, run on the whole branch diff (code only) with the plan's Review Focus list. Triage and fixes by the author, 2026-12-16.

**Headline:** no way found for one user to read, change, delete or attach to another user's files or PRD. Every new Server Action re-checks the user and validates input. Names never reach a storage path or the prompt. Four Important findings, all about limits and cleanup. Two of them the reviewer could not confirm by reading; both were reproduced against the live project before fixing.

## Important (all fixed in commit `a377cfc`)

| # | Finding | Verified | Fix |
|---|---|---|---|
| I1 | The 6-image / 20 MB / 100-file limits lived only in the Server Action. A user with their own session could insert rows straight through the API, then fill them. Replies would download every file. My earlier migration comment ("no object can exist that skipped the limits") was wrong. | Yes, live: 8 of 8 direct inserts accepted. | New migration `20261216010000_attachment_limits.sql`: a `BEFORE INSERT` trigger (per-user lock) enforces 6 per PRD, 20 MB per PRD, 100 per user, 5 MB per image. Replies re-check count and total size from row metadata before downloading (`checkReplyAttachments`), and require the stored object's real size to equal its row (`attachmentBytesOk`). |
| I2 | A signed upload URL keeps working for 2 hours after its file and row are deleted, so a late PUT recreates a file nothing points at. | Yes, live: re-PUT returned 200 and the object was downloadable. | Cannot be prevented from the app (no service role). Cleanup no longer relies on rows: `reapOrphanObjects` (on every upload request for that PRD) and `removeAllForPrd` (on PRD delete) list the storage folder and remove files with no row. Verified live: a planted orphan was removed by the next upload; deleting the PRD left the folder empty. The integration test now pins the Supabase behaviour. **Residual:** a PUT after a PRD is deleted, within the 2-hour token window, can still leave one orphan that nothing reaps. |
| I3 | Abandoned uploads (PUT done, finalize never called) are never validated and the sweep can starve. | Reasoned | Harm neutralised by I1: every use re-checks size and bytes and fails the reply naming the file. The sweep itself is unchanged. |
| I4 | A transient storage error in finalize permanently deleted a valid file. | Reasoned | `download()` now distinguishes missing / error / ok. Only a clear not-found discards (`isNotFoundError`, shape confirmed live: `statusCode "404"`, `code NoSuchKey`); anything else returns a retryable message and keeps the file. |

Unit tests added (RED then GREEN): `isNotFoundError`, `attachmentBytesOk`, `checkReplyAttachments`, `orphanPaths`. Suite: 33 unit tests pass.

## Minor (deferred, not fixed in this PR)

- A failed review after creating a PRD always redirects with the generic "unavailable" notice, hiding causes such as "model cannot read images".
- The picker lets a 7th file through; the server then shows a generic message instead of "at most 6".
- `sanitizeDisplayName` keeps zero-width characters and lone surrogates (cosmetic; could surface a 500 on insert for a lone surrogate).
- Up to 20 MB is downloaded before the daily cap is checked; the images route is `no-store` (each page view re-reads up to 5 MB per image); no rate limit on the route.
- `modelAcceptsImages` caches a failed lookup (returns true) for hours.
- Per-user cap race in finalize (now subsumed by the database trigger).
- Picker keeps an old error visible when new files are chosen.
- `size_bytes` / bucket allow 10 MB although images cap at 5 MB (the 10 MB is for PR B's PDFs). User deletion cascades rows but not storage objects.
- No automated test for `finalizeUpload` itself, a declared-size mismatch, or an in-flight PUT during a PRD delete.

## Reviewer's note on what it did not judge
Whether Supabase authorises a signed-URL PUT by token alone (now confirmed live, see I2); OpenRouter payload limits and pricing; `use cache` specifics (the build passes); UI polish.
