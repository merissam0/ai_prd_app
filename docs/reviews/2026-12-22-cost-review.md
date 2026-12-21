# Review: cost indicator (branch feat/cost-indicator)

Reviewer: ai-code-reviewer (fresh context). No blockers. Findings and what was done:

1. **Sub-micro-dollar cost stored as 0 but shown as `$0.0000`; shown value could differ from stored.** Fixed: `toCost` rounds to six decimals (the column's precision), `formatCost` shows `<$0.0001` for a real charge under $0.00005. Tests: `sse.test.ts` (six-decimal rounding), `cost-format.test.ts` (sub-cent cases). AGENTS.md documents it.
2. **A later usage chunk without a cost erased an earlier one.** Fixed: `mergeUsage` in `src/lib/sse.ts`, used by the reply route. Test: `mergeUsage` cases in `sse.test.ts`.
3. **Migration must run first or every thread read fails (closed, visible, no money spent).** Documented in README/AGENTS.md (already stated); PR body repeats it. Production already has the column.
4. `formatCost` string/NaN inputs: not reachable (column is numeric, `toCost` and the CHECK refuse them; integration test asserts a JSON number). Left as is.
5. Failed or cut-off replies are never saved, so what they cost is shown nowhere: now stated in README/AGENTS.md.
6. Duplicate `formatCost` call in the page: fixed (`CostLabel`).
7. E2E `> 0` assertion would fail for a free/BYOK model reporting 0: accepted, comment-worthy only; the dev model is paid.

Clean per the reviewer: nothing is ever calculated, cut-off/errored replies save no cost, old rows show nothing, the tooltip claim is true, RLS covers the column.
