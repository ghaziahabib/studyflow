import type { Metadata } from "next";
import Link from "next/link";
import { CalendarDays, LayoutDashboard } from "lucide-react";
import { ComingSoon } from "@/components/app-shell/coming-soon";
import { PageHeader } from "@/components/app-shell/page-header";
import { GeneratePlanButton } from "@/components/plan/generate-plan-button";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Dashboard" };

export default function DashboardPage() {
  return (
    <>
      <PageHeader title="Dashboard" description="Your study week at a glance." />
      <div className="flex flex-col gap-6">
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
