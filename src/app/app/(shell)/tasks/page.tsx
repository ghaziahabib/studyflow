import { Suspense } from "react";
import type { Metadata } from "next";
import { io } from "next/cache";
import { PageHeader } from "@/components/app-shell/page-header";
import { TasksView } from "@/components/tasks/tasks-view";
import { Skeleton } from "@/components/ui/skeleton";
import { todayInTimeZone } from "@/lib/dates";
import { getProfile, getSubjects, getTasks } from "@/lib/db/queries";
import { getTimeZone } from "@/lib/time.server";

export const metadata: Metadata = { title: "Tasks & Subjects" };

export default function TasksPage() {
  return (
    <>
      <PageHeader
        title="Tasks & Subjects"
        description="Your subjects, exams and everything you need to get done."
      />
      <Suspense fallback={<TasksSkeleton />}>
        <TasksData />
      </Suspense>
    </>
  );
}

async function TasksData() {
  const [subjects, tasks, profile, timeZone] = await Promise.all([
    getSubjects(),
    getTasks(),
    getProfile(),
    getTimeZone(),
  ]);
  // "Today" must be read at request time, never captured in a prerender.
  await io();
  const today = todayInTimeZone(timeZone);
  return <TasksView subjects={subjects} tasks={tasks} today={today} defaultLevel={profile?.level ?? null} />;
}

function TasksSkeleton() {
  return (
    <div className="flex flex-col gap-10" aria-busy="true" aria-label="Loading tasks">
      <div className="flex flex-col gap-4">
        <Skeleton className="h-6 w-28" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-40 rounded-2xl" />
          ))}
        </div>
      </div>
      <div className="flex flex-col gap-4">
        <Skeleton className="h-6 w-20" />
        <Skeleton className="h-56 rounded-2xl" />
      </div>
    </div>
  );
}
