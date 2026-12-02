import { Suspense } from "react";
import type { Metadata } from "next";
import { DatabaseSetupNeeded } from "@/components/app-shell/require-user";
import { OnboardingWizard } from "@/components/onboarding/onboarding-wizard";
import { Skeleton } from "@/components/ui/skeleton";
import { DatabaseNotReadyError, getAvailability, getProfile, getSubjects } from "@/lib/db/queries";
import { getBrowserTimeZone } from "@/lib/time.server";
import { listTimeZones } from "@/lib/time-zones";

export const metadata: Metadata = { title: "Set up StudyFlow" };

export default function OnboardingPage() {
  return (
    <>
      <div className="mb-8">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Welcome to StudyFlow</h1>
        <p className="mt-2 text-muted-foreground">
          Three quick steps so your plan fits your life. You can change everything later in Settings.
        </p>
      </div>
      <Suspense fallback={<Skeleton className="h-96 rounded-2xl" />}>
        <OnboardingData />
      </Suspense>
    </>
  );
}

async function OnboardingData() {
  let data;
  try {
    data = await Promise.all([getProfile(), getSubjects(), getAvailability(), getBrowserTimeZone()]);
  } catch (error) {
    if (error instanceof DatabaseNotReadyError) return <DatabaseSetupNeeded />;
    throw error;
  }
  const [profile, subjects, slots, browserTimeZone] = data;
  return (
    <OnboardingWizard
      profile={profile}
      subjects={subjects}
      slots={slots}
      timeZones={listTimeZones()}
      fallbackTimeZone={browserTimeZone ?? "UTC"}
    />
  );
}
