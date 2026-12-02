import { Suspense } from "react";
import type { Metadata } from "next";
import { io } from "next/cache";
import { CalendarOff, Clock, Gauge, UserRound } from "lucide-react";
import { PageHeader } from "@/components/app-shell/page-header";
import { AvailabilityEditor } from "@/components/settings/availability-editor";
import { BlockedEvents } from "@/components/settings/blocked-events";
import { ProfileForm } from "@/components/settings/profile-form";
import { StudyLimitsForm } from "@/components/settings/study-limits-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { todayInTimeZone } from "@/lib/dates";
import { getAvailability, getBlockedEvents, getCurrentUser, getProfile } from "@/lib/db/queries";
import { formatDateTime } from "@/lib/time";
import { getBrowserTimeZone, getTimeZone } from "@/lib/time.server";
import { listTimeZones } from "@/lib/time-zones";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage() {
  return (
    <>
      <PageHeader title="Settings" description="Your profile, study limits and weekly schedule." />
      <Suspense fallback={<SettingsSkeleton />}>
        <SettingsData />
      </Suspense>
    </>
  );
}

async function SettingsData() {
  const [user, profile, slots, events, timeZone, browserTimeZone] = await Promise.all([
    getCurrentUser(),
    getProfile(),
    getAvailability(),
    getBlockedEvents(),
    getTimeZone(),
    getBrowserTimeZone(),
  ]);
  // "Now" must be read at request time, never captured in a prerender.
  await io();
  const now = new Date();

  return (
    <Tabs defaultValue="profile" className="gap-6">
      <TabsList className="w-full justify-start overflow-x-auto sm:w-auto">
        <TabsTrigger value="profile">
          <UserRound aria-hidden /> Profile
        </TabsTrigger>
        <TabsTrigger value="limits">
          <Gauge aria-hidden /> Study limits
        </TabsTrigger>
        <TabsTrigger value="availability">
          <Clock aria-hidden /> Availability
        </TabsTrigger>
        <TabsTrigger value="blocked">
          <CalendarOff aria-hidden /> Blocked time
        </TabsTrigger>
      </TabsList>

      <TabsContent value="profile">
        <Section title="Profile" description={`Signed in as ${user?.email}. Your local time is ${formatDateTime(now, timeZone)}.`}>
          <ProfileForm
            profile={profile}
            timeZones={listTimeZones()}
            fallbackTimeZone={browserTimeZone ?? "UTC"}
          />
        </Section>
      </TabsContent>

      <TabsContent value="limits">
        <Section
          title="Study limits"
          description="How much StudyFlow may plan for you, and how much room to leave for surprises."
        >
          <StudyLimitsForm profile={profile} />
        </Section>
      </TabsContent>

      <TabsContent value="availability">
        <Section
          title="Weekly availability"
          description="The times you're usually free to study. Sessions are only planned inside these slots."
        >
          <AvailabilityEditor slots={slots} restDays={profile?.rest_days ?? []} />
        </Section>
      </TabsContent>

      <TabsContent value="blocked">
        <Section
          title="Blocked time"
          description="Commitments that are never schedulable: school, tuition, sport, family events."
        >
          <BlockedEvents events={events} today={todayInTimeZone(timeZone, now)} />
        </Section>
      </TabsContent>
    </Tabs>
  );
}

function Section({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
  return (
    <Card className="rounded-2xl">
      <CardHeader>
        <CardTitle className="text-lg">{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

function SettingsSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Loading settings">
      <Skeleton className="h-9 w-full max-w-md" />
      <Skeleton className="h-80 rounded-2xl" />
    </div>
  );
}
