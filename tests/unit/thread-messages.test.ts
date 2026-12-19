import { test } from "node:test";
import assert from "node:assert/strict";
import { buildThreadMessages, mayStillSave } from "../../src/lib/thread-messages.ts";

const base = { system: "SYS", openingInstruction: "OPEN" };

test("the opening review: the system prompt, then the opening instruction as the user turn", () => {
  assert.deepEqual(buildThreadMessages({ ...base, history: [] }), [
    { role: "system", content: "SYS" },
    { role: "user", content: "OPEN" },
  ]);
});

test("a thread that starts with the saved review gets the opening instruction restored in front of it", () => {
  const out = buildThreadMessages({
    ...base,
    history: [{ role: "assistant", content: "REVIEW" }],
    userMessage: "Which gap first?",
  });
  assert.deepEqual(out, [
    { role: "system", content: "SYS" },
    { role: "user", content: "OPEN" },
    { role: "assistant", content: "REVIEW" },
    { role: "user", content: "Which gap first?" },
  ]);
});

test("a history that already starts with a user turn is not given an instruction", () => {
  const out = buildThreadMessages({
    ...base,
    history: [{ role: "user", content: "hi" }, { role: "assistant", content: "hello" }],
    userMessage: "more",
  });
  assert.deepEqual(out.map((m) => m.role), ["system", "user", "assistant", "user"]);
  assert.ok(!out.some((m) => m.content === "OPEN"));
});

test("history order and roles are preserved and the new message is last", () => {
  const out = buildThreadMessages({
    ...base,
    history: [
      { role: "assistant", content: "A1" },
      { role: "user", content: "U1" },
      { role: "assistant", content: "A2" },
    ],
    userMessage: "U2",
  });
  assert.deepEqual(out.slice(2).map((m) => m.content), ["A1", "U1", "A2", "U2"]);
});

test("an opening review may be saved only while the thread is still empty", () => {
  assert.equal(mayStillSave({ isOpeningReview: true, messagesNow: 0 }), true);
  assert.equal(mayStillSave({ isOpeningReview: true, messagesNow: 1 }), false);
  assert.equal(mayStillSave({ isOpeningReview: true, messagesNow: 5 }), false);
});

test("a follow-up reply may always be saved", () => {
  for (const messagesNow of [0, 1, 7]) assert.equal(mayStillSave({ isOpeningReview: false, messagesNow }), true);
});
