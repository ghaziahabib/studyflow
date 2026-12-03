import Link from "next/link";
import { Info, TriangleExclamationPoint } from "lucide-react";
import { Progress } from "@/components/ui/progress";
import { formatCalendarDate } from "@/lib/dates";
import { formatMinutes } from "@/lib/duration";
import { TASK_TYPE_LABELS } from "@/lib/labels";
import type { PlanPreview as Preview, PreviewProblem } from "@/lib/plan/preview";
import { WhyThisPlan } from "./why-this-plan";

/** The body of the "Generate my plan" dialog. Pure markup. */
export function PlanPreview({ preview }: { preview: Preview }) {
  const { stats } = preview;
  const usedShare = stats.minutesAvailable > 0 ? Math.min(100, (stats.minutesNeeded / stats.minutesAvailable) * 100) : 100;
  const bufferShare = stats.minutesFree > 0 ? Math.round((stats.minutesBuffer / stats.minutesFree) * 100) : 0;

  return (
    <div className="flex flex-col gap-6">
      {preview.notices.map((notice) => (
        <p key={notice} className="flex gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
          {notice}
        </p>
      ))}

      <section aria-label="Summary" className="flex flex-col gap-3">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat label="Study time available" value={formatMinutes(stats.minutesAvailable)} />
          <Stat label="Work to plan" value={formatMinutes(stats.minutesNeeded)} />
          <Stat label="Buffer kept free" value={formatMinutes(stats.minutesBuffer)} hint={`${bufferShare}% of free time`} />
          <Stat
            label="Sessions"
            value={String(preview.sessionCount)}
            hint={`on ${preview.days.length} day${preview.days.length === 1 ? "" : "s"}`}
          />
        </div>
        <div>
          <Progress value={usedShare} aria-label="Share of available study time this plan uses" />
          <p className="mt-1.5 text-xs text-muted-foreground">
            The work fills {Math.round(usedShare)}% of your available study time from{" "}
            {formatCalendarDate(stats.horizonStart, { year: false })} to {formatCalendarDate(stats.horizonEnd, { year: false })}.
          </p>
        </div>
        <p className="text-sm text-muted-foreground">
          {preview.replacing > 0
            ? `Saving replaces ${preview.replacing} planned session${preview.replacing === 1 ? "" : "s"} that haven't started yet.`
            : "Saving adds these sessions to your timetable."}{" "}
          {preview.keeping > 0 &&
            `Your ${preview.keeping} fixed or manual session${preview.keeping === 1 ? " stays" : "s stay"} exactly where ${preview.keeping === 1 ? "it is" : "they are"}. `}
          Completed and past sessions are never changed.
        </p>
      </section>

      <ProblemList problems={preview.problems} />

      {preview.days.length > 0 && (
        <section aria-labelledby="sessions-heading" className="flex flex-col gap-4">
          <h3 id="sessions-heading" className="font-semibold">
            Proposed sessions
          </h3>
          {preview.days.map((day) => (
            <div key={day.date}>
              <p className="mb-2 flex items-baseline justify-between text-sm font-medium">
                {formatCalendarDate(day.date, { year: false })}
                <span className="text-xs font-normal text-muted-foreground">{formatMinutes(day.minutes)}</span>
              </p>
              <ul className="flex flex-col gap-2">
                {day.sessions.map((s) => (
                  <li
                    key={`${s.taskId}-${s.start}`}
                    className="rounded-xl border bg-card p-3 text-sm"
                    style={{ borderLeft: `4px solid ${s.colour}` }}
                  >
                    <div className="flex flex-wrap items-baseline gap-x-2">
                      <span className="font-medium tabular-nums">
                        {s.start}–{s.end}
                      </span>
                      <span className="font-medium">{s.taskTitle}</span>
                      <span className="text-muted-foreground">
                        · {s.subjectName} · {TASK_TYPE_LABELS[s.taskType]} · {formatMinutes(s.durationMinutes)}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">{s.reason}</p>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      )}

      <WhyThisPlan rows={preview.priorities} />
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl border bg-card p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-lg font-semibold tabular-nums">{value}</p>
      {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** Work that can't fit before its deadline, with what to do about it. */
export function ProblemList({ problems, title }: { problems: PreviewProblem[]; title?: string }) {
  if (problems.length === 0) return null;
  return (
    <section aria-labelledby="problems-heading" className="rounded-2xl border border-destructive/40 bg-destructive/5 p-4">
      <h3 id="problems-heading" className="flex items-center gap-2 font-semibold text-destructive">
        <TriangleExclamationPoint className="size-4" aria-hidden />
        {title ?? `${problems.length === 1 ? "1 task can't" : `${problems.length} tasks can't`} be fully planned`}
      </h3>
      <ul className="mt-3 flex flex-col gap-3">
        {problems.map((p) => (
          <li key={p.taskId} className="flex gap-2 text-sm">
            <span className="mt-1.5 size-2.5 shrink-0 rounded-full" style={{ backgroundColor: p.colour }} aria-hidden />
            <div>
              <p className="font-medium">
                {p.title} <span className="font-normal text-muted-foreground">· {p.subjectName}</span>
              </p>
              <p className="text-muted-foreground">{p.reason}</p>
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-sm">
        To fix this:{" "}
        <Link href="/app/settings" className="font-medium text-primary underline-offset-4 hover:underline">
          add study time
        </Link>
        , or on{" "}
        <Link href="/app/tasks" className="font-medium text-primary underline-offset-4 hover:underline">
          Tasks
        </Link>{" "}
        move the deadline or lower the estimate.
      </p>
    </section>
  );
}
