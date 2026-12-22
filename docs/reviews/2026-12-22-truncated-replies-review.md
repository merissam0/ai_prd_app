# Review: replies cut off at the token cap (branch fix/truncated-replies)

Reviewer: ai-code-reviewer (fresh context). No Critical findings.

**Problem:** replies are capped at 2,000 output tokens; when the model stopped because of the cap (finish_reason `length`) the reply was saved as a finished answer, cut off mid-sentence.

**Fix:** `src/lib/sse.ts` emits a `truncated` event for `length`; the saved text gets `TRUNCATED_NOTE` appended (`withTruncationNote`, `src/lib/reply-events.ts`); the note is also streamed, after a successful save. No database change; the cap was not raised (longer replies risk the 50 s model budget).

## Findings and what was done
1. Review file linked from the README was missing: added (this file).
2. Docs still said cut-off replies are never saved / cost recorded nowhere, and one AGENTS.md bold span was garbled: README and AGENTS.md reworded (a dropped connection saves nothing; a cap-truncated reply is saved with its cost).
3. **The note was streamed before the save**, so a failed save could show "ask me to continue" next to a save error: fixed. The note is sent only after `saveReply` returns "saved", and never on "discarded". Streamed and saved notes now come from one function.
4. **Other finish reasons** (`content_filter`) are not marked: a deliberate choice (the note is about length), now stated in AGENTS.md. OpenRouter normalises `max_tokens` to `length`.
5. The note is replayed to the model in later turns (a side effect, partly useful): recorded in AGENTS.md.
6. A truncated opening review is saved and follow-ups work; the fixed review shape (questions, what is solid) is the part most likely to be lost. To watch in live use; the cap was not raised.
7. Length, cost and token fields are fine; failed streams and early closes still save nothing.

## Test gaps accepted
No route-level test (the route has no fake-stream harness): the logic is covered by unit tests for the parser and the note, and it was verified live with the cap temporarily at 150 tokens (before and after the reorder). `content_filter` has no test because it is deliberately not handled.
