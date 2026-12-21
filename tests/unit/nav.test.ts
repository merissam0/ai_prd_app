import { test } from "node:test";
import assert from "node:assert/strict";
import { NAV_ITEMS, activeNavHref } from "../../src/lib/nav.ts";

test("the two tabs, in order: PRDs has its own page, apart from the home page the logo leads to", () => {
  assert.deepEqual(NAV_ITEMS.map((i) => [i.label, i.href]), [["PRDs", "/prds"], ["Product documents", "/knowledge"]]);
});

test("PRDs is active on its list, on New PRD and on every PRD page", () => {
  for (const p of ["/prds", "/prds/new", "/prds/0b6f2f0e-0000-4000-8000-000000000000"]) assert.equal(activeNavHref(p), "/prds", p);
});

test("the home page (the logo's page) highlights no tab", () => {
  assert.equal(activeNavHref("/"), null);
});

test("Product documents is active on /knowledge only", () => {
  assert.equal(activeNavHref("/knowledge"), "/knowledge");
  assert.equal(activeNavHref("/knowledge/anything"), "/knowledge");
  assert.equal(activeNavHref("/knowledgebase"), null, "a longer word is not the same page");
});

test("no tab is active on other pages (sign-in, reset, etc.)", () => {
  for (const p of ["/login", "/signup", "/reset-password", "/auth/confirm", "/prdsx"]) assert.equal(activeNavHref(p), null, p);
});
