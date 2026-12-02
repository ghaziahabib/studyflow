import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/supabase/server";

/**
 * Defence in depth: the proxy already redirects signed-out visitors, but every
 * page under /app is also gated here in case the proxy is bypassed or
 * misconfigured. Render inside <Suspense> (it reads the session cookie).
 */
export async function RequireUser({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return <>{children}</>;
}
