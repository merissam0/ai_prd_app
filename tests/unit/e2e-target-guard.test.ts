import { test } from "node:test";
import assert from "node:assert/strict";
import { checkE2eTarget } from "../e2e/target-guard.ts";

const DEV = "https://devprojectref.supabase.co";
const ok = { baseURL: "http://localhost:3210", supabaseUrl: DEV, turnstileSiteKey: undefined };

test("a localhost app on a development Supabase project with no CAPTCHA key is allowed", () => {
  assert.equal(checkE2eTarget(ok), null);
  assert.equal(checkE2eTarget({ ...ok, baseURL: "http://127.0.0.1:3210" }), null);
});

test("any other address is refused, including look-alikes", () => {
  for (const baseURL of [
    "https://ai-prd-app.vercel.app",
    "http://localhost.evil.com:3210",
    "http://localhost@evil.com",
    "http://evil.com#@localhost",
    "http://0.0.0.0:3210",
  ]) {
    assert.match(checkE2eTarget({ ...ok, baseURL }) ?? "", /only localhost/i, baseURL);
  }
});

test("a base URL that is not a URL is refused", () => {
  assert.match(checkE2eTarget({ ...ok, baseURL: "not a url" }) ?? "", /not a valid URL/i);
});

test("the production Supabase project is refused, however the URL is written", () => {
  for (const supabaseUrl of ["https://oxoapxnzkgkiwdmavqyv.supabase.co", "https://OXOAPXNZKGKIWDMAVQYV.supabase.co/", "https://oxoapxnzkgkiwdmavqyv.supabase.co/rest/v1"]) {
    assert.match(checkE2eTarget({ ...ok, supabaseUrl }) ?? "", /production/i, supabaseUrl);
  }
});

test("an unknown Supabase target is refused (it cannot be shown to be a development project)", () => {
  assert.match(checkE2eTarget({ ...ok, supabaseUrl: undefined }) ?? "", /NEXT_PUBLIC_SUPABASE_URL/);
  assert.match(checkE2eTarget({ ...ok, supabaseUrl: "" }) ?? "", /NEXT_PUBLIC_SUPABASE_URL/);
  assert.match(checkE2eTarget({ ...ok, supabaseUrl: "garbage" }) ?? "", /NEXT_PUBLIC_SUPABASE_URL/);
});

test("a CAPTCHA site key is refused: the widget would block the throwaway sign-up", () => {
  assert.match(checkE2eTarget({ ...ok, turnstileSiteKey: "0x4AAAAAAAexample" }) ?? "", /TURNSTILE/);
});
