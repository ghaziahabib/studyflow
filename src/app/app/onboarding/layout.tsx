import { Suspense } from "react";
import { Brand } from "@/components/brand";
import { RequireUser } from "@/components/app-shell/require-user";
import { UserMenu } from "@/components/app-shell/user-menu";
import { Skeleton } from "@/components/ui/skeleton";

/** Focused layout for first-run setup: no sidebar, just the wizard. */
export default function OnboardingLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex h-16 items-center justify-between border-b bg-background/80 px-4 sm:px-6">
        <Brand href="/app" />
        <Suspense fallback={<Skeleton className="h-7 w-40" />}>
          <UserMenu />
        </Suspense>
      </header>
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-10 sm:px-6">
        <Suspense fallback={<Skeleton className="h-96 rounded-2xl" />}>
          <RequireUser>{children}</RequireUser>
        </Suspense>
      </main>
    </div>
  );
}
