// Cheap cross-site checks for a Route Handler. Server Actions get an Origin check from Next.js; a Route Handler does
// not, so the reply endpoint does it itself. The session cookie is the real lock; this is a second one. Pure.

/** A browser sends Origin on cross-site POSTs. Refuse it unless it is this app's own host. No Origin = not a browser form. */
export function originAllowed(origin: string | null, host: string | null, forwardedHost: string | null): boolean {
  if (origin === null) return true;
  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    return false; // "null" (sandboxed or opaque origins) and anything unparseable
  }
  return originHost === host || originHost === forwardedHost;
}

/**
 * What kind of body a request declares. JSON cannot be sent by a cross-site HTML form; multipart can, so the caller
 * must also require a matching Origin header for it (see originAllowed, which lets a missing Origin through).
 */
export function requestKind(contentType: string | null): "json" | "multipart" | null {
  const type = (contentType ?? "").toLowerCase();
  if (type.startsWith("application/json")) return "json";
  if (type.startsWith("multipart/form-data")) return "multipart";
  return null;
}
