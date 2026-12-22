# Review: images on messages (branch feat/message-images)

Three fresh-context reviews ran: `ai-code-reviewer`, `supabase-security-scanner`, `nextjs-security-scanner`. None found a Critical or High issue. Nothing lets one user read, list, overwrite, delete or upload into another user's folder; nothing is granted to anon.

## Fixed (each with a test or a documented check)
- **100-image cap only hit at save time, after the model was paid** (code review, both scanners). Now `prepareReply` counts images first and answers with a clear message (`imagelimit`, 409) before reserving a reply; the trigger stays the real limit.
- **"Model cannot read images" message only for a new image** (code review). Now any image in the request counts (`requestHasImages`); text-only follow-ups in a thread with images get the same message. A 404 for another reason is still blamed on the image: documented.
- **`deletePrd` ignored a failed image list** and could orphan files silently. Now it aborts before deleting; `removeMessageImages` never throws (a dead session could replace the real error in `saveReply`).
- **Oversized multipart body buffered before the size check.** Now refused by declared `Content-Length` before `formData()` (e2e: 5 MB gives 413).
- **Failed history download became a wrong "no longer shown" marker.** Marker text is now accurate and the failure is logged; history images download one at a time (lower peak memory).
- **Migration:** an existing `message-images` bucket is now forced private with the limits (`on conflict do update`); `image_path` must match `<uuid>/<uuid>/<uuid>.<ext>` and the extension must match `image_mime` (no `..`, no empty segments, no mislabelled type). Tests: `image-sql-limits.test.ts`, plus live checks for `..`, `//`, made-up names and a .png with webp.
- **`verify_rls.sql` query 12** now lists every `storage.objects` policy with its conditions, RLS state and grants (a leftover broad policy would have been invisible).
- Docs: README "Not built" line and limits, AGENTS.md. Blob URL is released when an unsent image is removed.
- Route rules that had no test now do (no model call): multipart without `Origin` gives 403, wrong content type 415, oversized 413.

## Accepted, documented
- **Orphan files:** direct Storage API uploads create files with no message row (the per-user cap counts messages); a failed cleanup, a crash between upload and save, or deleting an auth user can leave unreferenced files in the private bucket. No object cap or sweep yet.
- Magic-byte check only looks at the header; a broken file is caught by the provider after the reply slot is spent. EXIF is stripped by the browser resize, not by the server for direct calls (the user's own data, and the UI says it goes to the provider).
- `Cross-Origin-Resource-Policy` / sandbox CSP on the image response not added (SameSite cookies and nosniff already cover it; unverified cookie attributes).
- `getMessageImage` database errors return 500 from the image route.

## Not verified
Live production bucket and policies (run `verify_rls.sql` query 12 after the migration), Vercel body limit for a 4 MB upload, Supabase cookie SameSite, the 1568 px size against the model docs, the delete-PRD cleanup live, the 422 route path against a model without vision.
