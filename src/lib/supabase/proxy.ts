import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { routeAccess } from "@/lib/route-access";
import { supabaseConfig } from "./config";

/**
 * Refreshes the Supabase session cookie and redirects signed-out visitors to /login.
 * This is a convenience layer, NOT the security boundary: every data function in
 * src/lib/data.ts re-checks the user with getUser(), and Row Level Security is the final lock.
 */
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });
  const { url, key } = supabaseConfig();

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options),
        );
      },
    },
  });

  // getClaims() validates the JWT signature and refreshes it when needed.
  const { data } = await supabase.auth.getClaims();
  const signedIn = Boolean(data?.claims);
  const access = routeAccess(request.nextUrl.pathname, signedIn, request.nextUrl.search);

  if (access === "login") return redirectWithCookies(request, response, "/login");
  if (access === "home") return redirectWithCookies(request, response, "/");
  return response;
}

function redirectWithCookies(request: NextRequest, from: NextResponse, to: string) {
  const redirect = NextResponse.redirect(new URL(to, request.url));
  from.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
  return redirect;
}
