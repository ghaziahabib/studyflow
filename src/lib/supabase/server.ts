import "server-only";
import { cache } from "react";
import { io } from "next/cache";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { publicEnv } from "@/lib/env";
import type { Database } from "@/lib/db/types";

/**
 * Supabase client for Server Components, Server Actions and Route Handlers.
 * Acts as the signed-in user (anon key + session cookie), so RLS applies.
 *
 * Note: with Cache Components enabled, anything that calls this must render
 * inside a <Suspense> boundary (it reads cookies, which is per-request data).
 */
export async function createClient() {
  const cookieStore = await cookies();
  // With Partial Prefetching, cookies() can resolve during a *runtime*
  // prerender, so the code after it still runs while prerendering. Supabase
  // auth then calls Date.now() (session-expiry checks in getUser and every
  // query), which Next rejects as an unstable value. io() stops the prerender
  // here, so all Supabase work happens at request time. It resolves
  // immediately in real requests, Server Actions and Route Handlers.
  await io();
  const env = publicEnv();

  return createServerClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Called from a Server Component, where cookies are read-only.
          // Safe to ignore: the proxy refreshes the session on every request.
        }
      },
    },
  });
}

/**
 * The signed-in user for this request, or null. Verified with the Supabase
 * Auth server (getUser), not just decoded from the cookie. Deduplicated per
 * request with React `cache`.
 */
export const getCurrentUser = cache(async () => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
});
