import { test } from "node:test";
import assert from "node:assert/strict";
import { AI_TIMEOUT_MS, MAX_FUNCTION_SECONDS } from "../../src/lib/limits.ts";

test("the model call times out before the platform kills the function, so a slow reply fails cleanly instead of being billed and lost", () => {
  assert.ok(AI_TIMEOUT_MS < MAX_FUNCTION_SECONDS * 1000, `${AI_TIMEOUT_MS} ms must be under ${MAX_FUNCTION_SECONDS} s`);
  assert.ok(MAX_FUNCTION_SECONDS * 1000 - AI_TIMEOUT_MS >= 5000, "leave at least 5 s to save the reply and render");
});
