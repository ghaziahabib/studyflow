/**
 * Database rows -> scheduler input. The scheduler has its own camelCase types
 * and knows nothing about the database; this is the only place the two meet.
 * Pure, unit-tested.
 */
import { toHHMM } from "@/lib/clock";
import type {
  AvailabilitySlot,
  BlockedEvent,
  PastPaper,
  Profile,
  StudySession,
  Subject,
  Task,
} from "@/lib/db/types";
import type { PlanInput } from "@/lib/scheduler";

/** Everything the planner reads for one student. */
export type PlanData = {
  profile: Profile | null;
  subjects: Subject[];
  tasks: Task[];
  availability: AvailabilitySlot[];
  blocked: BlockedEvent[];
  /** Sessions from today onwards (earlier ones don't affect a new plan). */
  sessions: StudySession[];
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

export function toPlanInput(data: PlanData, today: string, nowTime?: string): PlanInput {
  const p = data.profile ?? DEFAULT_LIMITS;
  const averages = pastPaperAverages(data.pastPapers);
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
    existingSessions: data.sessions.map((s) => ({
      id: s.id,
      taskId: s.task_id,
      subjectId: s.subject_id,
      date: s.date,
      start: toHHMM(s.start_time),
      durationMinutes: s.duration_minutes,
      source: s.source,
      isFixed: s.is_fixed,
      status: s.status,
      actualMinutes: s.actual_minutes,
    })),
    tasks: data.tasks.map((t) => ({
      id: t.id,
      subjectId: t.subject_id,
      title: t.title,
      type: t.type,
      deadline: t.deadline,
      estimatedMinutes: t.estimated_minutes,
      minutesCompleted: t.minutes_completed,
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
