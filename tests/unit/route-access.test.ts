import { test } from "node:test";
import assert from "node:assert/strict";
import { routeAccess } from "../../src/lib/route-access.ts";

test("signed-out visitors may open sign-in, sign-up and forgot-password; everything else sends them to /login", () => {
  for (const p of ["/login", "/signup", "/forgot-password"]) assert.equal(routeAccess(p, false), "allow", p);
  for (const p of ["/", "/prds/new", "/prds/abc", "/reset-password"]) assert.equal(routeAccess(p, false), "login", p);
});

test("signed-in users are sent home from sign-in, sign-up and forgot-password, and may use the rest", () => {
  for (const p of ["/login", "/signup", "/forgot-password"]) assert.equal(routeAccess(p, true), "home", p);
  for (const p of ["/", "/prds/new", "/reset-password"]) assert.equal(routeAccess(p, true), "allow", p);
});

test("/auth/confirm is open to everyone and never redirected (a signed-in user clicking a reset link must still reach it)", () => {
  assert.equal(routeAccess("/auth/confirm", false), "allow");
  assert.equal(routeAccess("/auth/confirm", true), "allow");
});

test("lookalike paths are not public", () => {
  for (const p of ["/login/", "/login/x", "/auth/confirm/x", "/auth", "/forgot-password2"]) {
    assert.equal(routeAccess(p, false), "login", p);
  }
});
