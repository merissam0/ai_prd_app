// Content-Security-Policy for the whole site. Import-light on purpose (no aliases, no JSX) so it can be unit tested
// with `node --test` and imported by next.config.ts.
//
// Sent as Report-Only: the browser lists what the policy WOULD block in the DevTools console ("[Report Only]
// Refused to ...") and blocks nothing. After a soak with no violations, enforce it by changing CSP_HEADER_NAME to
// "Content-Security-Policy" (one line).
//
// Why scripts allow 'unsafe-inline': a nonce or hash policy needs every page rendered per request, and Next.js's
// own docs say that is incompatible with Partial Prerendering (Cache Components, which this app uses). Next's
// inline hydration scripts and our theme script (src/lib/theme.ts) are therefore inline. This weakens
// script-src as an XSS defence; the rest of the policy still limits framing, plugins, base tags, form targets,
// and where the page can connect or load images from (data leaving the page). Markdown from the model cannot
// create scripts, images or links anyway (src/lib/markdown-config.ts).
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
