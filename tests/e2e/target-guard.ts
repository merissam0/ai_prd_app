// Decides whether the browser tests may run. They sign up real users and make real AI calls, so they must only
// touch this machine and a DEVELOPMENT Supabase project. Pure function (unit tested); playwright.config.ts feeds it
// the values `next build` will really use.

// The production Supabase project (a public address, also visible in the live site's network traffic). This is a
// denylist: if production ever moves to another project, add the new address here.
const PRODUCTION_SUPABASE_HOSTS = ["oxoapxnzkgkiwdmavqyv.supabase.co"];

export function checkE2eTarget(target: {
  baseURL: string;
  supabaseUrl: string | undefined;
  turnstileSiteKey: string | undefined;
}): string | null {
  let base: URL;
  try {
    base = new URL(target.baseURL);
  } catch {
    return `Refusing to run browser tests: ${target.baseURL} is not a valid URL.`;
  }
  if (base.hostname !== "localhost" && base.hostname !== "127.0.0.1") {
    return `Refusing to run browser tests against ${target.baseURL}: only localhost is allowed.`;
  }

  let supabaseHost: string;
  try {
    supabaseHost = new URL(target.supabaseUrl ?? "").hostname.toLowerCase();
  } catch {
    return "Refusing to run browser tests: NEXT_PUBLIC_SUPABASE_URL is missing or not a URL, so the Supabase project cannot be checked.";
  }
  if (PRODUCTION_SUPABASE_HOSTS.includes(supabaseHost)) {
    return `Refusing to run browser tests: NEXT_PUBLIC_SUPABASE_URL points at the PRODUCTION Supabase project (${supabaseHost}). Check .env.local, .env.production.local and exported shell variables.`;
  }

  if (target.turnstileSiteKey) {
    return "Refusing to run browser tests: NEXT_PUBLIC_TURNSTILE_SITE_KEY is set, so a CAPTCHA widget would block the throwaway sign-up. Unset it for these tests.";
  }
  return null;
}
