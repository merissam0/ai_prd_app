import { test } from "node:test";
import assert from "node:assert/strict";
import { classifyOpenRouterStatus, CREDITS_MESSAGE } from "../../src/lib/ai-errors.ts";

test("402 from OpenRouter means the account is out of credits", () => {
  assert.equal(classifyOpenRouterStatus(402), "credits");
});

test("other failures stay a generic 'unavailable'", () => {
  for (const s of [400, 401, 429, 500, 502, 503]) assert.equal(classifyOpenRouterStatus(s), "unavailable", String(s));
});

test("the credits message tells the owner what to do and does not blame the user's input", () => {
  assert.match(CREDITS_MESSAGE, /credits/i);
  assert.match(CREDITS_MESSAGE, /OpenRouter/);
});
