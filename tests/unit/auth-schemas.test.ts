import { test } from "node:test";
import assert from "node:assert/strict";
import { forgotPasswordSchema, newPasswordSchema } from "../../src/lib/auth-schemas.ts";

test("forgot-password needs a valid email and trims nothing it should not", () => {
  assert.equal(forgotPasswordSchema.safeParse({ email: "pm@company.org" }).success, true);
  for (const email of ["", "not-an-email", "a@", "x".repeat(250) + "@a.io"]) {
    assert.equal(forgotPasswordSchema.safeParse({ email }).success, false, email);
  }
});

test("a new password follows the sign-up rules: 8 to 72 characters", () => {
  assert.equal(newPasswordSchema.safeParse({ password: "12345678" }).success, true);
  assert.equal(newPasswordSchema.safeParse({ password: "a".repeat(72) }).success, true);
  assert.equal(newPasswordSchema.safeParse({ password: "1234567" }).success, false);
  assert.equal(newPasswordSchema.safeParse({ password: "a".repeat(73) }).success, false);
  assert.equal(newPasswordSchema.safeParse({}).success, false);
});
