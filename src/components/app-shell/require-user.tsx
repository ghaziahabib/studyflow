import { redirect } from "next/navigation";
import { DatabaseZap } from "lucide-react";
import { DatabaseNotReadyError, getProfile } from "@/lib/db/queries";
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

/**
 * Gate for the main app: signed in, database ready, and onboarding finished
 * (or skipped). New students are sent to the setup wizard first.
 */
export async function AppGate({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  let profile;
  try {
    profile = await getProfile();
  } catch (error) {
    if (error instanceof DatabaseNotReadyError) return <DatabaseSetupNeeded />;
    throw error;
  }

  if (!profile?.onboarded_at) redirect("/app/onboarding");
  return <>{children}</>;
}

export function DatabaseSetupNeeded() {
  return (
    <div className="mx-auto flex max-w-lg flex-col items-center rounded-2xl border bg-card p-8 text-center shadow-xs">
      <span className="flex size-11 items-center justify-center rounded-xl bg-accent text-accent-foreground">
        <DatabaseZap className="size-5" aria-hidden />
      </span>
      <h1 className="mt-4 text-lg font-semibold">The database isn&apos;t set up yet</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Open the Supabase SQL Editor and run each file in{" "}
        <code className="rounded bg-muted px-1 py-0.5 text-xs">supabase/migrations/</code> in order (0001, 0002, …),
        then reload this page.
      </p>
    </div>
  );
}
