import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { io } from "next/cache";
import { CalendarDays, LayoutDashboard } from "lucide-react";
import { ComingSoon } from "@/components/app-shell/coming-soon";
import { PageHeader } from "@/components/app-shell/page-header";
import { GeneratePlanButton } from "@/components/plan/generate-plan-button";
import { AdjustPlanBanner, CantStudyTodayButton } from "@/components/plan/reschedule";
import { DidYouDoThese } from "@/components/tracking/did-you-do-these";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { nowInTimeZone } from "@/lib/dates";
import { getPlanData } from "@/lib/db/queries";
import { sessionsToMark, toPlanInput } from "@/lib/plan/engine-input";
import { adjustmentSummary, findAdjustments } from "@/lib/plan/reschedule-view";
import { getTimeZone } from "@/lib/time.server";

export const metadata: Metadata = { title: "Dashboard" };

export default function DashboardPage() {
  return (
    <>
      <PageHeader title="Dashboard" description="Your study week at a glance." />
      <div className="flex flex-col gap-6">
        <Suspense fallback={<Skeleton className="h-24 rounded-2xl" />}>
          <NeedsAttention />
        </Suspense>

        <section className="flex flex-col gap-4 rounded-2xl border bg-card p-5 sm:flex-row sm:items-center">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-foreground">
            <CalendarDays className="size-5" aria-hidden />
          </span>
          <div className="flex-1">
            <h2 className="font-semibold">Plan your next two weeks</h2>
            <p className="text-sm text-muted-foreground">
              StudyFlow puts your most urgent work first, splits big tasks into sessions and keeps buffer time free.
              You review the plan before anything is saved.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline">
              <Link href="/app/timetable">View timetable</Link>
            </Button>
            <CantStudyTodayButton />
            <GeneratePlanButton goToTimetable />
          </div>
        </section>

        <ComingSoon
          icon={LayoutDashboard}
          title="Progress"
          description="A single view of what to study today and how your plan is going."
          planned={[
            "See today's sessions and what's due next",
            "Track hours studied and sessions completed vs missed",
            "Follow progress per subject with charts",
          ]}
        />
      </div>
    </>
  );
}

/** The "plan needs adjusting" banner and the "Did you do these?" tray. Reads the session, so it streams in. */
async function NeedsAttention() {
  const timeZone = await getTimeZone();
  await io(); // "now" must be read at request time
  const now = nowInTimeZone(timeZone);
  const data = await getPlanData(now.date);
  const summary = adjustmentSummary(findAdjustments(data, toPlanInput(data, now.date, now.time)));
  const toMark = sessionsToMark(data, now.date, now.time);
  if (!summary && toMark.length === 0) return null;
  return (
    <div className="flex flex-col gap-4">
      {summary && <AdjustPlanBanner summary={summary} />}
      <DidYouDoThese sessions={toMark} tasks={data.tasks} subjects={data.subjects} />
    </div>
  );
}
