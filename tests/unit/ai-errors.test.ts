import { test } from "node:test";
import assert from "node:assert/strict";
import { classifyOpenRouterStatus, CREDITS_MESSAGE, IMAGE_UNSUPPORTED_MESSAGE, isImageRejection } from "../../src/lib/ai-errors.ts";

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

test("a 400, 404 or 422 for a request that carried an image is reported as an image problem", () => {
  for (const status of [400, 404, 422]) assert.equal(isImageRejection(status, true), true, String(status));
});

test("the same statuses without an image, and other statuses with one, stay generic", () => {
  assert.equal(isImageRejection(400, false), false);
  assert.equal(isImageRejection(402, true), false);
  assert.equal(isImageRejection(500, true), false);
  assert.match(IMAGE_UNSUPPORTED_MESSAGE, /image/i);
});
