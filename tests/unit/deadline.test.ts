import { test } from "node:test";
import assert from "node:assert/strict";
import { remainingMs } from "../../src/lib/deadline.ts";

test("the model call gets the budget minus the time already spent", () => {
  assert.equal(remainingMs(0, 3_000, 50_000), 47_000);
  assert.equal(remainingMs(1_000, 9_000, 50_000), 42_000);
});

test("nothing spent: the whole budget", () => {
  assert.equal(remainingMs(5_000, 5_000, 50_000), 50_000);
});

test("it never drops below the floor, even when more than the whole budget is gone", () => {
  assert.equal(remainingMs(0, 70_000, 50_000), 5_000);
  assert.equal(remainingMs(0, 49_000, 50_000, 2_000), 2_000);
});
