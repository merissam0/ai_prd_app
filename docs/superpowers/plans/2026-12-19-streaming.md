# Streaming AI Replies Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The reviewer's reply (opening review and follow-ups) appears word by word as the model writes it.

**Architecture:** A new Route Handler `POST /api/prds/[id]/reply` does every check before streaming (session, validation, ownership, "review only once", daily-cap reservation), then streams OpenRouter's server-sent events through a pure parser and re-emits newline-delimited JSON events to the browser; it saves the reply only if the model finishes normally. A client component reads the stream and renders the growing text through the existing safe Markdown renderer. "Get review" saves the PRD and goes straight to the thread, where the review streams in.

**Tech Stack:** Next.js 16.5.2 (App Router, Cache Components), TypeScript, Supabase (RLS, `reserve_ai_reply`), OpenRouter (`stream: true`), zod, node:test, Playwright. **No new dependency.**

**Spec:** `docs/superpowers/specs/2026-12-19-streaming-design.md` (including its "Calls made after the builder check").

## Global Constraints
- `maxDuration = 60` (literal in the route file) equals `MAX_FUNCTION_SECONDS`; the whole model call must end inside `AI_TIMEOUT_MS = 50_000`.
- The browser never sees `OPENROUTER_API_KEY`; the service_role key is never used; `src/proxy.ts` and `src/lib/route-access.ts` are **not changed**.
- Renderer safety settings (`src/lib/markdown-config.ts`) are not changed.
- Daily cap (`DAILY_REPLY_CAP` 40), `MAX_MESSAGE_CHARS` 4,000, `CONTEXT_MESSAGES` 20, `MAX_REPLY_TOKENS` 2,000 are unchanged.
- Tests first, watched failing. Pure logic lives in files with **no** `server-only` and no `@/` alias imports so `node --test` can run them (relative `.ts` imports in tests, as in the existing tests).
- OpenRouter facts (from its docs): SSE lines `data: {json}`; comment lines start with `:` and are ignored; `data: [DONE]` ends; a final chunk carries `usage` (`prompt_tokens`, `completion_tokens`); mid-stream failure = HTTP 200 with a top-level `error` and `finish_reason: "error"`; `model` is not guaranteed in every chunk (fall back to `configuredModel()`).

## Review Focus
1. A multi-byte character (emoji, accented letter) split across two network chunks must not become a replacement character: decode with `TextDecoder` `{stream: true}` (Task 3 and Task 6 tests).
2. The browser tab closes or navigates away mid-reply: the upstream call is aborted, **nothing is saved**, the slot stays used (Task 5, checked in Task 8's manual run).
3. A second stream for the same empty thread (double click, reload on `?start=1`): the second reply is discarded at save time, never a duplicate opening review (Task 4 test of the decision function, Task 5 wiring).
4. A signed-out visitor, or a visitor opening someone else's PRD, gets nothing from the endpoint (Task 8).
5. A stream that ends without a usage chunk still saves, with null token counts; a stream with an empty reply or an `error` chunk saves nothing (Task 1 tests, Task 5).

## File Structure
- Create `src/lib/sse.ts`: OpenRouter SSE parser (pure).
- Create `src/lib/reply-events.ts`: the browser-facing NDJSON events: encode and parse (pure, shared by server and client).
- Create `src/lib/thread-messages.ts`: builds the model's message list; decides whether an opening review may still be saved (pure).
- Create `src/lib/reply-state.ts`: the client's state machine for one streaming reply (pure).
- Modify `src/lib/openrouter.ts`: replace `chatCompletion` with `streamCompletion`.
- Modify `src/lib/chat.ts`: split `replyInThread` into `prepareReply` and `saveReply`.
- Modify `src/lib/auth.ts`: add `getUserOrNull` (no redirect).
- Create `src/app/api/prds/[id]/reply/route.ts`: the endpoint.
- Create `src/components/reply-stream.tsx`: the client component for both flows.
- Modify `src/components/message-form.tsx`, `src/components/opening-review-button.tsx`, `src/app/prds/[id]/page.tsx`, `src/app/prds/actions.ts`, `src/app/prds/new/page.tsx`, `src/lib/limits.ts`.
- Modify `tests/e2e/ai-review.spec.ts`, `tests/e2e/protected-pages.spec.ts`; README.md, AGENTS.md; add `docs/reviews/…` report.

---

### Task 1: The OpenRouter SSE parser

**Files:** Create `src/lib/sse.ts`; Test `tests/unit/sse.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export type StreamEvent =
    | { type: "text"; text: string }
    | { type: "model"; model: string }
    | { type: "usage"; promptTokens: number | null; completionTokens: number | null }
    | { type: "error" }          // a top-level `error`, or finish_reason "error"
    | { type: "done" };          // data: [DONE]
  export function createSseParser(): { push(chunk: string): StreamEvent[]; end(): StreamEvent[] };
  ```

- [ ] **Step 1: Write the failing tests** (`tests/unit/sse.test.ts`), each as its own `test(...)`: (a) one `data:` line with `choices[0].delta.content "Hel"` yields `[{type:"text",text:"Hel"}]`; (b) the same line split across two `push` calls yields the event only after the newline arrives; (c) `\r\n` line endings work; (d) a `: OPENROUTER PROCESSING` comment line yields nothing; (e) `data: [DONE]` yields `{type:"done"}`; (f) a chunk with `model` yields `{type:"model",model}` and a chunk without it yields no model event; (g) an empty-string `delta.content` yields no text event; (h) a usage chunk `{"usage":{"prompt_tokens":10,"completion_tokens":20},"choices":[{"delta":{"content":""},"finish_reason":"stop"}]}` yields exactly `{type:"usage",promptTokens:10,completionTokens:20}`; usage with a string, negative, or missing field gives `null` for that field; (i) a chunk with a top-level `error` yields `{type:"error"}`, and so does `finish_reason:"error"`; (j) malformed JSON in a `data:` line is skipped, later lines still parse; (k) `end()` flushes a final line that had no trailing newline; (l) several events in one `push` come out in order.
- [ ] **Step 2: Run** `node --test tests/unit/sse.test.ts`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement `createSseParser`** in `src/lib/sse.ts`: keep a text buffer, split on `\n` (strip a trailing `\r`), ignore empty lines and lines starting with `:`, handle only lines starting with `data:` (trim one leading space), `[DONE]` → done, else `JSON.parse` in try/catch; token counts through a local `toTokenCount` (finite, ≥ 0, rounded, else null, same rule as today's `src/lib/openrouter.ts`).
- [ ] **Step 4: Run** the same command. Expected: all pass.
- [ ] **Step 5: Commit** `feat: parser for OpenRouter's streamed responses`.

### Task 2: The browser-facing event format

**Files:** Create `src/lib/reply-events.ts`; Test `tests/unit/reply-events.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export type ReplyErrorCode = "unavailable" | "credits" | "save_failed";
  export type ReplyEvent =
    | { t: "delta"; text: string }
    | { t: "done" }
    | { t: "error"; code: ReplyErrorCode; message: string };
  export function encodeReplyEvent(e: ReplyEvent): string;   // JSON.stringify(e) + "\n"
  export function createReplyEventParser(): { push(chunk: string): ReplyEvent[]; end(): ReplyEvent[] };
  ```

- [ ] **Step 1: Write failing tests:** encode then parse round-trips each event type; a line split across two `push` calls; several lines in one push; a blank line and a line that is not valid JSON are skipped; an object that is not a known event (`{"t":"nope"}`, or an `error` with an unknown `code`) is skipped; `end()` flushes a last line without a newline; text containing `\n`, quotes and emoji survives the round trip (the newline is escaped inside the JSON, so it does not split lines).
- [ ] **Step 2: Run** `node --test tests/unit/reply-events.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** both functions; validate parsed objects by hand (no zod, no imports).
- [ ] **Step 4: Run.** Expected: pass.
- [ ] **Step 5: Commit** `feat: event format between the reply endpoint and the browser`.

### Task 3: Building the model's messages, and the "may this opening review still be saved" rule

**Files:** Create `src/lib/thread-messages.ts`; Test `tests/unit/thread-messages.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export type ThreadMessage = { role: "system" | "user" | "assistant"; content: string };
  export function buildThreadMessages(input: {
    system: string;
    openingInstruction: string;
    history: { role: "user" | "assistant"; content: string }[];
    userMessage?: string;
  }): ThreadMessage[];
  /** Whether a finished reply may still be saved, given how many messages the thread holds right now. */
  export function mayStillSave(input: { isOpeningReview: boolean; messagesNow: number }): boolean;
  ```
- Behaviour copied exactly from today's `replyInThread`: `[system, ...history (with the opening instruction restored in front when history[0] is an assistant message), {role:"user", content: userMessage ?? openingInstruction}]`.

- [ ] **Step 1: Write failing tests:** empty history + no userMessage → `[system, user:openingInstruction]`; history starting with an assistant message gets `user:openingInstruction` inserted first; history starting with a user message is not given an instruction; a follow-up appends `user:userMessage` last; history order and roles are preserved; `mayStillSave({isOpeningReview:true, messagesNow:0})` is true, `…messagesNow:1` is false, and a follow-up (`isOpeningReview:false`) is true for any count.
- [ ] **Step 2: Run** `node --test tests/unit/thread-messages.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** both pure functions.
- [ ] **Step 4: Run.** Expected: pass.
- [ ] **Step 5: Commit** `feat: pure message building and the save-time rule for opening reviews`.

### Task 4: Session check without redirect, streaming client for OpenRouter, and the prepare/save split

**Files:** Modify `src/lib/auth.ts`, `src/lib/openrouter.ts`, `src/lib/chat.ts`

**Interfaces:**
- Consumes: `createSseParser`/`StreamEvent` (Task 1), `buildThreadMessages`/`mayStillSave` (Task 3).
- Produces:
  ```ts
  // auth.ts
  export async function getUserOrNull(): Promise<{ id: string } | null>;   // getUser(); never redirects
  // openrouter.ts (replaces chatCompletion and its response schema)
  export async function streamCompletion(messages: ChatMessage[], signal: AbortSignal):
    Promise<AsyncIterable<StreamEvent>>;     // throws OpenRouterError(status) BEFORE returning if the HTTP status is not ok
  // chat.ts (replaces replyInThread)
  export type PreparedReply = { prdId: string; versionId: string; persona: Persona; messages: ChatMessage[]; userMessage?: string; isOpeningReview: boolean; askedAt: Date };
  export async function prepareReply(prdId: string, userMessage?: string): Promise<PreparedReply>;   // throws ChatError("notfound" | "exists" | "limit"); reserves the daily slot LAST
  export async function saveReply(p: PreparedReply, reply: { content: string; model: string; promptTokens: number | null; completionTokens: number | null }): Promise<"saved" | "discarded">;
  ```
- `streamCompletion`: POST with `stream: true`, `max_tokens: MAX_REPLY_TOKENS`, `cache: "no-store"`, the given `signal`; decode the body with `TextDecoder` using `{ stream: true }` and feed `createSseParser`; yields its events; releases the reader if the consumer stops early.
- `prepareReply` keeps today's order and messages: not found, then the "exists" check for an opening review, then build messages with `buildThreadMessages` (using `systemPrompt(...)` and `OPENING_INSTRUCTION`), then `reserveReply(configuredModel())`, then `ChatError(limit)`.
- `saveReply`: for an opening review, re-read `listContextMessages(prdId)` and call `mayStillSave`; if false return `"discarded"`; otherwise `addMessages` exactly as today (user message only for follow-ups, the assistant row with persona, model, token counts, `createdAt` after `askedAt`).

- [ ] **Step 1:** There is no network-free unit test for these (they import `server-only`); correctness rests on Tasks 1 to 3 and Task 8. Write the code.
- [ ] **Step 2: Run** `npx next typegen; npx tsc --noEmit; npm run lint`. Expected: no errors in these files (callers are fixed in Task 7, so expect errors only for `replyInThread` / `chatCompletion` callers).
- [ ] **Step 3: Commit** `feat: streaming OpenRouter client, prepare/save split, session check that does not redirect`.

### Task 5: The endpoint

**Files:** Create `src/app/api/prds/[id]/reply/route.ts`

**Interfaces:**
- Consumes: Task 4, `encodeReplyEvent` (Task 2), `messageSchema` and `z.uuid()` rules, `classifyOpenRouterStatus`, `CREDITS_MESSAGE`, `AI_TIMEOUT_MS`.
- Produces: `export const maxDuration = 60; export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response>`

- [ ] **Step 1: Write the handler in this order:** `getUserOrNull()` else `401 {code:"signin", message}`; validate the UUID (404) and the body (`content` optional; if present it must satisfy `messageSchema`'s content rules; 400 with the first message); `prepareReply` (map `ChatError` codes: notfound 404, exists 409, limit 429, with the existing `userMessage` as `message`); `streamCompletion(messages, AbortSignal.any([request.signal, AbortSignal.timeout(AI_TIMEOUT_MS)]))` (an `OpenRouterError` before the stream starts maps through `classifyOpenRouterStatus`: credits 402 + `CREDITS_MESSAGE`, else 502 "The AI reviewer is unavailable right now. Please try again."); then return `new Response(readable, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store, no-transform" } })`.
- [ ] **Step 2: The stream body.** Iterate events: `text` → append and enqueue `delta`; `model` → remember the first; `usage` → remember; `error` → stop, enqueue `error` (`unavailable`), save nothing; `done` or the iterator ending → if the text is empty enqueue `error unavailable`; else `saveReply` (a thrown error → `error save_failed`, "The reply was written but could not be saved. Please try again."; `"discarded"` → enqueue `done` without saving, the thread already has its review); then enqueue `done`. A thrown error or abort while iterating → if the signal aborted because the client left, close quietly with no save; otherwise `error unavailable`. **Once the model's stream has ended normally, finish the save even if the client has disconnected** (wrap `enqueue` in try/catch). Log only error codes, never the PRD or reply text.
- [ ] **Step 3: Run** `npx tsc --noEmit; npm run lint`. Expected: this file clean.
- [ ] **Step 4: Commit** `feat: streaming reply endpoint`.

### Task 6: The client state machine and component

**Files:** Create `src/lib/reply-state.ts`, `src/components/reply-stream.tsx`; Test `tests/unit/reply-state.test.ts`

**Interfaces:**
- Produces (pure):
  ```ts
  export type ReplyState =
    | { status: "idle" }
    | { status: "waiting" }                                   // request sent, no text yet
    | { status: "streaming"; text: string }
    | { status: "done"; text: string }
    | { status: "error"; text: string; code: string; message: string };   // text = whatever had arrived
  export type ReplyAction =
    | { type: "start" } | { type: "event"; event: ReplyEvent }
    | { type: "http-error"; code: string; message: string } | { type: "connection-lost" };
  export function replyReducer(state: ReplyState, action: ReplyAction): ReplyState;
  export const SESSION_ENDED_MESSAGE: string;
  ```
- Component: `ReplyStream({ prdId, mode, autoStart, onDoneUrl })` where `mode` is `{kind:"opening"} | {kind:"followup"}`. For a follow-up the parent passes the message text through a `send(content)` ref or children render-prop (builder's choice, see "left to the builder" in the spec).

- [ ] **Step 1: Write failing reducer tests:** idle + start → waiting; waiting + delta → streaming with the text; streaming + delta appends; streaming + done → done keeping the text; an `error` event → error keeping the partial text and carrying code and message; `http-error` → error; `connection-lost` while streaming → error with a "connection was lost" message; `start` after an error resets to waiting; `done` before any delta → done with empty text is treated as an error (nothing to show); a `done` event never changes state after an error.
- [ ] **Step 2: Run** `node --test tests/unit/reply-state.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement the reducer.**
- [ ] **Step 4: Run.** Expected: pass.
- [ ] **Step 5: Implement `ReplyStream`** (`"use client"`): `fetch("/api/prds/${prdId}/reply", { method: "POST", headers: {"Content-Type":"application/json"}, body })`; if `res.redirected` or the content type is not `application/x-ndjson` and the status is not a JSON error → treat as session ended (`SESSION_ENDED_MESSAGE`, then `router.push("/login")`); non-OK JSON → `http-error` with the body's `code` and `message`; OK → read `res.body.getReader()`, decode with `new TextDecoder()` `.decode(value, {stream:true})`, feed `createReplyEventParser`, dispatch each event; coalesce text updates to once per animation frame; abort the fetch on unmount. Render the growing text with `MarkdownMessage` in the same bubble style as saved replies; "Thinking…" while waiting; on `done` call `router.replace(onDoneUrl)` then `router.refresh()`; on error show the message in a `role="alert"` paragraph with a retry button (opening) or restore the text (follow-up, via a callback). Ignore a second `start` while `waiting` or `streaming`.
- [ ] **Step 6: Run** `npx tsc --noEmit; npm run lint`.
- [ ] **Step 7: Commit** `feat: client state machine and streaming reply component`.

### Task 7: Wire the flows

**Files:** Modify `src/app/prds/actions.ts`, `src/app/prds/new/page.tsx`, `src/app/prds/[id]/page.tsx`, `src/components/message-form.tsx`, `src/components/opening-review-button.tsx`, `src/lib/limits.ts`

- [ ] **Step 1: `createPrdAction`:** keep validation, the 50-PRD limit and `createPrd`; remove the model call and the failure handling; `redirect(`/prds/${prdId}?start=1`)`. Delete `requestOpeningReviewAction` and `sendMessageAction` (and the now-unused imports and `messageSchema` use if nothing else needs it; the endpoint still uses the same rules).
- [ ] **Step 2: Thread page:** read `start` from `searchParams`; with zero messages and `start === "1"` render `<ReplyStream mode opening autoStart onDoneUrl={`/prds/${id}`} />`; with zero messages and no `start` render the existing "No review yet" text with a button that starts the same component; remove `REVIEW_NOTICES` and the `?review=` handling (nothing produces it any more); remove `export const maxDuration` from both pages (the model call no longer runs there) and from `src/app/prds/new/page.tsx` with its comment; update the comment in `src/lib/limits.ts` to say the literal lives in `src/app/api/prds/[id]/reply/route.ts`.
- [ ] **Step 3: `MessageForm`:** the textarea clears on send; Send is disabled while a reply is waiting or streaming; the user's message shows immediately in its bubble above the streaming reply; on error the text is restored and the message shown. Keep the starter chips behaviour.
- [ ] **Step 4: Remove dead code:** `chatCompletion`, its zod `responseSchema` and `toTokenCount` duplicate in `openrouter.ts` if unused; any unused exports. Run `grep -rn "replyInThread\|chatCompletion\|sendMessageAction\|requestOpeningReviewAction\|REVIEW_NOTICES" src tests` and expect no matches.
- [ ] **Step 5: Run** `npx next typegen; npx tsc --noEmit; npm run lint; npm test`. Expected: clean, all unit tests pass.
- [ ] **Step 6: Commit** `feat: stream replies on the thread page and from the new-PRD form`.

### Task 8: Browser tests and a real check

**Files:** Modify `tests/e2e/ai-review.spec.ts`, `tests/e2e/protected-pages.spec.ts`

- [ ] **Step 1: Endpoint access tests** (no AI call; add to `protected-pages.spec.ts`): a signed-out `request.post("/api/prds/00000000-0000-4000-8000-000000000000/reply", { data: {}, maxRedirects: 0 })` returns a redirect to `/login` and no stream (status 3xx, `location` ends with `/login`, body is not NDJSON).
- [ ] **Step 2: Update the AI test:** after "Get review" the URL is `/prds/<id>?start=1`; sample the reply text length every 300 ms until the token-count line appears: assert at least **two different increasing lengths** were seen before the token line is visible (the reply really grew), then the token line, then the URL has no `start` param, then a reload shows the same reply, then the signed-out stranger check from before. Then send one short follow-up ("Which gap should I fix first?") and assert it streams the same way (a second real model call; keep the whole test under its timeout). A second user opening another user's PRD is already covered by the integration suite.
- [ ] **Step 3: Run** `E2E_SKIP_AI=1 npx playwright test` (free tests), then `npx playwright test` (two real model calls on the development project). Expected: all pass.
- [ ] **Step 4: Real-browser check** on a production build against the development project with Playwright MCP: take screenshots mid-stream and at the end; close the tab mid-reply on a second PRD and confirm no assistant message was saved and the next visit offers "Run opening review"; check the console for errors.
- [ ] **Step 5: Commit** `test: browser tests for streaming replies`.

### Task 9: Docs, review, PR

- [ ] **Step 1: README:** "How the AI feature works" (the endpoint, streaming, saved only when complete, the known limits from the spec), the optional-tasks line (streaming done), the "Not built" list (remove streaming; keep "no Stop button, no resume after reload"). **AGENTS.md:** the endpoint, "everything is checked and the slot reserved before the stream starts", `getUserOrNull`, the save-time re-check, the known limits, `maxDuration` now lives in the route file.
- [ ] **Step 2: Run** `npx tsc --noEmit; npm run lint; npm test; npm run build`. Expected: clean.
- [ ] **Step 3: Commit** `docs: streaming replies`. Then, **only with the owner's go-ahead**, push the branch, open the PR, run `ai-code-reviewer` (and a security pass focused on the endpoint), fix findings, record the report in `docs/reviews/`.
