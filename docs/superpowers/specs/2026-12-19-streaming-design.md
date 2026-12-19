# Streaming AI replies: design

Date: 2026-12-19. Status: draft for the owner's approval. Optional course task: "Stream the AI response to the user so each word appears as it arrives rather than showing the full reply at once."

## Intent
The reviewer's reply (the opening review takes about 15 s, a follow-up a few seconds) should appear word by word as the model writes it, instead of after a wait. The user is a PM who has just pasted a near-final PRD; seeing the review start immediately is the point. Streaming applies to **both** the opening review and follow-up answers (owner's choice).

## Goals
- The reply grows on screen as text arrives, rendered through the existing safe Markdown renderer.
- Every server-side rule that exists today still holds, unchanged in effect: signed-in only, input validated, the daily cap (40, reserved atomically **before** the model call), "the opening review runs only once per PRD", the reply saved with its model and token counts, the user's message saved only if the reply succeeds, the 20-message context window.
- "Get review" on the new-PRD form saves the PRD and goes **straight to the thread**, where the review streams in. No 15-second wait on the form.
- No new dependency. The browser still never sees the OpenRouter key.

## Non-goals
A Stop button; resuming a reply after a reload or a dropped connection; streaming anything other than reviewer replies; changing prompts, models, caps or limits; showing a typing animation that is slower than the model.

## Anti-goals (a failure even if it "works")
- A partial or garbled reply saved as if it were complete.
- The cap, ownership or "review only once" rules bypassed because the new endpoint is a different door than the Server Action.
- Model-controlled text becoming a script, image or link in the page (the renderer's safety settings stay as they are).
- A visitor with no session getting anything from the endpoint.

## Constraints
- Next.js 16.5.2, Cache Components on; Vercel; `maxDuration = 60`, `AI_TIMEOUT_MS = 50 s` (the whole model call, stream included, must end inside it).
- Server Actions cannot stream a response body, so streaming needs a **Route Handler**. Next's docs: a Route Handler can return a `ReadableStream` in a `Response`; a streamed response ends at `maxDuration` and a client that disconnects loses the rest.
- OpenRouter (checked in its docs): `stream: true` gives server-sent events (`data: {json}` lines, a final `data: [DONE]`); it may send comment lines starting with `:` (for example `: OPENROUTER PROCESSING`) that must be ignored; **every stream ends with a chunk carrying `usage`** (prompt/completion tokens) before `[DONE]`, no opt-in needed; errors before the stream starts come as an HTTP status, errors mid-stream come with HTTP 200 as a last chunk with a top-level `error` and `finish_reason: "error"`; aborting the connection stops generation and billing for supported providers, Anthropic included, others keep billing. The docs do **not** say the `model` field is in every chunk: use any chunk's `model`, else the configured model (as today).
- `requireUser()` redirects instead of returning an error, which a browser `fetch` would follow to an HTML page. The endpoint therefore needs a non-redirecting session check that answers 401. `src/proxy.ts` also covers `/api/*`: a signed-out request gets a redirect there too; the client must treat a redirect or a non-stream reply as "session ended".
- CSP is Report-Only and `connect-src 'self'` already covers a same-origin fetch.
- The app's rules in `AGENTS.md` apply (RLS is the lock, no service_role key, secrets only in env, `OPENROUTER_API_KEY` never in the browser, tests first, PR with a reviewer pass).

## Approaches considered
- **A. Hand-rolled stream, no new dependency (chosen by the owner).** A Route Handler calls OpenRouter with `stream: true`, parses the SSE itself, and re-emits simple events to the browser. We own the parser (pure, unit tested). Keeps our database-backed thread and our cap/saving logic exactly where they are.
- **B. Vercel AI SDK (`ai`, `useChat`).** Less code, but new packages, its own message format and client state that fights a server-rendered, database-backed thread, and our cap, saving and per-PRD rules would wrap around it. Rejected.
- **C. A Server Action that streams.** Not possible without the AI SDK. Rejected.

## Design

### The endpoint
`POST /api/prds/[id]/reply`, body `{ "content": "<follow-up>" }` for a follow-up, or no `content` for the opening review. `export const maxDuration = 60`. Its steps, in order:
1. Session check that returns 401 JSON (not a redirect). Then the existing data functions' own `requireUser()` checks still apply underneath.
2. Validate `id` (UUID) and `content` with the existing `messageSchema` rules (trim, 1 to 4,000 chars). 400 on failure.
3. Prepare, with the logic now in `src/lib/chat.ts` split out of `replyInThread` into a **prepare** step and a **save** step: find the PRD (404 if missing or someone else's), read the history, refuse a second opening review (409 "exists"), build the message list exactly as today, then **reserve the daily slot** (429 "limit"). All of these happen **before** any stream starts, so each is a proper HTTP error with a JSON body `{ code, message }` using the existing `ChatError` codes and messages.
4. Call OpenRouter with `stream: true`, `max_tokens` as today, an `AbortSignal` combining the 50 s timeout and the incoming request's abort signal (so a closed tab aborts the upstream call and, for Anthropic, stops billing). HTTP errors from OpenRouter map through the existing `classifyOpenRouterStatus` (credits vs unavailable) and are returned as proper HTTP errors if the stream has not started.
5. Return `200` with `Content-Type: application/x-ndjson` and a `ReadableStream` that emits one JSON object per line: `{"t":"delta","text":"..."}` for each piece of text, then `{"t":"done"}` after the reply is **saved**, or `{"t":"error","code":"unavailable"|"credits"|"save_failed","message":"..."}` if the stream fails after it started, or if the reply finished but could not be saved.
6. The server accumulates the text and the final `usage`. **Only a stream that finished normally with non-empty text is saved** (one insert: the user's message, if any, and the assistant reply with model and token counts, as today). A mid-stream error chunk, a timeout, an empty reply or a client abort **while the model is still writing** saves nothing. The reserved slot stays used (as for any failed call today). Once the model's stream has finished normally, the save is completed even if the client has just disconnected (the reply is already paid for and will be there when the user returns).

### The parser
A pure module (for example `src/lib/sse.ts`, no `server-only`, testable with `node --test`) that takes raw text pieces and yields events: handles lines split across chunks, `:` comment lines, `data: [DONE]`, `delta.content` text, the usage chunk (`prompt_tokens`, `completion_tokens`; tolerant of missing or odd values like today's `toTokenCount`), a top-level `error`, `finish_reason: "error"`, and malformed JSON (ignored with a count, never thrown). It also returns the `model` from the first chunk that has one.

### The browser
A client component (one component for both flows) that POSTs, reads the body with a stream reader, and keeps the reply text in state, updated at most once per animation frame. It renders the growing text with the existing `MarkdownMessage` (unchanged safety settings). It shows the user's follow-up immediately in its bubble. States: waiting for the first text ("Thinking…"), streaming, done, error. On `done` it calls `router.refresh()` so the saved message (with the model name and token line) replaces the streaming bubble. On an error event, an HTTP error, a dropped connection, a redirect, or a non-stream reply, it shows the message in the same `role="alert"` style as today and, for follow-ups, restores the text in the box. A 401 or redirect sends the user to `/login`.

### The new-PRD flow
`createPrdAction` still validates, enforces the 50-PRD limit and creates the PRD, but **no longer calls the model**; it redirects to `/prds/<id>?start=1`. The thread page, when it has zero messages **and** `?start=1`, renders the streaming component in "opening review" mode, which starts immediately; when finished it replaces the URL with `/prds/<id>`. A PRD with zero messages **without** `?start=1` (the first review failed earlier, or the user came back later) keeps today's "Run opening review" button, now calling the same component on click, with the same notices (`limit`, `credits`, `unavailable`). A visit never starts a model call by itself except right after creation.

### Known limits (to document)
- A reload during the very first review restarts it (`?start=1` is still in the URL), which can reserve a second daily slot; the first call is aborted. Accepted.
- A reply interrupted mid-stream is lost, and its slot is used.
- Providers that do not support cancellation keep billing after an abort (OpenRouter's docs); Anthropic does.
- Partial Markdown can briefly look odd while it streams (an open code fence or list); it settles when the text completes.

### Tests
- Unit (written first): the parser (split lines, comments, `[DONE]`, usage, error chunk, `finish_reason: "error"`, malformed JSON, missing `model`); the event encoder; the prepare/save split in `chat.ts` where it can be tested without the network (the "exists", cap and message-list rules keep their current behaviour: any existing unit coverage must stay green).
- The endpoint: signed-out gets 401 (no stream, nothing from the database); bad UUID 400; another user's PRD 404; second opening review 409; over the cap 429. Reuse the Playwright infrastructure's guards; do not call the model for these.
- Browser (Playwright, extending `tests/e2e/ai-review.spec.ts`): after "Get review" the page is the thread, a reply is visibly **growing** (text length strictly increases across at least two samples before the token-count line appears), the token line appears at the end, a reload shows the same reply, and a signed-out visitor still cannot open the PRD. One real model call per run, as today.
- Manual/real-browser check on a production build against the development project before the PR.

### Docs
README (how the AI feature works, the optional-tasks line, limits), `AGENTS.md` (the new endpoint, the "prepare before stream" rule, the non-redirecting session check, the known limits), and a reviewer report in `docs/reviews/` as for every PR.

## Left to the builder
File and component names; the exact event field names beyond those above; the frame-throttling details; status codes where not stated; whether `chatCompletion` (non-streaming) is deleted or kept for tests (prefer deleting dead code); how the prepare/save split is typed.

## Calls made after the builder check (owner: please check these)
1. **Model and abort billing.** The development project uses `anthropic/claude-sonnet-5.5` (seen on a real reply). The production model is set in Vercel and was not re-read. Anthropic models honour an abort; others keep billing after an abort. No extra guard is added: `max_tokens` already caps each reply at 2,000 tokens, and the daily cap limits the rest. Documented as a known limit.
2. **Save failure.** If the reply finishes but the insert fails, the stream ends with `{"t":"error","code":"save_failed"}` and the UI says the reply was written but could not be saved, please try again. Nothing is shown as saved. Once the model's stream has finished normally, a client disconnect does **not** cancel the save.
3. **"Opening review only once" under concurrency.** The check-then-reserve is not atomic today and the stream widens the window. **No migration.** The save step re-checks that the thread is still empty immediately before inserting an opening review; if another stream already saved one, this reply is discarded (a wasted slot, never a duplicate review). The very small window between that re-check and the insert is accepted and documented. The UI also ignores a second click while a review is running.
4. **Proxy.** `src/proxy.ts` and `route-access.ts` are **not changed**. A signed-out request to the endpoint is redirected by the proxy (the client treats a redirect as "session ended"); the endpoint's own 401 is for a session whose cookie still verifies but is dead (the proxy only checks the cookie's signature). Tests: a signed-out POST with redirects disabled gets the proxy's redirect and no body; the 401 branch is covered by a unit test of the session helper.
5. **Persona.** Unchanged: `prepare` reads it from the PRD and `save` stores it, both server-side. Nothing persona-specific in the client component.
6. **Follow-up box while streaming.** The box is cleared when the message is sent (as today) and the Send button is disabled until the reply ends; no second message can be sent meanwhile. On error the text is restored.
