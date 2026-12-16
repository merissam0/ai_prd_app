// Which pages a visitor may open. Import-free so plain Node can unit test it.
// This is a convenience layer (the proxy redirects); data functions and RLS are the security boundary.

const SIGNED_OUT_ONLY = ["/login", "/signup", "/forgot-password"];
/** Opened from an email link by anyone, signed in or not, and never redirected. */
const ALWAYS_OPEN = ["/auth/confirm"];

export type RouteAccess = "allow" | "login" | "home";

/** Pages that explain an expired or used emailed link (`?link=invalid`), so they must stay reachable when signed in. */
const SHOWS_LINK_ERROR = ["/login", "/forgot-password"];

export function routeAccess(path: string, signedIn: boolean, search = ""): RouteAccess {
  if (ALWAYS_OPEN.includes(path)) return "allow";
  if (path === "/") return "allow"; // the landing page for visitors, the PRD list for signed-in users
  if (SIGNED_OUT_ONLY.includes(path)) {
    if (signedIn && SHOWS_LINK_ERROR.includes(path) && new URLSearchParams(search).get("link") === "invalid") return "allow";
    return signedIn ? "home" : "allow";
  }
  return signedIn ? "allow" : "login";
}
