import { test } from "node:test";
import assert from "node:assert/strict";
import { classifyOpenRouterStatus, CREDITS_MESSAGE, REJECTED_ATTACHMENT_MESSAGE } from "../../src/lib/ai-errors.ts";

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

test("a 400, 413 or 422 while a PDF was sent means the model rejected the attachment", () => {
  for (const s of [400, 413, 422]) assert.equal(classifyOpenRouterStatus(s, true), "attachment", String(s));
});

test("the same statuses without a PDF stay a generic outage (an image-only 400 is not blamed on the image)", () => {
  for (const s of [400, 413, 422]) assert.equal(classifyOpenRouterStatus(s, false), "unavailable", String(s));
  assert.equal(classifyOpenRouterStatus(400), "unavailable");
});

test("credits still win over a PDF, and server errors are never blamed on the attachment", () => {
  assert.equal(classifyOpenRouterStatus(402, true), "credits");
  for (const s of [429, 500, 502, 503]) assert.equal(classifyOpenRouterStatus(s, true), "unavailable", String(s));
});

test("the attachment-rejected message tells the user what to do", () => {
  assert.match(REJECTED_ATTACHMENT_MESSAGE, /attachment/i);
  assert.match(REJECTED_ATTACHMENT_MESSAGE, /remove/i);
});
