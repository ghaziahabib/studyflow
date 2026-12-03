/**
 * Scheduler output -> what the UI shows: sessions grouped by day with subject
 * names and colours, the summary, warnings and the "Why this plan?" rows.
 * Pure, unit-tested. Runs on the server; the result is sent to the browser.
 */
import type { Subject, Task, TaskType } from "@/lib/db/types";
import {
  generatePlan,
  isFlexibleFutureSession,
  type PlanInput,
  type PlanResult,
  type PlanStats,
  type PriorityBreakdown,
  type UnschedulableKind,
} from "@/lib/scheduler";
import { toPlanInput, unmarkedSessions, type PlanData } from "./engine-input";

const FALLBACK_COLOUR = "#64748b";

export type PreviewSession = {
  taskId: string;
  taskTitle: string;
  taskType: TaskType;
  subjectName: string;
  colour: string;
  date: string;
  start: string;
  end: string;
  durationMinutes: number;
  reason: string;
};

export type PreviewDay = { date: string; minutes: number; sessions: PreviewSession[] };

export type PreviewProblem = {
  taskId: string;
  title: string;
  subjectName: string;
  colour: string;
  minutes: number;
  kind: UnschedulableKind;
  reason: string;
};

export type PriorityRow = {
  taskId: string;
  title: string;
  subjectName: string;
  colour: string;
  dueDate: string;
  dueIsExam: boolean;
  daysLeft: number;
  breakdown: PriorityBreakdown;
};

export type PlanPreview = {
  /** Saving with the same id twice changes nothing (see save_plan()). */
  batchId: string;
  today: string;
  stats: PlanStats;
  days: PreviewDay[];
  sessionCount: number;
  problems: PreviewProblem[];
  priorities: PriorityRow[];
  /** Future flexible auto sessions this plan will replace. */
  replacing: number;
  /** Future fixed or manual sessions the plan works around and keeps. */
  keeping: number;
  /** Things to fix before a plan can be useful, e.g. no study times set. */
  notices: string[];
};

export type Lookup = { tasks: Map<string, Task>; subjects: Map<string, Subject> };

export function lookup(data: Pick<PlanData, "tasks" | "subjects">): Lookup {
  return {
    tasks: new Map(data.tasks.map((t) => [t.id, t])),
    subjects: new Map(data.subjects.map((s) => [s.id, s])),
  };
}

export function subjectOf(l: Lookup, taskId: string) {
  const subject = l.subjects.get(l.tasks.get(taskId)?.subject_id ?? "");
  return { subjectName: subject?.name ?? "Subject", colour: subject?.colour ?? FALLBACK_COLOUR };
}

/** The highest-priority tasks with their score breakdown, for "Why this plan?". */
export function priorityRows(
  priorities: PlanResult["priorities"],
  data: Pick<PlanData, "tasks" | "subjects">,
  limit = 5,
): PriorityRow[] {
  const l = lookup(data);
  return priorities.slice(0, limit).map((p) => ({
    taskId: p.taskId,
    title: l.tasks.get(p.taskId)?.title ?? "Task",
    ...subjectOf(l, p.taskId),
    dueDate: p.dueDate,
    dueIsExam: p.dueIsExam,
    daysLeft: p.daysLeft,
    breakdown: p.breakdown,
  }));
}

export function buildPreview(args: {
  data: PlanData;
  input: PlanInput;
  result: PlanResult;
  batchId: string;
}): PlanPreview {
  const { data, input, result, batchId } = args;
  const l = lookup(data);

  const days: PreviewDay[] = [];
  for (const s of result.sessions) {
    let day = days[days.length - 1];
    if (!day || day.date !== s.date) {
      day = { date: s.date, minutes: 0, sessions: [] };
      days.push(day);
    }
    day.minutes += s.durationMinutes;
    day.sessions.push(toPreviewSession(s, l));
  }

  const future = input.existingSessions.filter((s) => s.status === "planned" && s.date >= input.today);
  const replacing = future.filter((s) => isFlexibleFutureSession(s, input.today, input.nowTime)).length;
  const keeping = future.filter((s) => s.isFixed || s.source === "manual").length;

  const unmarked = unmarkedSessions(data, input.today, input.nowTime).length;
  const openTasks = data.tasks.filter((t) => t.status !== "done");
  const notices: string[] = [];
  if (openTasks.length === 0) notices.push("You have no open tasks yet. Add some on Tasks & Subjects first.");
  else if (data.availability.length === 0) {
    notices.push("You haven't set when you're free to study. Add study times in Settings.");
  }
  if (unmarked > 0) notices.push(unmarkedNotice(unmarked));

  return {
    batchId,
    today: input.today,
    stats: result.stats,
    days,
    sessionCount: result.sessions.length,
    problems: toProblems(result.unschedulable, l),
    priorities: priorityRows(result.priorities, data),
    replacing,
    keeping,
    notices,
  };
}

export function toProblems(unschedulable: PlanResult["unschedulable"], l: Lookup): PreviewProblem[] {
  return unschedulable.map((u) => ({
    taskId: u.taskId,
    title: u.title,
    ...subjectOf(l, u.taskId),
    minutes: u.minutes,
    kind: u.kind,
    reason: u.reason,
  }));
}

export function toPreviewSession(
  s: { taskId: string; date: string; start: string; end: string; durationMinutes: number; reason: string },
  l: Lookup,
): PreviewSession {
  const task = l.tasks.get(s.taskId);
  return {
    taskId: s.taskId,
    taskTitle: task?.title ?? "Task",
    taskType: task?.type ?? "other",
    ...subjectOf(l, s.taskId),
    date: s.date,
    start: s.start,
    end: s.end,
    durationMinutes: s.durationMinutes,
    reason: s.reason,
  };
}

/** Load-free entry point: rows in, preview out. */
export function previewFromData(data: PlanData, today: string, nowTime: string, batchId: string): PlanPreview {
  const input = toPlanInput(data, today, nowTime);
  return buildPreview({ data, input, result: generatePlan(input), batchId });
}

/** Unmarked past sessions are counted as done, never assumed missed: say so. */
export function unmarkedNotice(count: number): string {
  return `${count} past session${count === 1 ? " isn't" : "s aren't"} marked yet. StudyFlow assumes you did ${count === 1 ? "it" : "them"}; mark any you missed on the Dashboard for an accurate plan.`;
}
