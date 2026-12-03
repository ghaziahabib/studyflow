"use client";

import { useState } from "react";
import Link from "next/link";
import { CalendarDays, Check, ChevronLeft, ChevronRight, Lock, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { GeneratePlanButton } from "@/components/plan/generate-plan-button";
import { CantStudyTodayButton } from "@/components/plan/reschedule";
import { SessionQuickActions } from "@/components/tracking/session-quick-actions";
import { isAllDay, minutesOfDay } from "@/lib/clock";
import { formatCalendarDate } from "@/lib/dates";
import type { BlockedEvent, StudySession, Subject, Task } from "@/lib/db/types";
import { formatMinutes } from "@/lib/duration";
import { hasStarted } from "@/lib/plan/engine-input";
import { blockedOn, sessionsOn, timetableHref, type TimetableView as View } from "@/lib/plan/timetable";
import { cn } from "@/lib/utils";
import { SessionDialog } from "./session-dialog";
import { BlockedBlock, SessionCard } from "./timetable-items";

export type ViewLinks = { week: string; day: string; history: string };
type Links = ViewLinks & { prev: string; next: string; today: string };

type DialogState = { session?: StudySession; date: string } | null;

export function TimetableView({
  view,
  days,
  today,
  nowTime,
  sessions,
  blocked,
  tasks,
  subjects,
  links,
  isCurrentPeriod,
}: {
  view: Exclude<View, "history">;
  /** The dates shown: 7 (Monday first) for the week view, 1 for the day view. */
  days: string[];
  today: string;
  /** Current local time: sessions that have started get Done / Partly / Missed actions. */
  nowTime: string;
  sessions: StudySession[];
  blocked: BlockedEvent[];
  tasks: Task[];
  subjects: Subject[];
  links: Links;
  isCurrentPeriod: boolean;
}) {
  const [dialog, setDialog] = useState<DialogState>(null);
  const taskById = new Map(tasks.map((t) => [t.id, t]));
  const subjectById = new Map(subjects.map((s) => [s.id, s]));

  const label =
    view === "day"
      ? formatCalendarDate(days[0])
      : `${formatCalendarDate(days[0], { year: false })} – ${formatCalendarDate(days[6])}`;
  const studyMinutes = sessions.filter((s) => s.status !== "missed").reduce((sum, s) => sum + s.duration_minutes, 0);
  const addDate = days.includes(today) ? today : days[0];

  const renderDay = (date: string, size: "compact" | "comfortable") => {
    const items = dayItems(date, sessions, blocked);
    if (items.length === 0) {
      return <p className={cn("text-muted-foreground", size === "compact" ? "px-1 text-xs" : "text-sm")}>Nothing planned</p>;
    }
    return (
      <ul className="flex flex-col gap-1.5">
        {items.map((item) =>
          item.kind === "blocked" ? (
            <li key={`b-${item.event.id}`}>
              <BlockedBlock event={item.event} size={size} />
            </li>
          ) : (
            <li key={item.session.id}>
              <SessionCard
                session={item.session}
                task={taskById.get(item.session.task_id)}
                subject={subjectById.get(item.session.subject_id)}
                onSelect={() => setDialog({ session: item.session, date })}
                size={size}
                actions={
                  hasStarted(item.session, today, nowTime) ? (
                    <SessionQuickActions
                      session={item.session}
                      taskTitle={taskById.get(item.session.task_id)?.title ?? "this session"}
                      size={size}
                    />
                  ) : undefined
                }
              />
            </li>
          ),
        )}
      </ul>
    );
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <Button asChild variant="outline" size="icon" aria-label={view === "day" ? "Previous day" : "Previous week"}>
            <Link href={links.prev}>
              <ChevronLeft aria-hidden />
            </Link>
          </Button>
          <Button asChild variant="outline">
            <Link href={links.today} aria-current={isCurrentPeriod ? "date" : undefined}>
              Today
            </Link>
          </Button>
          <Button asChild variant="outline" size="icon" aria-label={view === "day" ? "Next day" : "Next week"}>
            <Link href={links.next}>
              <ChevronRight aria-hidden />
            </Link>
          </Button>
        </div>
        <div className="min-w-0">
          <p className="font-semibold">{label}</p>
          <p className="text-xs text-muted-foreground">{formatMinutes(studyMinutes)} of study planned</p>
        </div>

        <div className="ml-auto flex flex-wrap items-center gap-2">
          <ViewSwitcher view={view} links={links} />
          <Button variant="outline" onClick={() => setDialog({ date: addDate })}>
            <Plus aria-hidden /> Add session
          </Button>
          <CantStudyTodayButton />
          <GeneratePlanButton />
        </div>
      </div>

      {sessions.length === 0 && (
        <div className="flex flex-col items-start gap-1 rounded-2xl border border-dashed bg-card/50 p-4 text-sm sm:flex-row sm:items-center sm:gap-3">
          <CalendarDays className="size-4 text-muted-foreground" aria-hidden />
          <p className="text-muted-foreground">
            No study sessions {view === "day" ? "on this day" : "this week"}. Use <strong>Generate my plan</strong> to
            build one from your tasks, or add a session yourself.
          </p>
        </div>
      )}

      {view === "week" ? (
        <>
          {/* Desktop: seven columns, Monday first */}
          <div className="hidden gap-2 md:grid md:grid-cols-7">
            {days.map((date) => (
              <section key={date} aria-label={formatCalendarDate(date)} className="flex min-w-0 flex-col gap-2">
                <DayHeading date={date} today={today} href={timetableHref("day", date, today)} />
                {renderDay(date, "compact")}
              </section>
            ))}
          </div>
          {/* Mobile: an agenda list */}
          <div className="flex flex-col gap-5 md:hidden">
            {days.map((date) => (
              <section key={date} aria-label={formatCalendarDate(date)} className="flex flex-col gap-2">
                <DayHeading date={date} today={today} href={timetableHref("day", date, today)} wide />
                {renderDay(date, "comfortable")}
              </section>
            ))}
          </div>
        </>
      ) : (
        <section aria-label={formatCalendarDate(days[0])} className="max-w-2xl">
          {renderDay(days[0], "comfortable")}
        </section>
      )}

      <Legend />

      {dialog && (
        <SessionDialog
          key={dialog.session?.id ?? `new-${dialog.date}`}
          session={dialog.session}
          defaultDate={dialog.date}
          tasks={tasks}
          subjects={subjects}
          sessions={sessions}
          blocked={blocked}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
}

type DayItem = { kind: "blocked"; start: number; event: BlockedEvent } | { kind: "session"; start: number; session: StudySession };

/** Sessions and blocked time for one day, in time order (all-day blocks first). */
function dayItems(date: string, sessions: StudySession[], blocked: BlockedEvent[]): DayItem[] {
  const items: DayItem[] = [
    ...blockedOn(date, blocked).map((event) => ({
      kind: "blocked" as const,
      start: isAllDay(event.start_time, event.end_time) ? -1 : minutesOfDay(event.start_time),
      event,
    })),
    ...sessionsOn(date, sessions).map((session) => ({
      kind: "session" as const,
      start: minutesOfDay(session.start_time),
      session,
    })),
  ];
  // Stable sort keeps blocked-before-session on equal start times.
  return items.sort((a, b) => a.start - b.start);
}

function DayHeading({ date, today, href, wide = false }: { date: string; today: string; href: string; wide?: boolean }) {
  const isToday = date === today;
  const [weekday, dayMonth] = formatCalendarDate(date, { year: false }).split(", ");
  return (
    <Link
      href={href}
      className={cn(
        "flex items-baseline gap-1.5 rounded-lg px-2 py-1.5 text-sm transition-colors hover:bg-muted",
        isToday && "bg-primary/10 text-primary hover:bg-primary/15",
        wide ? "justify-between" : "flex-col gap-0",
      )}
      aria-current={isToday ? "date" : undefined}
    >
      <span className="font-semibold">{weekday}</span>
      <span className={cn("text-xs", !isToday && "text-muted-foreground")}>
        {dayMonth}
        {isToday && " · Today"}
      </span>
    </Link>
  );
}

/** Week / Day / History tabs (links, so each view has its own URL). */
export function ViewSwitcher({ view, links }: { view: View; links: ViewLinks }) {
  return (
    <div className="inline-flex rounded-lg border p-0.5" role="group" aria-label="View">
      <ViewLink href={links.week} active={view === "week"}>
        Week
      </ViewLink>
      <ViewLink href={links.day} active={view === "day"}>
        Day
      </ViewLink>
      <ViewLink href={links.history} active={view === "history"}>
        History
      </ViewLink>
    </div>
  );
}

function ViewLink({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "rounded-md px-3 py-1 text-sm font-medium transition-colors",
        active ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
      )}
    >
      {children}
    </Link>
  );
}

function Legend() {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground" aria-label="Legend">
      <li>
        <span className="rounded bg-primary/10 px-1 text-[10px] font-medium text-primary">Auto</span> planned by StudyFlow
      </li>
      <li>
        <span className="rounded bg-muted px-1 text-[10px] font-medium">Manual</span> added by you
      </li>
      <li className="flex items-center gap-1">
        <Lock className="size-3" aria-hidden /> fixed: never moved by re-planning
      </li>
      <li className="flex items-center gap-1">
        <Check className="size-3 text-emerald-600" aria-hidden /> faded: done
      </li>
      <li>
        <span className="inline-block size-2.5 rounded-sm ring-1 ring-destructive" /> red outline: missed
      </li>
      <li>
        <span className="inline-block size-2.5 rounded-sm bg-[linear-gradient(90deg,var(--color-primary)_50%,transparent_50%)] ring-1 ring-border" />{" "}
        half-filled: partly done
      </li>
      <li>
        <span className="inline-block size-2.5 rounded-sm border border-dashed bg-muted" /> grey: blocked time
      </li>
    </ul>
  );
}
