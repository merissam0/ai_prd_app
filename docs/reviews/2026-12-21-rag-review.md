# Review of `feat/rag` (product documents), 2026-12-21

Three read-only reviews ran on the branch: `ai-code-reviewer`, `supabase-security-scanner`, `nextjs-security-scanner`. No Critical or High findings from either security scan.

## Fixed (test first where the logic is pure)
- Embedding paid before the chunk cap was checked (all three reports): the add action now counts passages first; the daily slot is reserved only after.
- PRD text could forge `<product_context>` / `<doc>` blocks: PRD text now goes through the same `neutralise` as stored documents (tests added).
- Title attribute did not escape `&` (test added).
- Stale "documents could not be used" banner kept showing on reload and could be wrong: it now removes its own `?docs=` parameter on first render.
- Every 23514 was reported as "library is full": message is now accurate for the cases that remain.
- Upload action had no `maxDuration`: set to 60 on the page that hosts it (build passes; effect on Vercel not verified).
- Document count used a heavier query than needed: uses `countKnowledgeDocs`.
- README said every reply ends with "Documents consulted": only when passages matched.

## Not fixed, documented (AGENTS.md known limits)
- Direct REST calls bypass the daily upload cap and can add rows to the insert-only usage table; no embedding spend possible; per-user document/chunk caps hold. Needs a new migration (trigger on usage table).
- `messages.sources` has no element-length CHECK.
- Retrieval embeds PRD text on every reply, bounded only by the 40-a-day reply cap.
- `supabase/verify_rls.sql` queries 1-9 name only the old tables (10, 11 cover the new ones).
- Retrieval does not stop when the client leaves (small cost, slot already reserved).
- Chunker: a heading separated by a blank line from a long paragraph becomes its own small chunk; a hard cut can split an emoji.
- Notice is hidden when a reply ends in an error.
- Not verified: live behaviour of `data_collection: "deny"`, Vercel default function duration, dashboard "Exposed schemas".
