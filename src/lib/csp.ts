// Content-Security-Policy for the whole site. Import-light on purpose (no aliases, no JSX) so it can be unit tested
// with `node --test` and imported by next.config.ts.
//
// Sent as Report-Only: the browser lists what the policy WOULD block in the DevTools console ("[Report Only]
// Refused to ...") and blocks nothing. After a soak with no violations, enforce it by changing CSP_HEADER_NAME to
// "Content-Security-Policy" (one line).
//
// Why scripts allow 'unsafe-inline', the limits of this policy, and what to test before enforcing it: see
// "Content-Security-Policy" in AGENTS.md (one canonical copy, so the explanations cannot drift apart).
//
// Hosts: only Cloudflare Turnstile (src/components/captcha-field.tsx). The browser never talks to Supabase or the
// AI provider (all calls happen on the server), so they are deliberately not in connect-src.

export const CSP_HEADER_NAME = "Content-Security-Policy-Report-Only";

const TURNSTILE = "https://challenges.cloudflare.com";

export function buildCsp({ isDev }: { isDev: boolean }): string {
  const directives: Array<[string, string[]]> = [
    ["default-src", ["'self'"]],
    // React's dev tooling uses eval; production does not.
    ["script-src", ["'self'", "'unsafe-inline'", TURNSTILE, ...(isDev ? ["'unsafe-eval'"] : [])]],
    ["style-src", ["'self'", "'unsafe-inline'"]],
    ["img-src", ["'self'", "data:", "blob:"]],
    ["font-src", ["'self'"]],
    ["connect-src", ["'self'", TURNSTILE]],
    ["frame-src", [TURNSTILE]],
    ["worker-src", ["'self'", "blob:"]],
    ["object-src", ["'none'"]],
    ["base-uri", ["'self'"]],
    ["form-action", ["'self'"]],
    ["frame-ancestors", ["'none'"]],
  ];
  return directives.map(([name, values]) => `${name} ${values.join(" ")}`).join("; ");
}
