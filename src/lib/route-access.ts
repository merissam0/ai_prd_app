// Which pages a visitor may open. Import-free so plain Node can unit test it.
// This is a convenience layer (the proxy redirects); data functions and RLS are the security boundary.

const SIGNED_OUT_ONLY = ["/login", "/signup", "/forgot-password"];
/** Opened from an email link by anyone, signed in or not, and never redirected. */
const ALWAYS_OPEN = ["/auth/confirm"];

export type RouteAccess = "allow" | "login" | "home";

export function routeAccess(path: string, signedIn: boolean): RouteAccess {
  if (ALWAYS_OPEN.includes(path)) return "allow";
  if (SIGNED_OUT_ONLY.includes(path)) return signedIn ? "home" : "allow";
  return signedIn ? "allow" : "login";
}
