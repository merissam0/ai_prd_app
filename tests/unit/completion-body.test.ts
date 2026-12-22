import { test } from "node:test";
import assert from "node:assert/strict";
import { buildCompletionBody } from "../../src/lib/completion-body.ts";
import { MAX_REPLY_TOKENS } from "../../src/lib/limits.ts";

test("the request streams, is capped, and asks for low reasoning effort", () => {
  const body = buildCompletionBody("some/model", [{ role: "user", content: "hi" }]);
  assert.equal(body.model, "some/model");
  assert.equal(body.stream, true);
  assert.equal(body.max_tokens, MAX_REPLY_TOKENS);
  // Reasoning tokens count against max_tokens, so an unbounded thinking phase can eat the whole cap before the reply starts.
  assert.deepEqual(body.reasoning, { effort: "low" });
  assert.deepEqual(body.messages, [{ role: "user", content: "hi" }]);
});

test("the cap leaves room for a full review plus some reasoning, inside the time budget (about 120 tokens a second)", () => {
  assert.ok(MAX_REPLY_TOKENS >= 4_000, "a full review is about 1,500 visible tokens and the model may still think a little");
  assert.ok(MAX_REPLY_TOKENS <= 6_000, "above this the 50 s model budget can run out before the cap does");
});
