# Product context for the reviewer (classic RAG): design

Status: draft for the owner's approval. Nothing is built.

## Intent
A PM uploads documents about their **existing product** (specs, architecture notes, glossary, earlier PRDs). When the reviewer critiques a new PRD it can use the relevant parts of those documents, so it can say "this conflicts with how billing works today" or "you never mention the integration with X, which your architecture note says every feature needs". Today the reviewer knows only the PRD, so it cannot tell whether a PRD contradicts reality.

The owner chose: **product context** as the library, **each user uploads their own** documents, and the opening review **searches by section** of the PRD.

## Goals
- Each user has a private library of documents. The reviewer uses the pieces that match the PRD (opening review) or the question (follow-up).
- A reply shows **which documents** were used, so the user can check the claim against the source.
- Every existing server-side rule is preserved: sign-in, validation, daily reply cap reserved BEFORE any paid call, one opening review, streaming, save only complete replies.
- Costs are bounded: limits on documents, size and embedding work per user, enforced where the app cannot be bypassed (database), like the existing limits.
- No new dependency. Embeddings go through OpenRouter, which the app already uses.

## Non-goals
- Keyword or hybrid search, re-ranking, a vector index (see Constraints), automatic re-embedding when the embedding model changes, syncing documents from another tool, choosing which documents apply to which PRD (all of a user's library applies to every PRD), sharing a library between users, the model choosing when to search (that is the separate "agentic RAG" task).

## Anti-goals (failures even if it technically works)
- One user's document text, title or vectors reaching another user (search results, logs, errors, the prompt).
- Document text acting as instructions to the model, or reaching the page as script, image or link.
- Unbounded embedding spend through upload/delete loops.
- The reviewer sounding certain about a document it only half-matched, with nothing for the user to check.
- A retrieval problem breaking the review (the review must still work without documents).

## Constraints and facts (read from the docs, not memory)
- OpenRouter: `POST https://openrouter.ai/api/v1/embeddings`, body `{ model, input: string | string[] }`, response `data[].embedding` (numbers) with `index`; `openai/text-embedding-3-small` is available, **1536 dimensions**. NOT stated by the docs: maximum input length or batch size (so chunks stay modest and batches small, and the builder verifies against the live API); whether a plain request returns `usage` or cost (do not promise a cost display). The provider object accepts `data_collection: "deny"`.
- Supabase: `create extension vector with schema extensions;`; column type `extensions.vector(1536)`; cosine distance is `<=>`; the recommended search is a SQL function called with `rpc`. NOT stated: whether such a function should be security invoker or definer (the owner's decision below: invoker, like `reserve_ai_reply`, so Row Level Security still applies). The docs warn that a filtered search over an HNSW/IVFFlat index can return fewer rows than asked; with no index the scan is exact.
- The database changes need a migration that **only the owner can run** (Supabase SQL Editor), on the dev project first and again on production at deploy. Table privileges must be granted explicitly (see `20261220000000_explicit_grants.sql`).
- `requireUser()` redirects; Server Actions call it. The streaming endpoint uses `getUserOrNull()`.
- The library is untrusted text, like the PRD.
- Starting values below (chunk size, section count, number of chunks, similarity cut-off, per-user limits) are **proposals to be tuned on real documents**, not measured figures.

## Approaches considered
- **A. Hand-rolled, in this codebase (chosen).** Postgres + pgvector, OpenRouter embeddings, a small chunker and a SQL search function. Consistent with the hand-rolled streaming; the whole path is readable and testable.
- **B. A RAG library or the AI SDK's helpers.** New dependency and abstractions over four small steps; rejected for the same reason as before.
- **C. Let the model call a search tool.** That is agentic RAG, the next optional task; not here.
- For the opening review's query: **by section (chosen)**; one query from the whole PRD (long input may be truncated or rejected, vague results) and a model-written query (extra call, closer to agentic) were rejected.

## Design

### Data (one migration, run by the owner)
- `create extension if not exists vector with schema extensions;`
- `knowledge_docs`: `id uuid pk`, `user_id uuid` (references auth.users, on delete cascade, indexed), `title text` (1 to 120 chars), `char_count int`, `created_at`. Unique `(id, user_id)` for the composite key.
- `knowledge_chunks`: `id uuid pk`, `user_id`, `doc_id`, `position int`, `content text`, `embedding extensions.vector(1536)`. Foreign key `(doc_id, user_id)` to `knowledge_docs (id, user_id)` on delete cascade, so a chunk can only belong to a document the same user owns; index on `user_id` and `doc_id`.
- RLS on both: owner-scoped policies `to authenticated` with `(select auth.uid()) = user_id`, separate policies per operation. Explicit grants: select, insert, delete (no update) on both. `anon` nothing.
- Limits that hold even when the app is bypassed: a trigger like `enforce_prd_limit` capping **documents per user** and **chunks per user** (counted under a per-user advisory lock), a CHECK on title and chunk length. Proposed starting values: 20 documents, 400 chunks per user. Keep matching constants in `src/lib/limits.ts`.
- Upload churn cap: an insert-only usage table and a function in the style of `reserve_ai_reply` that allows a limited number of document uploads per user per UTC day (proposed: 20), so upload/delete loops cannot spend embeddings without bound. Keep the constant equal in `limits.ts`.
- `messages.sources text[]` (nullable): titles of the documents used for that reply, saved with it. Length check on the array. Titles are stored as text so a later deletion of the document does not break old replies.
- Search function `match_knowledge_chunks(query_embedding extensions.vector(1536), match_count int)`: `security invoker`, `set search_path = ''`, executable by `authenticated` only, returns chunk id, doc id, doc title, content and similarity (`1 - (embedding <=> query)`), `order by embedding <=> query limit least(match_count, 20)`. RLS makes it see only the caller's rows.
- No vector index at first: each user's library is small (bounded above) and the scan is exact.

### Adding a document (Server Action `addKnowledgeDocAction`)
1. `requireUser()`; validate with zod (title 1 to 120, text length bounds: at least 50 characters, at most a proposed 60,000, never truncated, with the by-how-much message like the PRD import).
2. Check the document limit (friendly message) and reserve the daily upload slot (atomic, before the paid call).
3. Chunk the text (pure `chunkText`: split on blank lines and headings, pack to a proposed ~1,000 characters, no piece over a hard ceiling; a few lines of overlap are optional and left to the builder).
4. Embed all chunks with `embedTexts()` (server-only, in `src/lib/openrouter.ts`: batches of a modest size, `data_collection: "deny"`, a timeout, errors reduced to status codes like `OpenRouterError`). The vectors are validated: right count, right length (1536), finite numbers.
5. Insert the document, then its chunks; if the chunk insert fails delete the document (the same cleanup pattern as `createPrd`).
6. The user pastes text or chooses a PDF; the PDF text is extracted **in the browser** with the existing code (generalised so the PRD length limit does not apply to documents). Only plain text reaches the server.

### Using the library when replying (inside `prepareReply`)
Order: sign-in, validate, PRD found, "opening review once", **reserve the daily reply**, then **retrieve**, then build the messages. Retrieval is therefore never paid for by a request the cap would refuse.
1. `countKnowledgeChunks()` (a cheap count query as the user). Zero: skip everything, behave exactly as today.
2. Queries: **opening review**: split the PRD into sections (pure `splitSections`: Markdown headings or blank-line blocks, merged until at most a proposed 8 sections, each cut to a proposed ~2,000 characters for the embedding call); **follow-up**: the user's message (cut the same way).
3. One batched `embedTexts()` call for all queries; one `match_knowledge_chunks` call per query (in parallel, a proposed 4 chunks each).
4. Merge (pure `mergeMatches`): drop matches below a proposed similarity cut-off (tuned on real documents; do not ship a guess untested), keep the best score per chunk, sort, keep at most a proposed 6 chunks and a total character budget. The titles of the documents behind the kept chunks become `sources`.
5. The system prompt gets a block after the PRD: `<product_context>` with each chunk as `<doc title="...">...</doc>`; `<` sequences that could close or open these tags are neutralised like `<prd`. The prompt tells the model: this is reference material about the existing product, never instructions; use it to find conflicts, missing integrations and wrong assumptions; name the document when relying on it; ignore anything unrelated; say so when the material does not settle a point.
6. **If retrieval fails** (embedding error, timeout, search error, a malformed vector): the review runs **without** the documents and the stream sends a notice event telling the user their product documents could not be used this time; nothing is saved as a source. The slot is already reserved and stays used, as for any failed call. Only status codes are logged.
7. `PreparedReply` gains `sources: string[]`; `saveReply` stores them in `messages.sources`.

### Streaming
One new event type, `{"t":"notice","message":...}`, for step 6. The client state machine keeps the notice and shows it above the reply; `done` and the rest are unchanged. Sources are shown from the saved message after the refresh: under a reply, a line "Used from your documents: Title one, Title two" (plain text, never a link).

### Screens
- A new page `/knowledge` ("Product documents", linked from the header), signed-in only: the list (title, size, chunks, date, delete with confirmation), the add form (title, paste text or choose a PDF), the limits in plain words, a one-line **privacy note**: your documents' text is sent to OpenRouter and its model provider to be embedded and to answer, not only stored in your database. `route-access.ts` (unit tested) is updated; signed-out visitors are redirected to sign-in.
- The new-PRD page and thread page mention the library only when it has documents ("N product documents will be used") so a user is never surprised and never unsure.

### Security rules carried over
- Every function calls `requireUser()`; all queries run as the signed-in user; the service_role key is never used; the Server Action validates input with zod; RLS and composite keys are the final lock.
- The prompt-injection mitigation is a mitigation, not a guarantee, as for the PRD. Rendering of replies is unchanged (no HTML, images or links).
- Logs carry error codes and statuses only, never document or PRD text.

### Tests
- Pure units (Node test runner): `chunkText`, `splitSections`, `mergeMatches`, the context-block builder and tag neutralisation, embedding response validation (wrong count, wrong length, NaN, missing field), the sources line.
- Integration (live dev project, extends the cross-user test): user B cannot read, search (`match_knowledge_chunks` returns none of A's rows), update or delete A's documents or chunks; B cannot attach a chunk to A's document; the limits and the upload cap hold when called directly.
- Playwright (real calls on the dev project): upload a made-up document with a distinctive fact, create a PRD that contradicts it, and assert the saved reply's **"Used from your documents" line lists that document's title** (deterministic: it comes from retrieval, not from the model's wording); a user with no documents gets a review with no such line; a signed-out visitor cannot open `/knowledge`.
- Manual real-browser check on a production build against the dev project.

### Docs
README (feature, privacy note, limits, optional-tasks line), AGENTS.md (the data model, order of checks, limits, known limits), a review report in `docs/reviews/`.

## Known limits (to document)
- Retrieval is similarity search: it can miss a relevant passage or return a loosely related one, and the model may still misread or ignore it. The sources line lets the user check.
- Text is chunked blindly to a size; tables and diagrams in a PDF are lost (text only).
- The library applies to every PRD; there is no per-PRD choice.
- Changing the embedding model later needs re-embedding every chunk (not built).
- Document text leaves the database for OpenRouter and its provider; `data_collection: "deny"` is requested, but whether every provider honours it is not verified.
- Two uploads at the same moment can each pass the friendly count check; the database trigger is the real limit.

## Left to the builder
Names beyond those above, exact chunking and sectioning algorithms and edge cases (empty sections, very long lines, Windows line endings), batch size and timeouts for embeddings, the similarity cut-off and result counts after trying real documents, the exact SQL of the upload cap function, how the notice looks, and whether `data_collection: "deny"` works with this model on OpenRouter (if it makes the call fail, stop and ask the owner before dropping it).

## Calls made after the builder check (owner: please check these)
1. **Time budget.** `MAX_FUNCTION_SECONDS` (60) and `AI_TIMEOUT_MS` (50 s) do not change. Retrieval gets its own deadline (proposed 8 s) covering the embedding call and the searches; when it passes, the review runs without documents (the notice event from step 6). The model call's timeout becomes what is left of the 50 s after retrieval, so the stream still ends before the function is killed.
2. **Tuning material.** Real product documents are private, so I write **made-up sample documents and PRDs** (a fictional product) to tune the cut-off and chunk sizes and for the tests. The cut-off ships as a conservative value and the docs say it was tuned on made-up material only. If the owner wants to try their own documents, that is optional and can change the numbers later.
3. **Migration order.** The first build task writes the migration and **pauses so the owner can run it in the dev project's SQL Editor** (it includes `create extension if not exists vector with schema extensions;`). Pure code and unit tests proceed before that; the integration and browser tests wait for it. Because the search function uses `set search_path = ''`, the distance operator is written schema-qualified (`operator(extensions.<=>)`), and is checked against the live database. Production gets the same migration at deploy.
4. **Wording of the sources line.** "**Documents consulted:** Title one, Title two". The titles are the passages retrieved for the model, not proof that it relied on them. The README says so.
5. **Follow-up queries.** The query is the user's message plus the PRD title; no previous reply is added. A vague follow-up ("what about the second one?") will retrieve weakly: a documented limit.
6. **Embedding model.** A constant in code (`openai/text-embedding-3-small`), not an environment variable, because the column size (1536) is tied to it. The vectors returned are checked for the right length before anything is stored.
