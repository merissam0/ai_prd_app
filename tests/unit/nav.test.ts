import { test } from "node:test";
import assert from "node:assert/strict";
import { NAV_ITEMS, activeNavHref } from "../../src/lib/nav.ts";

test("the two tabs, in order", () => {
  assert.deepEqual(NAV_ITEMS.map((i) => [i.label, i.href]), [["PRDs", "/"], ["Product documents", "/knowledge"]]);
});

test("PRDs is active on the home page and on every PRD page, including New PRD", () => {
  for (const p of ["/", "/prds/new", "/prds/0b6f2f0e-0000-4000-8000-000000000000"]) assert.equal(activeNavHref(p), "/", p);
});

test("Product documents is active on /knowledge only", () => {
  assert.equal(activeNavHref("/knowledge"), "/knowledge");
  assert.equal(activeNavHref("/knowledge/anything"), "/knowledge");
  assert.equal(activeNavHref("/knowledgebase"), null, "a longer word is not the same page");
});

test("no tab is active on other pages (sign-in, reset, etc.)", () => {
  for (const p of ["/login", "/signup", "/reset-password", "/auth/confirm", "/prdsx"]) assert.equal(activeNavHref(p), null, p);
});
