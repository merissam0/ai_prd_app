# Visual redesign: "Modern SaaS" (design)

**Why:** the app is plain zinc greys. The user chose direction **B · Modern SaaS** from three mockups (A Calm Editorial, B Modern SaaS, C Focused Dark): friendly and polished, cool whites, soft shadows, indigo-violet accent, rounded cards.

**Goals:** one consistent look across every page; light and dark with a header toggle (a saved choice wins, otherwise the OS setting, applied before first paint so there is no flash); readable, accessible colours (text contrast at least 4.5:1, checked by a unit test that reads the real CSS); severity shown as badges; cards, empty states and loading states instead of bare text.
**Non-goals:** new features, animation libraries, a component library.

**Approaches:** (1) semantic colour tokens in `globals.css` (`bg-surface`, `text-muted`, `border-line`, `bg-accent-soft`...) that switch with `data-theme` (set from the saved choice or the OS), used by small shared class strings in `src/lib/ui.ts` (chosen: one place to change, no `dark:` variants scattered everywhere); (2) keep `dark:` variants per component (more code, drifts); (3) adopt a component library (heavy, not needed).

**User decisions:** direction B; a light/dark toggle; a signed-out landing page at `/` (a pitch with Create account / Sign in; signed-in users see their PRD list there). `/` is therefore open to everyone in `routeAccess`; the PRD list still goes through `requireUser()` and RLS.

**Design:** tokens + `ui.ts` primitives (input, primary/secondary button, card, badges); header with a gradient logo mark; auth pages as a centred card; PRD list as cards with a lens badge and date; New PRD as a card form; thread page with a persona badge, a card for the PRD text, assistant replies as cards with gap headings carrying a severity pill (`splitSeverity`, unit tested), user messages as accent-soft bubbles; skeleton/empty states.
