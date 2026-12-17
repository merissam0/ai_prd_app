import { test } from "node:test";
import assert from "node:assert/strict";
import { captchaOptions, captchaProblem, isCaptchaFailure, CAPTCHA_FAILED_MESSAGE, CAPTCHA_FIELD } from "../../src/lib/captcha.ts";

function form(fields: Record<string, string>) {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
}

test("the field name is the one Cloudflare's widget writes into the form", () => {
  assert.equal(CAPTCHA_FIELD, "cf-turnstile-response");
});

test("when the site has no CAPTCHA key, nothing is required and no token is sent", () => {
  assert.equal(captchaProblem(form({}), false), null);
  assert.deepEqual(captchaOptions(form({ [CAPTCHA_FIELD]: "tok" }), false), {});
});

test("when CAPTCHA is on, a missing or empty token is a problem with a friendly message", () => {
  assert.match(captchaProblem(form({}), true) ?? "", /security check/i);
  assert.match(captchaProblem(form({ [CAPTCHA_FIELD]: "" }), true) ?? "", /security check/i);
  assert.match(captchaProblem(form({ [CAPTCHA_FIELD]: "   " }), true) ?? "", /security check/i);
});

test("when CAPTCHA is on, a present token passes and is forwarded as captchaToken", () => {
  const f = form({ [CAPTCHA_FIELD]: "abc.DEF-123" });
  assert.equal(captchaProblem(f, true), null);
  assert.deepEqual(captchaOptions(f, true), { captchaToken: "abc.DEF-123" });
});

test("an oversized token is rejected before it is sent anywhere (Turnstile tokens are under 2048 characters)", () => {
  const f = form({ [CAPTCHA_FIELD]: "a".repeat(2049) });
  assert.match(captchaProblem(f, true) ?? "", /security check/i);
  assert.deepEqual(captchaOptions(f, true), {});
});

test("Supabase's captcha_failed code is recognised, other codes are not", () => {
  assert.equal(isCaptchaFailure("captcha_failed"), true);
  assert.equal(isCaptchaFailure("invalid_credentials"), false);
  assert.equal(isCaptchaFailure("over_email_send_rate_limit"), false);
  assert.equal(isCaptchaFailure(undefined), false);
});

test("the failure message asks for a retry and never mentions passwords or accounts", () => {
  assert.match(CAPTCHA_FAILED_MESSAGE, /try again/i);
  assert.doesNotMatch(CAPTCHA_FAILED_MESSAGE, /password|account|email/i);
});
