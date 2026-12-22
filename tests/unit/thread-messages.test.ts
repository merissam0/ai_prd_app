import { test } from "node:test";
import assert from "node:assert/strict";
import { buildThreadMessages, IMAGE_MARKER, imagesToSend, mayStillSave } from "../../src/lib/thread-messages.ts";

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

// ---- images

const png = (n: number) => `data:image/png;base64,IMG${n}`;
const userWith = (n: number) => ({ role: "user" as const, content: `q${n}`, hasImage: true, imageDataUrl: png(n) });
const reply = (n: number) => ({ role: "assistant" as const, content: `a${n}` });

test("imagesToSend: the newest images fit in MAX_IMAGES_SENT, leaving room for the new one", () => {
  // history flags: images at positions 0, 2, 4, 6, 8 (five); a new image takes one slot, so the newest three history ones are sent
  const flags = [true, false, true, false, true, false, true, false, true];
  assert.deepEqual(imagesToSend(flags, true), [4, 6, 8]);
  assert.deepEqual(imagesToSend(flags, false), [2, 4, 6, 8]);
  assert.deepEqual(imagesToSend([false, false], true), []);
});

test("a history message with a sent image becomes a text part plus an image part", () => {
  const out = buildThreadMessages({ ...base, history: [userWith(1), reply(1)], userMessage: "next" });
  assert.deepEqual(out[1], {
    role: "user",
    content: [
      { type: "text", text: "q1" },
      { type: "image_url", image_url: { url: png(1) } },
    ],
  });
  assert.equal(out[2].content, "a1", "assistant content stays plain text");
});

test("an image that is no longer sent leaves its text and a marker", () => {
  const old = { role: "user" as const, content: "see this", hasImage: true };
  const out = buildThreadMessages({ ...base, history: [old, reply(1)], userMessage: "next" });
  assert.equal(out[1].content, `see this\n\n${IMAGE_MARKER}`);
});

test("the new message carries its image as a part", () => {
  const out = buildThreadMessages({
    ...base,
    history: [{ role: "assistant", content: "REVIEW" }],
    userMessage: "what is this?",
    userImageDataUrl: png(9),
  });
  assert.deepEqual(out.at(-1), {
    role: "user",
    content: [
      { type: "text", text: "what is this?" },
      { type: "image_url", image_url: { url: png(9) } },
    ],
  });
});

test("an assistant message never gets an image part, even if flagged by mistake", () => {
  const odd = { role: "assistant" as const, content: "a", hasImage: true, imageDataUrl: png(1) };
  const out = buildThreadMessages({ ...base, history: [{ role: "user", content: "u" }, odd], userMessage: "n" });
  assert.equal(out[2].content, "a");
});

test("with no images anywhere the output is exactly what it was before images existed", () => {
  const out = buildThreadMessages({ ...base, history: [{ role: "assistant", content: "REVIEW" }], userMessage: "q" });
  assert.ok(out.every((m) => typeof m.content === "string"));
});
