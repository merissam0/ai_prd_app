import { test } from "node:test";
import assert from "node:assert/strict";
import { createSseParser, mergeUsage } from "../../src/lib/sse.ts";

const chunk = (obj: unknown) => `data: ${JSON.stringify(obj)}\n\n`;
const text = (t: string) => chunk({ choices: [{ delta: { content: t } }] });

test("a data line with delta content becomes a text event", () => {
  const p = createSseParser();
  assert.deepEqual(p.push(text("Hel")), [{ type: "text", text: "Hel" }]);
});

test("a line split across two pushes produces its event only once the line is complete", () => {
  const p = createSseParser();
  const line = text("Hello");
  assert.deepEqual(p.push(line.slice(0, 15)), []);
  assert.deepEqual(p.push(line.slice(15)), [{ type: "text", text: "Hello" }]);
});

test("Windows line endings work", () => {
  const p = createSseParser();
  assert.deepEqual(p.push(`data: ${JSON.stringify({ choices: [{ delta: { content: "x" } }] })}\r\n\r\n`), [{ type: "text", text: "x" }]);
});

test("comment lines such as ': OPENROUTER PROCESSING' are ignored", () => {
  const p = createSseParser();
  assert.deepEqual(p.push(": OPENROUTER PROCESSING\n\n"), []);
});

test("data: [DONE] ends the stream", () => {
  const p = createSseParser();
  assert.deepEqual(p.push("data: [DONE]\n\n"), [{ type: "done" }]);
});

test("the model name is reported when a chunk has one, and not otherwise", () => {
  const p = createSseParser();
  assert.deepEqual(p.push(chunk({ model: "anthropic/claude-sonnet-5.5", choices: [{ delta: { content: "a" } }] })), [
    { type: "model", model: "anthropic/claude-sonnet-5.5" },
    { type: "text", text: "a" },
  ]);
  assert.deepEqual(p.push(text("b")), [{ type: "text", text: "b" }]);
});

test("an empty content string is not a text event", () => {
  const p = createSseParser();
  assert.deepEqual(p.push(text("")), []);
});

test("the usage chunk gives the token counts and no text", () => {
  const p = createSseParser();
  const events = p.push(
    chunk({ usage: { prompt_tokens: 10, completion_tokens: 20 }, choices: [{ delta: { content: "" }, finish_reason: "stop" }] }),
  );
  assert.deepEqual(events, [{ type: "usage", promptTokens: 10, completionTokens: 20, costUsd: null }]);
});

test("odd usage values become null instead of discarding the reply", () => {
  const p = createSseParser();
  assert.deepEqual(p.push(chunk({ usage: { prompt_tokens: "10", completion_tokens: -5 } })), [
    { type: "usage", promptTokens: null, completionTokens: null, costUsd: null },
  ]);
  assert.deepEqual(p.push(chunk({ usage: { prompt_tokens: 7.6 } })), [{ type: "usage", promptTokens: 8, completionTokens: null, costUsd: null }]);
});

test("a top-level error, or finish_reason 'error', is an error event", () => {
  const p = createSseParser();
  assert.deepEqual(p.push(chunk({ error: { code: 502, message: "Provider disconnected" }, choices: [{ delta: { content: "" }, finish_reason: "error" }] })), [{ type: "error" }]);
  assert.deepEqual(p.push(chunk({ choices: [{ delta: { content: "" }, finish_reason: "error" }] })), [{ type: "error" }]);
});

test("malformed JSON in a data line is skipped and later lines still parse", () => {
  const p = createSseParser();
  assert.deepEqual(p.push("data: {not json\n\n" + text("ok")), [{ type: "text", text: "ok" }]);
});

test("end() flushes a last line that had no trailing newline", () => {
  const p = createSseParser();
  assert.deepEqual(p.push(`data: ${JSON.stringify({ choices: [{ delta: { content: "tail" } }] })}`), []);
  assert.deepEqual(p.end(), [{ type: "text", text: "tail" }]);
});

test("several events in one push come out in order", () => {
  const p = createSseParser();
  assert.deepEqual(p.push(text("a") + text("b") + "data: [DONE]\n\n"), [
    { type: "text", text: "a" },
    { type: "text", text: "b" },
    { type: "done" },
  ]);
});

test("a null error field is not an error", () => {
  const p = createSseParser();
  assert.deepEqual(p.push(chunk({ error: null, choices: [{ delta: { content: "ok" } }] })), [{ type: "text", text: "ok" }]);
});

test("the usage chunk carries the cost OpenRouter reports, untouched", () => {
  const p = createSseParser();
  assert.deepEqual(p.push(chunk({ usage: { prompt_tokens: 16, completion_tokens: 12, cost: 0.000152 } })), [
    { type: "usage", promptTokens: 16, completionTokens: 12, costUsd: 0.000152 },
  ]);
  assert.deepEqual(p.push(chunk({ usage: { cost: 0 } })), [{ type: "usage", promptTokens: null, completionTokens: null, costUsd: 0 }]);
});

test("a missing, negative, non-finite or non-number cost becomes null (never a guess)", () => {
  const p = createSseParser();
  for (const cost of [undefined, -0.1, "0.5", null, Number.POSITIVE_INFINITY]) {
    const [event] = p.push(chunk({ usage: { prompt_tokens: 1, completion_tokens: 1, cost } }));
    assert.equal((event as { costUsd: number | null }).costUsd, null, String(cost));
  }
});

test("the cost is kept to six decimals, exactly what the database column stores (so shown equals stored)", () => {
  const p = createSseParser();
  const cost = (c: number) => (p.push(chunk({ usage: { prompt_tokens: 1, completion_tokens: 1, cost: c } }))[0] as { costUsd: number | null }).costUsd;
  assert.equal(cost(0.000152), 0.000152);
  assert.equal(cost(0.0000004), 0);
  assert.equal(cost(0.1234567), 0.123457);
});

test("mergeUsage: a later usage chunk fills gaps but never erases what an earlier one reported", () => {
  const first = { promptTokens: 10, completionTokens: 20, costUsd: 0.002 };
  assert.deepEqual(mergeUsage(first, { promptTokens: null, completionTokens: null, costUsd: null }), first);
  assert.deepEqual(mergeUsage(first, { promptTokens: 11, completionTokens: 21, costUsd: 0.003 }), { promptTokens: 11, completionTokens: 21, costUsd: 0.003 });
  assert.deepEqual(mergeUsage({ promptTokens: null, completionTokens: null, costUsd: null }, first), first);
});

test("finish_reason length (the token cap was hit) gives a truncated event, after the text of the same chunk", () => {
  const p = createSseParser();
  assert.deepEqual(p.push(chunk({ choices: [{ delta: { content: "tail" }, finish_reason: "length" }] })), [
    { type: "text", text: "tail" },
    { type: "truncated" },
  ]);
  assert.deepEqual(p.push(chunk({ choices: [{ delta: { content: "" }, finish_reason: "length" }] })), [{ type: "truncated" }]);
});

test("a normal stop, a missing finish_reason or a null one is not truncated", () => {
  const p = createSseParser();
  assert.deepEqual(p.push(chunk({ choices: [{ delta: { content: "" }, finish_reason: "stop" }] })), []);
  assert.deepEqual(p.push(chunk({ choices: [{ delta: { content: "x" }, finish_reason: null }] })), [{ type: "text", text: "x" }]);
  assert.deepEqual(p.push(chunk({ choices: [{ delta: { content: "y" } }] })), [{ type: "text", text: "y" }]);
});
