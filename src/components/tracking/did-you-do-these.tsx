import Link from "next/link";
import { CircleHelp } from "lucide-react";
import { toHHMM } from "@/lib/clock";
import { formatCalendarDate } from "@/lib/dates";
import type { StudySession, Subject, Task } from "@/lib/db/types";
import { formatMinutes } from "@/lib/duration";
import { endTime } from "@/lib/plan/timetable";
import { SessionQuickActions } from "./session-quick-actions";

const SHOWN = 8;

/**
 * Sessions that have ended but are still marked "planned". They are never
 * marked missed automatically: the student says what happened.
 */
export function DidYouDoThese({
  sessions,
  tasks,
  subjects,
}: {
  sessions: StudySession[];
  tasks: Task[];
  subjects: Subject[];
}) {
  if (sessions.length === 0) return null;
  const taskById = new Map(tasks.map((t) => [t.id, t]));
  const subjectById = new Map(subjects.map((s) => [s.id, s]));
  const shown = sessions.slice(0, SHOWN);

  return (
    <section aria-labelledby="tray-heading" className="rounded-2xl border bg-card p-5">
      <div className="flex items-start gap-3">
        <CircleHelp className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
        <div>
          <h2 id="tray-heading" className="font-semibold">
            Did you do these?
          </h2>
          <p className="text-sm text-muted-foreground">
            Mark each one so StudyFlow knows what&apos;s left. Missed work can then be fitted back into your plan.
          </p>
        </div>
      </div>
      <ul className="mt-4 flex flex-col divide-y">
        {shown.map((s) => {
          const task = taskById.get(s.task_id);
          const subject = subjectById.get(s.subject_id);
          const start = toHHMM(s.start_time);
          return (
            <li key={s.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center">
              <div className="flex min-w-0 flex-1 items-start gap-2">
                <span
                  className="mt-1.5 size-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: subject?.colour ?? "#64748b" }}
                  aria-hidden
                />
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{task?.title ?? "Task"}</p>
                  <p className="text-xs text-muted-foreground tabular-nums">
                    {formatCalendarDate(s.date, { year: false })} · {start}–{endTime(start, s.duration_minutes)} ·{" "}
                    {formatMinutes(s.duration_minutes)} · {subject?.name ?? "Subject"}
                  </p>
                </div>
              </div>
              <SessionQuickActions session={s} taskTitle={task?.title ?? "this session"} size="comfortable" />
            </li>
          );
        })}
      </ul>
      {sessions.length > SHOWN && (
        <p className="mt-2 text-sm">
          <Link
            href="/app/timetable?view=history&status=planned"
            className="font-medium text-primary underline-offset-4 hover:underline"
          >
            {sessions.length - SHOWN} more to mark in History
          </Link>
        </p>
      )}
    </section>
  );
}
