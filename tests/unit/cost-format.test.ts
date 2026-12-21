import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { formatCost } from "../../src/lib/cost-format.ts";

test("no cost reported: nothing is shown", () => {
  assert.equal(formatCost(null), null);
});

test("small costs keep four decimals so they are not shown as $0.00", () => {
  assert.equal(formatCost(0), "$0.0000");
  assert.equal(formatCost(0.000152), "$0.0002");
  assert.equal(formatCost(0.0015), "$0.0015");
  assert.equal(formatCost(0.0099), "$0.0099");
});

test("a real but sub-hundredth-of-a-cent cost is not shown as a true zero", () => {
  assert.equal(formatCost(0.00004), "<$0.0001");
  assert.equal(formatCost(0.0000011), "<$0.0001");
  assert.equal(formatCost(0.00005), "$0.0001");
});

test("a cent or more shows two decimals", () => {
  assert.equal(formatCost(0.01), "$0.01");
  assert.equal(formatCost(0.1234), "$0.12");
  assert.equal(formatCost(12.5), "$12.50");
});

test("the migration adds a non-negative cost column to messages", () => {
  const sql = readFileSync(new URL("../../supabase/migrations/20261222000000_message_cost.sql", import.meta.url), "utf8");
  assert.match(sql, /alter table public\.messages\s+add column cost_usd numeric\(12, ?6\)/i);
  assert.match(sql, /check \(cost_usd >= 0\)/i);
});
