import { test } from "node:test";
import assert from "node:assert/strict";
import { confirmLink, classifySignInError } from "../../src/lib/auth-links.ts";

test("a recovery link goes to the new-password page and a signup link goes home; the failure page matches the type", () => {
  assert.deepEqual(confirmLink("recovery"), { type: "recovery", success: "/reset-password", failure: "/forgot-password?link=invalid" });
  assert.deepEqual(confirmLink("email"), { type: "email", success: "/", failure: "/login?link=invalid" });
});

test("any other link type is refused, so the route cannot verify magic links, invites or email changes", () => {
  for (const t of [null, "", "magiclink", "invite", "email_change", "signup", "recovery ", "RECOVERY"]) {
    assert.equal(confirmLink(t), null, String(t));
  }
});

test("an unconfirmed email is told apart from a wrong password, everything else stays 'invalid'", () => {
  assert.equal(classifySignInError("email_not_confirmed"), "unconfirmed");
  for (const c of ["invalid_credentials", "user_not_found", "over_request_rate_limit", "", undefined]) {
    assert.equal(classifySignInError(c), "invalid", String(c));
  }
});

test("an emailed token must look like a token: bounded length, no whitespace or markup", async () => {
  const { isPlausibleTokenHash } = await import("../../src/lib/auth-links.ts");
  for (const ok of ["abc123", "pkce_" + "a".repeat(40), "a".repeat(256), "A-b_c.d"]) assert.equal(isPlausibleTokenHash(ok), true, ok);
  for (const bad of ["", " ", "a b", "a".repeat(257), "<script>", "a\nb", "a/b", "a?b=c"]) assert.equal(isPlausibleTokenHash(bad), false, JSON.stringify(bad));
});
