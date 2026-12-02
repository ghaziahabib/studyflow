import { LogOut } from "lucide-react";
import { logout } from "@/app/(auth)/actions";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/supabase/server";

/** Signed-in email + log out. Reads the session, so render inside <Suspense>. */
export async function UserMenu() {
  const user = await getCurrentUser();
  if (!user) return null;

  return (
    <div className="flex items-center gap-2">
      <span className="hidden max-w-56 truncate text-sm text-muted-foreground sm:inline" title={user.email}>
        {user.email}
      </span>
      <form action={logout}>
        <Button type="submit" variant="outline" size="sm">
          <LogOut aria-hidden />
          Log out
        </Button>
      </form>
    </div>
  );
}
