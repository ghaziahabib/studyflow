"use client";

import { useState } from "react";
import { ClockFading as HistoryIcon } from "lucide-react";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { EmptyState } from "@/components/empty-state";
import { SessionQuickActions } from "@/components/tracking/session-quick-actions";
import { toHHMM } from "@/lib/clock";
import { formatCalendarDate } from "@/lib/dates";
import type { StudySession, Subject, Task } from "@/lib/db/types";
import { formatMinutes } from "@/lib/duration";
import { SESSION_STATUS_LABELS } from "@/lib/labels";
import { endTime, type HistoryStatus } from "@/lib/plan/timetable";
import { cn } from "@/lib/utils";
import { ViewSwitcher, type ViewLinks } from "./timetable-view";

const STATUS_FILTERS: { value: HistoryStatus; label: string }[] = [
  { value: "all", label: "All statuses" },
  { value: "completed", label: "Done" },
  { value: "partial", label: "Partly done" },
  { value: "missed", label: "Missed" },
  { value: "planned", label: "Not marked yet" },
];

const STATUS_STYLE: Record<StudySession["status"], string> = {
  completed: "bg-emerald-50 text-emerald-700",
  partial: "bg-amber-50 text-amber-700",
  missed: "bg-red-50 text-destructive",
  planned: "bg-muted text-muted-foreground",
};

/** Minutes a session actually counted: null while it isn't marked. */
function actualMinutes(s: StudySession): number | null {
  if (s.status === "planned") return null;
  if (s.status === "missed") return 0;
  return s.actual_minutes ?? s.duration_minutes;
}

/** Past sessions, newest first, filterable by subject and status. */
export function HistoryView({
  sessions,
  tasks,
  subjects,
  initialStatus,
  links,
}: {
  /** Sessions that have started, newest first. */
  sessions: StudySession[];
  tasks: Task[];
  subjects: Subject[];
  initialStatus: HistoryStatus;
  links: ViewLinks;
}) {
  const [subjectId, setSubjectId] = useState("all");
  const [status, setStatus] = useState<HistoryStatus>(initialStatus);
  const taskById = new Map(tasks.map((t) => [t.id, t]));
  const subjectById = new Map(subjects.map((s) => [s.id, s]));

  const rows = sessions.filter(
    (s) => (subjectId === "all" || s.subject_id === subjectId) && (status === "all" || s.status === status),
  );
  const planned = rows.reduce((sum, s) => sum + s.duration_minutes, 0);
  const actual = rows.reduce((sum, s) => sum + (actualMinutes(s) ?? 0), 0);
  const marked = rows.filter((s) => s.status !== "planned");
  const markedPlanned = marked.reduce((sum, s) => sum + s.duration_minutes, 0);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end gap-3">
        <ViewSwitcher view="history" links={links} />
        <div className="ml-auto flex flex-wrap gap-3">
          <div className="flex flex-col gap-1">
            <Label htmlFor="history-subject" className="text-xs">
              Subject
            </Label>
            <NativeSelect id="history-subject" value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
              <NativeSelectOption value="all">All subjects</NativeSelectOption>
              {subjects.map((s) => (
                <NativeSelectOption key={s.id} value={s.id}>
                  {s.name}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="history-status" className="text-xs">
              Status
            </Label>
            <NativeSelect
              id="history-status"
              value={status}
              onChange={(e) => setStatus(e.target.value as HistoryStatus)}
            >
              {STATUS_FILTERS.map((f) => (
                <NativeSelectOption key={f.value} value={f.value}>
                  {f.label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
        </div>
      </div>

      {rows.length === 0 ? (
        <EmptyState
          icon={HistoryIcon}
          title={sessions.length === 0 ? "No past sessions yet" : "Nothing matches these filters"}
          description={
            sessions.length === 0
              ? "Sessions show up here once their time has come, with what you planned and what you actually did."
              : "Try a different subject or status."
          }
        />
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="Sessions" value={String(rows.length)} />
            <Stat label="Planned" value={formatMinutes(planned)} />
            <Stat label="Actually studied" value={formatMinutes(actual)} />
            <Stat
              label="Of marked sessions"
              value={markedPlanned > 0 ? `${Math.round((actual / markedPlanned) * 100)}%` : "–"}
              hint="actual vs planned"
            />
          </dl>

          {/* relative: keeps the sr-only header inside the scroll box on phones */}
          <div className="relative overflow-x-auto rounded-2xl border bg-card">
            <table className="w-full min-w-[720px] text-sm">
              <thead className="border-b text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Date</th>
                  <th className="px-2 py-2.5 font-medium">Time</th>
                  <th className="px-2 py-2.5 font-medium">Task</th>
                  <th className="px-2 py-2.5 text-right font-medium">Planned</th>
                  <th className="px-2 py-2.5 text-right font-medium">Actual</th>
                  <th className="px-2 py-2.5 font-medium">Status</th>
                  <th className="px-4 py-2.5 font-medium">
                    <span className="sr-only">Mark</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {rows.map((s) => {
                  const task = taskById.get(s.task_id);
                  const subject = subjectById.get(s.subject_id);
                  const start = toHHMM(s.start_time);
                  const done = actualMinutes(s);
                  return (
                    <tr key={s.id} className="align-middle">
                      <td className="px-4 py-2.5 whitespace-nowrap">{formatCalendarDate(s.date)}</td>
                      <td className="px-2 py-2.5 whitespace-nowrap tabular-nums">
                        {start}–{endTime(start, s.duration_minutes)}
                      </td>
                      <td className="max-w-64 px-2 py-2.5">
                        <span className="flex items-center gap-2">
                          <span
                            className="size-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: subject?.colour ?? "#64748b" }}
                            aria-hidden
                          />
                          <span className="min-w-0">
                            <span className="block truncate font-medium">{task?.title ?? "Task"}</span>
                            <span className="block truncate text-xs text-muted-foreground">
                              {subject?.name ?? "Subject"}
                              {s.source === "manual" ? " · manual" : ""}
                            </span>
                          </span>
                        </span>
                      </td>
                      <td className="px-2 py-2.5 text-right tabular-nums">{formatMinutes(s.duration_minutes)}</td>
                      <td className="px-2 py-2.5 text-right tabular-nums">
                        {done === null ? <span className="text-muted-foreground">–</span> : formatMinutes(done)}
                      </td>
                      <td className="px-2 py-2.5">
                        <span className={cn("rounded-md px-1.5 py-0.5 text-xs font-medium", STATUS_STYLE[s.status])}>
                          {s.status === "planned" ? "Not marked" : SESSION_STATUS_LABELS[s.status]}
                        </span>
                      </td>
                      <td className="px-4 py-2.5">
                        <SessionQuickActions session={s} taskTitle={task?.title ?? "this session"} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl border bg-card p-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-lg font-semibold tabular-nums">{value}</dd>
      {hint && <dd className="text-[11px] text-muted-foreground">{hint}</dd>}
    </div>
  );
}
