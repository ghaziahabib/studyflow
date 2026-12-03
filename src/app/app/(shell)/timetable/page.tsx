import { Suspense } from "react";
import type { Metadata } from "next";
import { io } from "next/cache";
import { PageHeader } from "@/components/app-shell/page-header";
import { AdjustPlanBanner } from "@/components/plan/reschedule";
import { WhyThisPlan } from "@/components/plan/why-this-plan";
import { HistoryView } from "@/components/timetable/history-view";
import { TimetableView } from "@/components/timetable/timetable-view";
import { Skeleton } from "@/components/ui/skeleton";
import { addDays, nowInTimeZone } from "@/lib/dates";
import { getPastSessions, getPlanData, getSessionsBetween } from "@/lib/db/queries";
import { hasStarted, toPlanInput } from "@/lib/plan/engine-input";
import { priorityRows } from "@/lib/plan/preview";
import { adjustmentSummary, findAdjustments } from "@/lib/plan/reschedule-view";
import { parseTimetableParams, timetableHref, weekDates, weekStart } from "@/lib/plan/timetable";
import { generatePlan } from "@/lib/scheduler";
import { getTimeZone } from "@/lib/time.server";

export const metadata: Metadata = { title: "Timetable" };

export default function TimetablePage({ searchParams }: PageProps<"/app/timetable">) {
  return (
    <>
      <PageHeader title="Timetable" description="Your study plan, built around your week." />
      <Suspense fallback={<TimetableSkeleton />}>
        <TimetableData searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function TimetableData({ searchParams }: { searchParams: PageProps<"/app/timetable">["searchParams"] }) {
  const [params, timeZone] = await Promise.all([searchParams, getTimeZone()]);
  // "Now" must be read at request time, never captured in a prerender.
  await io();
  const now = nowInTimeZone(timeZone);
  const today = now.date;
  const { view, date, status } = parseTimetableParams(params, today);

  if (view === "history") {
    const [past, planData] = await Promise.all([getPastSessions(today), getPlanData(today)]);
    return (
      <HistoryView
        sessions={past.filter((s) => hasStarted(s, today, now.time))}
        tasks={planData.tasks}
        subjects={planData.subjects}
        initialStatus={status}
        links={{
          week: timetableHref("week", today, today),
          day: timetableHref("day", today, today),
          history: timetableHref("history", today, today),
        }}
      />
    );
  }

  const days = view === "day" ? [date] : weekDates(weekStart(date));
  const [sessions, planData] = await Promise.all([
    getSessionsBetween(days[0], days[days.length - 1]),
    getPlanData(today),
  ]);

  // The engine is pure and fast, so the banner check and "Why this plan?"
  // scores are simply recomputed from the current data on each visit.
  const input = toPlanInput(planData, today, now.time);
  const summary = adjustmentSummary(findAdjustments(planData, input));
  const priorities = priorityRows(generatePlan(input).priorities, planData);

  const step = view === "day" ? 1 : 7;
  const links = {
    prev: timetableHref(view, addDays(date, -step), today),
    next: timetableHref(view, addDays(date, step), today),
    today: timetableHref(view, today, today),
    week: timetableHref("week", date, today),
    day: timetableHref("day", view === "day" ? date : days.includes(today) ? today : days[0], today),
    history: timetableHref("history", date, today),
  };

  return (
    <div className="flex flex-col gap-8">
      {summary && <AdjustPlanBanner summary={summary} />}
      <TimetableView
        view={view}
        days={days}
        today={today}
        nowTime={now.time}
        sessions={sessions}
        blocked={planData.blocked}
        tasks={planData.tasks}
        subjects={planData.subjects}
        links={links}
        isCurrentPeriod={days.includes(today)}
      />
      <WhyThisPlan rows={priorities} />
    </div>
  );
}

function TimetableSkeleton() {
  return (
    <div className="flex flex-col gap-5" aria-busy="true" aria-label="Loading timetable">
      <div className="flex gap-2">
        <Skeleton className="h-9 w-40" />
        <Skeleton className="ml-auto h-9 w-72" />
      </div>
      <div className="grid gap-2 md:grid-cols-7">
        {Array.from({ length: 7 }, (_, i) => (
          <Skeleton key={i} className="h-48 rounded-lg" />
        ))}
      </div>
    </div>
  );
}
