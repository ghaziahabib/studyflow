/**
 * Database rows -> scheduler input. The scheduler has its own camelCase types
 * and knows nothing about the database; this is the only place the two meet.
 * Pure, unit-tested.
 */
import { minutesOfDay, toHHMM } from "@/lib/clock";
import type { AvailabilitySlot, BlockedEvent, PastPaper, Profile, StudySession, Subject, Task } from "@/lib/db/types";
import type { PlanInput } from "@/lib/scheduler";

/** Everything the planner reads for one student. */
export type PlanData = {
  profile: Profile | null;
  subjects: Subject[];
  tasks: Task[];
  availability: AvailabilitySlot[];
  blocked: BlockedEvent[];
  /** Sessions from today onwards. */
  sessions: StudySession[];
  /** Earlier sessions still marked planned (not yet marked done or missed). */
  pastPlanned: StudySession[];
  /** Missed or partial sessions whose unfinished work hasn't been rescheduled yet. */
  unhandled: StudySession[];
  pastPapers: Pick<PastPaper, "subject_id" | "marks" | "total_marks">[];
};

/** Same defaults as the profiles table, for a profile that is somehow missing. */
const DEFAULT_LIMITS = { max_daily_minutes: 180, session_minutes: 45, break_minutes: 10, buffer_percent: 15 };

/** Average percentage per subject over papers with both marks and a total. */
export function pastPaperAverages(papers: PlanData["pastPapers"]): Map<string, number> {
  const sums = new Map<string, { total: number; count: number }>();
  for (const p of papers) {
    if (p.marks === null || p.total_marks === null || p.total_marks <= 0) continue;
    const s = sums.get(p.subject_id) ?? { total: 0, count: 0 };
    s.total += (p.marks / p.total_marks) * 100;
    s.count += 1;
    sums.set(p.subject_id, s);
  }
  return new Map([...sums].map(([id, s]) => [id, Math.round((s.total / s.count) * 10) / 10]));
}

/** True once a session's start time has passed (in the student's timezone). */
export function hasStarted(s: Pick<StudySession, "date" | "start_time">, today: string, nowTime?: string): boolean {
  if (s.date !== today) return s.date < today;
  return nowTime !== undefined && minutesOfDay(s.start_time) <= minutesOfDay(nowTime);
}

/** True once a session has finished. */
export function hasEnded(
  s: Pick<StudySession, "date" | "start_time" | "duration_minutes">,
  today: string,
  nowTime?: string,
): boolean {
  if (s.date !== today) return s.date < today;
  return nowTime !== undefined && minutesOfDay(s.start_time) + s.duration_minutes <= minutesOfDay(nowTime);
}

/**
 * Sessions that have started but are still marked "planned". We never assume
 * these were missed: until the student says otherwise, their minutes count as
 * done, so the planner doesn't schedule the same work twice. (Fixed and manual
 * sessions from today are already counted by the scheduler as kept sessions.)
 */
export function unmarkedSessions(data: Pick<PlanData, "sessions" | "pastPlanned">, today: string, nowTime?: string) {
  const byId = new Map([...data.pastPlanned, ...data.sessions].map((s) => [s.id, s]));
  return [...byId.values()].filter((s) => {
    if (s.status !== "planned") return false;
    if (s.date !== today) return s.date < today;
    // Today: strictly before now, matching the scheduler, which still treats a
    // session starting this very minute as flexible.
    return (
      nowTime !== undefined &&
      minutesOfDay(s.start_time) < minutesOfDay(nowTime) &&
      !s.is_fixed &&
      s.source !== "manual"
    );
  });
}

/** Sessions that have ended but are still marked planned ("Did you do these?"), oldest first. */
export function sessionsToMark(data: Pick<PlanData, "sessions" | "pastPlanned">, today: string, nowTime?: string) {
  const byId = new Map([...data.pastPlanned, ...data.sessions].map((s) => [s.id, s]));
  return [...byId.values()]
    .filter((s) => s.status === "planned" && hasEnded(s, today, nowTime))
    .sort((a, b) =>
      a.date < b.date ? -1 : a.date > b.date ? 1 : minutesOfDay(a.start_time) - minutesOfDay(b.start_time),
    );
}

export function toPlanInput(data: PlanData, today: string, nowTime?: string): PlanInput {
  const p = data.profile ?? DEFAULT_LIMITS;
  const averages = pastPaperAverages(data.pastPapers);
  const assumedDone = new Map<string, number>();
  const assumedDoneToday = new Set<string>();
  for (const s of unmarkedSessions(data, today, nowTime)) {
    assumedDone.set(s.task_id, (assumedDone.get(s.task_id) ?? 0) + s.duration_minutes);
    if (s.date === today) assumedDoneToday.add(s.id);
  }
  // Today's sessions plus missed/partial ones still waiting to be rescheduled.
  const sessions = [...new Map([...data.unhandled, ...data.sessions].map((s) => [s.id, s])).values()];
  return {
    today,
    nowTime,
    profile: {
      maxDailyMinutes: p.max_daily_minutes,
      sessionMinutes: p.session_minutes,
      breakMinutes: p.break_minutes,
      bufferPercent: p.buffer_percent,
      restDays: data.profile?.rest_days ?? [],
    },
    availability: data.availability.map((a) => ({
      weekday: a.weekday,
      start: toHHMM(a.start_time),
      end: toHHMM(a.end_time),
    })),
    blocked: data.blocked.map((b) => ({
      id: b.id,
      title: b.title,
      weekday: b.weekday,
      date: b.event_date,
      start: toHHMM(b.start_time),
      end: toHHMM(b.end_time),
    })),
    existingSessions: sessions.map((s) => ({
      id: s.id,
      taskId: s.task_id,
      subjectId: s.subject_id,
      date: s.date,
      start: toHHMM(s.start_time),
      durationMinutes: s.duration_minutes,
      source: s.source,
      isFixed: s.is_fixed,
      // An unmarked session from earlier today is assumed done, so it also
      // uses up today's daily limit (the engine ignores started planned ones).
      ...(assumedDoneToday.has(s.id)
        ? { status: "completed" as const, actualMinutes: s.duration_minutes }
        : { status: s.status, actualMinutes: s.actual_minutes }),
    })),
    tasks: data.tasks.map((t) => ({
      id: t.id,
      subjectId: t.subject_id,
      title: t.title,
      type: t.type,
      deadline: t.deadline,
      estimatedMinutes: t.estimated_minutes,
      minutesCompleted: t.minutes_completed + (assumedDone.get(t.id) ?? 0),
      difficulty: t.difficulty,
      confidence: t.confidence,
      priorityBoost: t.priority_boost,
      status: t.status,
    })),
    subjects: data.subjects.map((s) => ({
      id: s.id,
      name: s.name,
      examDate: s.exam_date,
      pastPaperAverage: averages.get(s.id) ?? null,
    })),
  };
}
