/**
 * Adaptive rescheduling, app side: decides whether the plan needs adjusting
 * (for the banner) and turns the engine's diff into what the preview shows.
 * Pure, unit-tested.
 */
import { minutesOfDay, toHHMM } from "@/lib/clock";
import type { BlockedEvent } from "@/lib/db/types";
import {
  clashReason,
  displacedSessions,
  rescheduleMissed,
  type DisplacedSession,
  type PlanInput,
  type RescheduleResult,
} from "@/lib/scheduler";
import { toPlanInput, unmarkedSessions, type PlanData } from "./engine-input";
import { lookup, subjectOf, toPreviewSession, toProblems, type PreviewProblem, type PreviewSession } from "./preview";
import { endTime } from "./timetable";

export const CANT_STUDY_TITLE = "Can't study today";

export type Adjustments = {
  /** Missed/partial sessions with unfinished work on tasks that are still open. */
  missedIds: string[];
  /** Flexible sessions that clash with the week (blocked time, rest day, outside study times). */
  displaced: DisplacedSession[];
  /** Every missed/partial session not yet rescheduled: all are marked handled when a reschedule is applied. */
  handledIds: string[];
};

export function findAdjustments(data: PlanData, input: PlanInput): Adjustments {
  const openTasks = new Set(data.tasks.filter((t) => t.status !== "done").map((t) => t.id));
  const missedIds = data.unhandled
    .filter((s) => openTasks.has(s.task_id))
    .filter((s) => s.status === "missed" || (s.actual_minutes ?? 0) < s.duration_minutes)
    .map((s) => s.id);
  return { missedIds, displaced: displacedSessions(input), handledIds: data.unhandled.map((s) => s.id) };
}

/** Banner text, or null when the plan is fine. e.g. "2 missed sessions and 1 session that clashes with your week". */
export function adjustmentSummary(a: Adjustments): string | null {
  const parts: string[] = [];
  if (a.missedIds.length > 0) {
    parts.push(`${a.missedIds.length} missed or unfinished session${a.missedIds.length === 1 ? "" : "s"}`);
  }
  if (a.displaced.length > 0) {
    parts.push(
      `${a.displaced.length} planned session${a.displaced.length === 1 ? " that clashes" : "s that clash"} with your week`,
    );
  }
  return parts.length > 0 ? parts.join(" and ") : null;
}

/** "I can't study today": a one-off blocked event from now (rounded down to 5 minutes) to midnight. */
export function cantStudyTodayBlock(today: string, nowTime: string): { date: string; start: string; event: BlockedEvent } {
  const minutes = Math.floor(minutesOfDay(nowTime) / 5) * 5;
  const start = `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
  const event = {
    id: "cant-study-today",
    user_id: "",
    title: CANT_STUDY_TITLE,
    kind: "other",
    weekday: null,
    event_date: today,
    start_time: start,
    end_time: "24:00",
    created_at: "",
    updated_at: "",
  } satisfies BlockedEvent;
  return { date: today, start, event };
}

type SessionTimes = { date: string; start: string; end: string; durationMinutes: number };
type Labelled = { sessionId: string; taskTitle: string; subjectName: string; colour: string };

export type RescheduleView = {
  batchId: string;
  strategy: RescheduleResult["strategy"];
  explanation: string;
  added: PreviewSession[];
  moved: (Labelled & { from: SessionTimes; to: SessionTimes; reason: string })[];
  removed: (Labelled & SessionTimes)[];
  unchanged: number;
  problems: PreviewProblem[];
  handledIds: string[];
  /** Set for "I can't study today": the rest of today is blocked when applied. */
  blockToday: { date: string; start: string } | null;
  /** Fixed or manual sessions in blocked time: they never move, so the student may want to. */
  stuck: (Labelled & SessionTimes & { reason: string })[];
  unmarkedCount: number;
  /** True when applying changes nothing except clearing the banner. */
  isNoOp: boolean;
};

export function buildRescheduleView(args: {
  data: PlanData;
  today: string;
  nowTime: string;
  batchId: string;
  cantStudyToday?: boolean;
}): RescheduleView {
  const { today, nowTime, batchId } = args;
  const block = args.cantStudyToday ? cantStudyTodayBlock(today, nowTime) : null;
  const data = block ? { ...args.data, blocked: [...args.data.blocked, block.event] } : args.data;
  const input = toPlanInput(data, today, nowTime);
  const adjustments = findAdjustments(data, input);
  const result = rescheduleMissed({ ...input, missedSessionIds: adjustments.missedIds });

  const l = lookup(data);
  const label = (sessionId: string, taskId: string): Labelled => ({
    sessionId,
    taskTitle: l.tasks.get(taskId)?.title ?? "Task",
    ...subjectOf(l, taskId),
  });
  const times = (date: string, start: string, durationMinutes: number): SessionTimes => {
    const hhmm = toHHMM(start);
    return { date, start: hhmm, end: endTime(hhmm, durationMinutes), durationMinutes };
  };

  const stuck = input.existingSessions
    .filter((s) => s.status === "planned" && s.date >= today && (s.isFixed || s.source === "manual"))
    .filter((s) => s.date > today || minutesOfDay(s.start) >= minutesOfDay(nowTime))
    .flatMap((s) => {
      const reason = clashReason(s, input);
      return reason ? [{ ...label(s.id, s.taskId), ...times(s.date, s.start, s.durationMinutes), reason }] : [];
    });

  const { added, moved, removed, unchanged } = result.diff;
  return {
    batchId,
    strategy: result.strategy,
    explanation: result.explanation,
    added: added.map((s) => toPreviewSession(s, l)),
    moved: moved.map((m) => ({
      ...label(m.sessionId, m.taskId),
      from: times(m.from.date, m.from.start, m.from.durationMinutes),
      to: times(m.to.date, m.to.start, m.to.durationMinutes),
      reason: m.to.reason,
    })),
    removed: removed.map((s) => ({ ...label(s.id, s.taskId), ...times(s.date, s.start, s.durationMinutes) })),
    unchanged,
    problems: toProblems(result.unschedulable, l),
    handledIds: adjustments.handledIds,
    blockToday: block ? { date: block.date, start: block.start } : null,
    stuck,
    unmarkedCount: unmarkedSessions(data, today, nowTime).length,
    isNoOp: added.length + moved.length + removed.length === 0 && !block,
  };
}
