// Cloudflare Turnstile token handling for the auth forms. Import-light on purpose (no aliases, no JSX) so it
// can be unit tested with `node --test`.
//
// How it fits together: the widget (src/components/captcha-field.tsx) writes a one-time token into the form
// under CAPTCHA_FIELD; the Server Action passes it to Supabase as `options.captchaToken`; Supabase checks it
// with Cloudflare using the SECRET key stored in the Supabase dashboard (never in this app).
//
// Whether CAPTCHA is on is decided by NEXT_PUBLIC_TURNSTILE_SITE_KEY (the public site key). Unset means off:
// no widget, no token, nothing changes (local development and the dev Supabase project run that way). The
// Supabase dashboard switch is separate: turn it on only after this code is live, or every sign-in is refused.

/** The input name Cloudflare's widget adds to the form around it. */
export const CAPTCHA_FIELD = "cf-turnstile-response";

/** Turnstile tokens are documented as at most 2048 characters. */
const MAX_TOKEN_CHARS = 2048;

/** Shown when Supabase itself rejects the token (misconfigured keys or hostname, an expired token). It says nothing about the account. */
export const CAPTCHA_FAILED_MESSAGE = "The security check could not be verified. Please reload the page and try again.";

/** Supabase's error code when the CAPTCHA token was refused. */
export function isCaptchaFailure(code: string | undefined): boolean {
  return code === "captcha_failed";
}

const WAIT_MESSAGE = "Please wait for the security check to finish, then try again.";

function tokenFrom(formData: FormData): string | null {
  const raw = formData.get(CAPTCHA_FIELD);
  if (typeof raw !== "string") return null;
  const token = raw.trim();
  return token.length > 0 && token.length <= MAX_TOKEN_CHARS ? token : null;
}

/** `enabled` is whether this site has a Turnstile key configured. Returns the message to show, or null. */
export function captchaProblem(formData: FormData, enabled: boolean): string | null {
  if (!enabled) return null;
  return tokenFrom(formData) ? null : WAIT_MESSAGE;
}

/** The extra option to hand to a Supabase auth call: `{ captchaToken }`, or nothing when CAPTCHA is off. */
export function captchaOptions(formData: FormData, enabled: boolean): { captchaToken?: string } {
  if (!enabled) return {};
  const token = tokenFrom(formData);
  return token ? { captchaToken: token } : {};
}
