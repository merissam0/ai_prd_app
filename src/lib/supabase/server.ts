import "server-only";
import { createServerClient } from "@supabase/ssr";
import { io } from "next/cache";
import { cookies } from "next/headers";
import { supabaseConfig } from "./config";

/**
 * Supabase client for Server Components, Server Actions, and Route Handlers.
 * It runs as the signed-in user (their JWT from cookies), so Row Level Security applies.
 */
export async function createClient() {
  // supabase-js reads the clock (token expiry) after cookies resolve. With Cache Components that must
  // happen at request time, never during prerender. See "Synchronous IO after request data" in the Next.js docs.
  await io();
  const cookieStore = await cookies();
  const { url, key } = supabaseConfig();

  return createServerClient(url, key, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options),
          );
        } catch {
          // Called from a Server Component, where cookies are read-only.
          // Safe to ignore: proxy.ts refreshes the session on every request.
        }
      },
    },
  });
}
