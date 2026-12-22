import { test } from "node:test";
import assert from "node:assert/strict";
import { createReplyEventParser, encodeReplyEvent, TRUNCATED_NOTE, withTruncationNote, type ReplyEvent } from "../../src/lib/reply-events.ts";

const samples: ReplyEvent[] = [
  { t: "delta", text: "Hello" },
  { t: "done" },
  { t: "error", code: "unavailable", message: "The AI reviewer is unavailable right now. Please try again." },
  { t: "error", code: "save_failed", message: "The reply was written but could not be saved." },
];

test("every event encodes to one line and parses back unchanged", () => {
  for (const e of samples) {
    const line = encodeReplyEvent(e);
    assert.ok(line.endsWith("\n") && line.indexOf("\n") === line.length - 1, "exactly one newline, at the end");
    assert.deepEqual(createReplyEventParser().push(line), [e]);
  }
});

test("text with newlines, quotes and emoji survives (the newline is escaped, so it cannot split a line)", () => {
  const e: ReplyEvent = { t: "delta", text: 'line one\nline "two" 🙂 é' };
  assert.deepEqual(createReplyEventParser().push(encodeReplyEvent(e)), [e]);
});

test("a line split across two pushes is returned once it is complete", () => {
  const p = createReplyEventParser();
  const line = encodeReplyEvent({ t: "delta", text: "abcdef" });
  assert.deepEqual(p.push(line.slice(0, 10)), []);
  assert.deepEqual(p.push(line.slice(10)), [{ t: "delta", text: "abcdef" }]);
});

test("several lines in one push come out in order", () => {
  const p = createReplyEventParser();
  assert.deepEqual(p.push(encodeReplyEvent(samples[0]) + encodeReplyEvent(samples[1])), [samples[0], samples[1]]);
});

test("blank lines, invalid JSON, unknown events and unknown error codes are skipped", () => {
  const p = createReplyEventParser();
  const input = ["", "not json", '{"t":"nope"}', '{"t":"error","code":"weird","message":"x"}', '{"t":"delta"}', '{"t":"delta","text":5}', JSON.stringify(samples[1])].join("\n") + "\n";
  assert.deepEqual(p.push(input), [samples[1]]);
});

test("end() flushes a last line without a newline", () => {
  const p = createReplyEventParser();
  assert.deepEqual(p.push(JSON.stringify(samples[1])), []);
  assert.deepEqual(p.end(), [samples[1]]);
});

test("a notice event round-trips and one without a message is skipped", () => {
  const e: ReplyEvent = { t: "notice", message: "Your product documents could not be used for this reply." };
  assert.deepEqual(createReplyEventParser().push(encodeReplyEvent(e)), [e]);
  assert.deepEqual(createReplyEventParser().push('{"t":"notice"}\n{"t":"notice","message":5}\n'), []);
});

test("a cut-off reply gets the note after a blank line; a complete one is unchanged", () => {
  assert.equal(withTruncationNote("Half a sentence and", true), `Half a sentence and\n\n${TRUNCATED_NOTE}`);
  assert.equal(withTruncationNote("A whole answer.", false), "A whole answer.");
  assert.match(TRUNCATED_NOTE, /length limit/);
  assert.match(TRUNCATED_NOTE, /continue/i);
});
