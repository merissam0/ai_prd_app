import { test } from "node:test";
import assert from "node:assert/strict";
import { originAllowed, requestKind } from "../../src/lib/request-guard.ts";

test("a request from the app's own origin is allowed", () => {
  assert.equal(originAllowed("https://ai-prd-app.vercel.app", "ai-prd-app.vercel.app", null), true);
  assert.equal(originAllowed("http://localhost:3210", "localhost:3210", null), true);
});

test("the forwarded host (behind a proxy) counts as the app's own host", () => {
  assert.equal(originAllowed("https://ai-prd-app.vercel.app", "internal-host", "ai-prd-app.vercel.app"), true);
});

test("another site's origin is refused", () => {
  assert.equal(originAllowed("https://evil.example.net", "ai-prd-app.vercel.app", null), false);
  assert.equal(originAllowed("https://ai-prd-app.vercel.app.evil.net", "ai-prd-app.vercel.app", null), false);
});

test("the opaque 'null' origin and unparseable origins are refused", () => {
  assert.equal(originAllowed("null", "ai-prd-app.vercel.app", null), false);
  assert.equal(originAllowed("not a url", "ai-prd-app.vercel.app", null), false);
});

test("no Origin header (not a browser form or fetch) is allowed: the session cookie still has to be valid", () => {
  assert.equal(originAllowed(null, "ai-prd-app.vercel.app", null), true);
});


test("requestKind: JSON and multipart are accepted, anything else is not", () => {
  assert.equal(requestKind("application/json"), "json");
  assert.equal(requestKind("application/json; charset=utf-8"), "json");
  assert.equal(requestKind("multipart/form-data; boundary=----x"), "multipart");
  assert.equal(requestKind("text/plain"), null);
  assert.equal(requestKind("application/x-www-form-urlencoded"), null);
  assert.equal(requestKind(null), null);
});
