import { test } from "node:test";
import assert from "node:assert/strict";
import { routeAccess } from "../../src/lib/route-access.ts";

test("signed-out visitors may open sign-in, sign-up and forgot-password; everything else sends them to /login", () => {
  for (const p of ["/login", "/signup", "/forgot-password"]) assert.equal(routeAccess(p, false), "allow", p);
  for (const p of ["/prds", "/prds/new", "/prds/abc", "/reset-password"]) assert.equal(routeAccess(p, false), "login", p);
});

test("signed-in users are sent home from sign-in, sign-up and forgot-password, and may use the rest", () => {
  for (const p of ["/login", "/signup", "/forgot-password"]) assert.equal(routeAccess(p, true), "home", p);
  for (const p of ["/", "/prds", "/prds/new", "/reset-password"]) assert.equal(routeAccess(p, true), "allow", p);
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

test("an expired-link message must stay reachable for a signed-in visitor (the pages show it; they are not bounced home)", () => {
  for (const p of ["/login", "/forgot-password"]) {
    assert.equal(routeAccess(p, true, "?link=invalid"), "allow", p);
    assert.equal(routeAccess(p, true, "?x=1&link=invalid"), "allow", p);
    assert.equal(routeAccess(p, true, "?link=other"), "home", p);
    assert.equal(routeAccess(p, true, ""), "home", p);
  }
  assert.equal(routeAccess("/signup", true, "?link=invalid"), "home"); // only the pages that show the message
  assert.equal(routeAccess("/prds/new", false, "?link=invalid"), "login");
});

test("the landing page at / is open to everyone (it shows a pitch when signed out and the PRD list when signed in)", () => {
  assert.equal(routeAccess("/", false), "allow");
  assert.equal(routeAccess("/", true), "allow");
});

test("the product documents page needs a session", () => {
  assert.equal(routeAccess("/knowledge", false), "login");
  assert.equal(routeAccess("/knowledge", true), "allow");
});
