import { test } from "node:test";
import assert from "node:assert/strict";
import { buildCsp, CSP_HEADER_NAME } from "../../src/lib/csp.ts";
import nextConfig from "../../next.config.ts";

/** The value of one directive, e.g. directive(csp, "script-src") -> ["'self'", "'unsafe-inline'", ...]. */
function directive(csp: string, name: string): string[] | null {
  const part = csp.split(";").map((p) => p.trim()).find((p) => p === name || p.startsWith(name + " "));
  return part ? part.split(/\s+/).slice(1) : null;
}

const prod = buildCsp({ isDev: false });
const dev = buildCsp({ isDev: true });

test("it is sent as Report-Only (violations are reported in the browser console, nothing is blocked)", () => {
  assert.equal(CSP_HEADER_NAME, "Content-Security-Policy-Report-Only");
});

test("clickjacking, plugins and base-tag tricks are shut off", () => {
  assert.deepEqual(directive(prod, "frame-ancestors"), ["'none'"]);
  assert.deepEqual(directive(prod, "object-src"), ["'none'"]);
  assert.deepEqual(directive(prod, "base-uri"), ["'self'"]);
});

test("forms (including Server Actions) can only post to this site", () => {
  assert.deepEqual(directive(prod, "form-action"), ["'self'"]);
});

test("scripts: this site, the Turnstile host, and inline (Next's own and the theme script need it). No eval in production", () => {
  const s = directive(prod, "script-src");
  assert.ok(s?.includes("'self'"));
  assert.ok(s?.includes("'unsafe-inline'"), "inline scripts are needed: nonces are incompatible with Cache Components");
  assert.ok(s?.includes("https://challenges.cloudflare.com"));
  assert.ok(!s?.includes("'unsafe-eval'"), "no eval in production");
  assert.ok(!s?.includes("*") && !s?.includes("https:") && !s?.includes("http:"), "no wildcard script sources");
});

test("development (and only development) also allows eval, which React's dev tools use", () => {
  assert.ok(directive(dev, "script-src")?.includes("'unsafe-eval'"));
});

test("Turnstile can load its frame and call its own host, and nothing else is framed", () => {
  assert.deepEqual(directive(prod, "frame-src"), ["https://challenges.cloudflare.com"]);
  assert.ok(directive(prod, "connect-src")?.includes("'self'"));
  assert.ok(directive(prod, "connect-src")?.includes("https://challenges.cloudflare.com"));
});

test("the browser never talks to Supabase or the AI provider, so neither is allowed in connect-src", () => {
  const c = (directive(prod, "connect-src") ?? []).join(" ");
  assert.ok(!/supabase|openrouter/i.test(c));
});

test("everything not listed falls back to this site only; images cannot be loaded from other hosts", () => {
  assert.deepEqual(directive(prod, "default-src"), ["'self'"]);
  const img = directive(prod, "img-src") ?? [];
  assert.ok(img.includes("'self'"));
  assert.ok(!img.includes("https:") && !img.includes("*"));
});

test("the value has no newlines and no empty directives", () => {
  assert.ok(!/\n/.test(prod));
  assert.ok(prod.split(";").every((p) => p.trim().length > 0));
});

test("no directive appears twice (browsers ignore the second one silently)", () => {
  const names = prod.split(";").map((p) => p.trim().split(/\s+/)[0]);
  assert.equal(new Set(names).size, names.length, `duplicated: ${names.join(", ")}`);
});

test("next.config.ts really sends the policy: exactly one CSP header on every path, with the built value", async () => {
  const rules = await nextConfig.headers!();
  const everywhere = rules.filter((r) => r.source === "/:path*").flatMap((r) => r.headers);
  const csp = everywhere.filter((h) => /^content-security-policy/i.test(h.key));
  assert.equal(csp.length, 1, "exactly one CSP header");
  assert.equal(csp[0].key, CSP_HEADER_NAME);
  assert.equal(csp[0].value, buildCsp({ isDev: false }));
});
