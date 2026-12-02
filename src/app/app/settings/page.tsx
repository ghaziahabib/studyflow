import { Suspense } from "react";
import type { Metadata } from "next";
import { io } from "next/cache";
import { Globe, Settings } from "lucide-react";
import { ComingSoon } from "@/components/app-shell/coming-soon";
import { PageHeader } from "@/components/app-shell/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getCurrentUser } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/time";
import { getTimeZone } from "@/lib/time.server";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage() {
  return (
    <>
      <PageHeader title="Settings" description="Your account and study preferences." />
      <div className="flex flex-col gap-6">
        <Card className="rounded-2xl">
          <CardHeader>
            <div className="flex items-start gap-4">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-foreground">
                <Globe className="size-5" aria-hidden />
              </span>
              <div className="flex flex-col gap-1.5">
                <CardTitle className="text-lg">Account &amp; timezone</CardTitle>
                <CardDescription>
                  All dates and times in StudyFlow are shown in your local timezone, detected from this browser.
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <Suspense fallback={<Skeleton className="h-20 w-full" />}>
              <AccountDetails />
            </Suspense>
          </CardContent>
        </Card>

        <ComingSoon
          icon={Settings}
          title="Study preferences"
          description="Tell StudyFlow when and how you like to study."
          planned={[
            "Save your timezone to your profile",
            "Set your available study hours for each day of the week",
            "Choose session length, breaks and how much buffer time to keep free",
          ]}
        />
      </div>
    </>
  );
}

async function AccountDetails() {
  const [user, timeZone] = await Promise.all([getCurrentUser(), getTimeZone()]);
  // "Now" must be read at request time, not captured in a prerender.
  await io();

  return (
    <dl className="grid gap-4 text-sm sm:grid-cols-3">
      <div>
        <dt className="text-muted-foreground">Email</dt>
        <dd className="mt-1 truncate font-medium">{user?.email}</dd>
      </div>
      <div>
        <dt className="text-muted-foreground">Detected timezone</dt>
        <dd className="mt-1 font-medium">{timeZone}</dd>
      </div>
      <div>
        <dt className="text-muted-foreground">Your local time</dt>
        <dd className="mt-1 font-medium">{formatDateTime(new Date(), timeZone)}</dd>
      </div>
    </dl>
  );
}
