# Review of `feat/knowledge-page-ux` (product documents page redesign), 2026-12-21

`ai-code-reviewer` ran on the branch. No Critical findings. The Next.js security scan was not run: the change is client-side form behaviour and layout, with no change to the server action or data access.

## Fixed
- Client and server counted line breaks differently (browsers submit textarea text as CRLF): the counter and the button now use `serverLength`, which counts each line break twice. Unit tests near both limits; a browser test checks the counter.
- The success banner stayed after importing a PDF: any edit, typed or imported, now dismisses it.
- Dropping a file on the text box or title opened it in the tab and lost the typed text: the whole form now handles drops (one file at a time, with a message for several); the highlight no longer flickers.
- Accessibility: the success banner lives in an always-mounted status region; the button points at its hint with `aria-describedby`; no smooth scrolling.
- Title auto-fill: clearing the title hands it back to the text; a first line of only symbols (`---`, an empty heading) is skipped; `**bold**` is cleaned. Tests added.
- Misleading copy (reported by the user): "or drop one here, or paste the text below…" is now two separate choices, with the note about text-only in smaller text.
- Test housekeeping: import placement, an exact label match in the document test, AGENTS.md note that the free specs also create test users.

## Not done
- The Add button does not turn off when the library or the daily cap is already full (the page knows the numbers); the server still refuses with a clear message. Left as a possible follow-up.
- The title can be stale if typed during a slow PDF read (small).
- A non-PDF file dropped on the form goes through the existing "not a PDF" check; no browser test for drag and drop.
- Not verified in Safari or on a real phone.
