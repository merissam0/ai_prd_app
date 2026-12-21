import { test } from "node:test";
import assert from "node:assert/strict";
import { replyReducer, SESSION_ENDED_MESSAGE, CONNECTION_LOST_MESSAGE, type ReplyState } from "../../src/lib/reply-state.ts";

const idle: ReplyState = { status: "idle" };
const run = (start: ReplyState, ...actions: Parameters<typeof replyReducer>[1][]) => actions.reduce(replyReducer, start);

test("start moves from idle to waiting", () => {
  assert.deepEqual(run(idle, { type: "start" }), { status: "waiting" });
});

test("the first text starts the streaming state and later text is appended", () => {
  const s = run(idle, { type: "start" }, { type: "event", event: { t: "delta", text: "Hel" } }, { type: "event", event: { t: "delta", text: "lo" } });
  assert.deepEqual(s, { status: "streaming", text: "Hello" });
});

test("done after text keeps the text", () => {
  const s = run(idle, { type: "start" }, { type: "event", event: { t: "delta", text: "Hi" } }, { type: "event", event: { t: "done" } });
  assert.deepEqual(s, { status: "done", text: "Hi" });
});

test("done before any text is an error (there is nothing to show)", () => {
  const s = run(idle, { type: "start" }, { type: "event", event: { t: "done" } });
  assert.equal(s.status, "error");
});

test("an error event keeps what had arrived and carries the code and message", () => {
  const s = run(
    idle,
    { type: "start" },
    { type: "event", event: { t: "delta", text: "Part" } },
    { type: "event", event: { t: "error", code: "unavailable", message: "Try again." } },
  );
  assert.deepEqual(s, { status: "error", text: "Part", code: "unavailable", message: "Try again." });
});

test("an HTTP error from the endpoint (limit, credits, not found...) is an error with its own code and message", () => {
  assert.deepEqual(run(idle, { type: "start" }, { type: "http-error", code: "limit", message: "Daily limit reached." }), {
    status: "error",
    text: "",
    code: "limit",
    message: "Daily limit reached.",
  });
});

test("a connection that drops mid-reply is an error, and the partial text is kept", () => {
  const s = run(idle, { type: "start" }, { type: "event", event: { t: "delta", text: "Part" } }, { type: "connection-lost" });
  assert.deepEqual(s, { status: "error", text: "Part", code: "connection", message: CONNECTION_LOST_MESSAGE });
});

test("the session-ended message mentions signing in", () => {
  assert.match(SESSION_ENDED_MESSAGE, /sign in/i);
});

test("start after an error begins a fresh reply with no old text", () => {
  const failed = run(idle, { type: "start" }, { type: "event", event: { t: "delta", text: "old" } }, { type: "connection-lost" });
  assert.deepEqual(replyReducer(failed, { type: "start" }), { status: "waiting" });
});

test("start while a reply is already waiting or streaming is ignored (no second request)", () => {
  const waiting = run(idle, { type: "start" });
  assert.equal(replyReducer(waiting, { type: "start" }), waiting);
  const streaming = run(waiting, { type: "event", event: { t: "delta", text: "x" } });
  assert.equal(replyReducer(streaming, { type: "start" }), streaming);
});

test("events that arrive after an error or after done are ignored", () => {
  const failed = run(idle, { type: "start" }, { type: "http-error", code: "limit", message: "m" });
  assert.equal(replyReducer(failed, { type: "event", event: { t: "done" } }), failed);
  const done = run(idle, { type: "start" }, { type: "event", event: { t: "delta", text: "a" } }, { type: "event", event: { t: "done" } });
  assert.equal(replyReducer(done, { type: "event", event: { t: "delta", text: "b" } }), done);
});

test("a connection loss after done is ignored (the reply was complete)", () => {
  const done = run(idle, { type: "start" }, { type: "event", event: { t: "delta", text: "a" } }, { type: "event", event: { t: "done" } });
  assert.equal(replyReducer(done, { type: "connection-lost" }), done);
});

test("reset returns to idle once the saved reply has replaced the streaming one", () => {
  const done = run(idle, { type: "start" }, { type: "event", event: { t: "delta", text: "a" } }, { type: "event", event: { t: "done" } });
  assert.deepEqual(replyReducer(done, { type: "reset" }), { status: "idle" });
});

test("reset is ignored while a reply is still running", () => {
  const streaming = run(idle, { type: "start" }, { type: "event", event: { t: "delta", text: "a" } });
  assert.equal(replyReducer(streaming, { type: "reset" }), streaming);
});

const notice = { t: "notice", message: "Your product documents could not be used for this reply." } as const;

test("a notice is kept through the text, the end, and an error", () => {
  const started = run(idle, { type: "start" }, { type: "event", event: notice });
  assert.deepEqual(started, { status: "waiting", notice: notice.message });
  const streaming = run(started, { type: "event", event: { t: "delta", text: "Hi" } });
  assert.deepEqual(streaming, { status: "streaming", text: "Hi", notice: notice.message });
  assert.deepEqual(replyReducer(streaming, { type: "event", event: { t: "done" } }), { status: "done", text: "Hi", notice: notice.message });
  const failed = replyReducer(streaming, { type: "connection-lost" });
  assert.equal(failed.status === "error" && failed.notice, notice.message);
});

test("a new start and a reset clear the notice", () => {
  const withNotice = run(idle, { type: "start" }, { type: "event", event: notice }, { type: "event", event: { t: "delta", text: "x" } }, { type: "event", event: { t: "done" } });
  assert.deepEqual(replyReducer(withNotice, { type: "start" }), { status: "waiting" });
});

test("a notice that arrives after the end is ignored", () => {
  const done = run(idle, { type: "start" }, { type: "event", event: { t: "delta", text: "a" } }, { type: "event", event: { t: "done" } });
  assert.equal(replyReducer(done, { type: "event", event: notice }), done);
});

test("after the saved reply replaces the streamed one (reset), the notice stays until the next send", () => {
  const done = run(idle, { type: "start" }, { type: "event", event: notice }, { type: "event", event: { t: "delta", text: "x" } }, { type: "event", event: { t: "done" } });
  const afterReset = replyReducer(done, { type: "reset" });
  assert.deepEqual(afterReset, { status: "idle", notice: notice.message });
  assert.deepEqual(replyReducer(afterReset, { type: "start" }), { status: "waiting" }, "a new send clears it");
});
