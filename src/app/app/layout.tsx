import { Suspense } from "react";
import { Brand } from "@/components/brand";
import { MobileNav } from "@/components/app-shell/mobile-nav";
import { NavLinks } from "@/components/app-shell/nav-links";
import { RequireUser } from "@/components/app-shell/require-user";
import { UserMenu } from "@/components/app-shell/user-menu";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * Authenticated shell. The sidebar and top bar are static (prerendered); the
 * session-dependent parts stream in through <Suspense>, as Cache Components
 * requires for anything that reads cookies.
 */
export default function AppLayout({ children }: LayoutProps<"/app">) {
  return (
    <div className="flex min-h-dvh">
      <aside className="fixed inset-y-0 left-0 hidden w-64 flex-col border-r bg-sidebar md:flex">
        <div className="flex h-16 items-center px-5">
          <Brand href="/app" />
        </div>
        <nav className="flex-1 overflow-y-auto px-3 py-4" aria-label="Main">
          <NavLinks />
        </nav>
        <p className="px-5 py-4 text-xs text-muted-foreground">Plan · Study · Track · Adapt</p>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col md:pl-64">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-2 border-b bg-background/80 px-4 backdrop-blur sm:px-6">
          <MobileNav />
          <Brand href="/app" className="md:hidden" />
          <div className="ml-auto">
            <Suspense fallback={<Skeleton className="h-7 w-40" />}>
              <UserMenu />
            </Suspense>
          </div>
        </header>

        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6 lg:px-8">
          <Suspense fallback={<PageSkeleton />}>
            <RequireUser>{children}</RequireUser>
          </Suspense>
        </main>
      </div>
    </div>
  );
}

function PageSkeleton() {
  return (
    <div className="flex flex-col gap-6">
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-4 w-80" />
      <Skeleton className="h-48 w-full rounded-2xl" />
    </div>
  );
}
