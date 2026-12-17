// What an emailed link may do. Import-free so plain Node can unit test it.

export type ConfirmLink = {
  /** The type passed to Supabase's verifyOtp. */
  type: "recovery" | "email";
  /** Fixed destinations: nothing from the link's query string decides where the visitor lands. */
  success: string;
  failure: string;
};

/** Only password-reset and sign-up confirmation links are accepted; anything else returns null. */
export function confirmLink(type: string | null): ConfirmLink | null {
  if (type === "recovery") return { type, success: "/reset-password", failure: "/forgot-password?link=invalid" };
  if (type === "email") return { type, success: "/", failure: "/login?link=invalid" };
  return null;
}

/** Supabase reports an unconfirmed email with its own code; every other failure reads as wrong credentials. */
export function classifySignInError(code: string | undefined): "unconfirmed" | "invalid" {
  return code === "email_not_confirmed" ? "unconfirmed" : "invalid";
}

/** Emailed tokens are short URL-safe strings. Anything else is refused before it is sent to Supabase. */
export function isPlausibleTokenHash(value: string): boolean {
  return /^[A-Za-z0-9._-]{1,256}$/.test(value);
}
