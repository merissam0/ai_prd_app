# Conversation wording and readable feedback (design)

**Why:** the app should invite the PM into a conversation, not an argument; and the reviewer's replies show raw Markdown (`**bold**`, `1.` lists) as plain text, which is hard to read.

**Goals:** (1) wording that invites a conversation everywhere ("push back", "argue" gone); (2) replies rendered as formatted Markdown; (3) a consistent opening-review shape that is quick to scan; (4) one-click conversation starters.
**Non-goals:** the visual redesign (next PR), streaming, structured JSON output, rendering the user's own messages as Markdown.

**Approaches:** (a) render Markdown safely and tighten the prompt (chosen: simple, works for follow-ups and for past replies already stored as Markdown); (b) ask the model for JSON and build gap cards (slicker but brittle: parse failures, harder follow-ups); (c) both, later if wanted.

**Design**
- `react-markdown` + `remark-gfm` (pinned) render assistant replies only. No raw HTML (`skipHtml`), **images removed** (a prompt-injected PRD could otherwise make a reply load an image URL that leaks text), link protocols sanitised by react-markdown's default URL transform, links open in a new tab with `noopener noreferrer nofollow`. The safety settings live in `src/lib/markdown-config.ts` and are unit tested by rendering real Markdown.
- Prompt: collaborative tone; opening review shape = "Biggest gaps" as numbered headings with a severity tag, the quoted PRD text as a blockquote, "Why it matters" and "Suggested fix"; then "Questions to answer before sharing"; one line on what is solid; ends by inviting the PM to pick a gap to dig into. The PRD stays untrusted data inside `<prd>` tags.
- Starter prompts under the message box (fill the box; the user still presses Send).
- Wording changes: message placeholder, New PRD subtitle, page description, `docs/PLAN.md`.
