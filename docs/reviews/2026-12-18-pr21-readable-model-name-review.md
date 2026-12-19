# Review: PR #21, readable model name

Reviewer: `ai-code-reviewer` (fresh context, read-only), 2026-12-18. It ran the function on about 30 slugs and on 100,000-character inputs; it did not run the repo's test suite, tsc or lint, and did not view the page in a browser (the author did, on a production build, with a real reply).

**Result: no Critical findings.** The function is pure, cannot throw on any string (no catastrophic regex backtracking: all inputs finished in 8 ms or less), and `title={m.model}` is plain React text. The page condition `m.role === "assistant" && m.model` is unchanged, so a null model still renders nothing, and older rows (which store the raw slug) go through the same function with no migration.

## Findings and what was done
1. **The "3-5 means 3.5" rule is a guess** and the code comment said "never guessed". Fixed: the comment now says the rule (and "trailing b = billions") are rules of thumb. Longer numbers such as `2411` are left alone (tested).
2. **Unknown providers showed lowercase** (`(qwen)`, `(z-ai)`, `(moonshotai)`). Fixed: added Qwen, Moonshot AI, Z.ai and NVIDIA to the provider table; still shown as written when unknown.
3. **Sizes showed lowercase** (`70b`, `235b`, `a22b`). Fixed: `70B`, `235B`, `A22B`. The old test that pinned `70b` was changed.
4. **Brand spelled two ways** (`Deepseek R1 (DeepSeek)`). Fixed: `DeepSeek R1 (DeepSeek)`.
5. **Test gaps** (`:thinking`/`:online`, `deepseek-r1`, `opus-4-1`, dated suffixes, empty provider, the `~alias` form): added 6 tests; 13 in total. Written first and seen failing (5 failed before the code change).
6. **Left as is:** date suffixes such as `-20241022` stay as a bare number (cosmetic); `~anthropic/claude-sonnet-latest` is returned unchanged, as documented.

## Not verified by the reviewer
`npm test`, tsc and lint on the branch (the author ran them), and what `OPENROUTER_MODEL` is set to in `.env.local`.
