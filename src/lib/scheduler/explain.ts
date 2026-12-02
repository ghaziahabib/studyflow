/**
 * Human-readable text built from the scheduler's own numbers (no AI).
 */
import { formatCalendarDate, relativeDays } from "../dates";
import { formatMinutes } from "../duration";
import { PRIORITY_TUNING } from "./config";
import type { SubjectInput, TaskInput, TaskPriority, UnschedulableKind } from "./types";

export function shortDate(date: string): string {
  return formatCalendarDate(date, { year: false });
}

/** e.g. "Due Fri, 11 Dec (in 3 days) · hard (4/5) · past papers avg 52% · part 2 of 4" */
export function sessionReason(
  p: TaskPriority,
  task: TaskInput,
  subject: SubjectInput | undefined,
  part: number,
  parts: number,
): string {
  const bits: string[] = [];
  bits.push(`${p.dueIsExam ? "Exam" : "Due"} ${shortDate(p.dueDate)} (${relativeDays(p.daysLeft)})`);
  if (p.breakdown.workload >= 12.5) bits.push("big workload for the time left");
  if (task.difficulty >= 4) bits.push(`hard (${task.difficulty}/5)`);
  if (task.confidence !== null && task.confidence <= 2) bits.push(`low confidence (${task.confidence}/5)`);
  const avg = subject?.pastPaperAverage;
  if (avg !== null && avg !== undefined && avg < PRIORITY_TUNING.pastPaperWeakBelow) {
    bits.push(`past papers avg ${Math.round(avg)}%`);
  }
  if (task.priorityBoost > 0) bits.push("you raised its priority");
  if (task.priorityBoost < 0) bits.push("you lowered its priority");
  if (parts > 1) bits.push(`part ${part} of ${parts}`);
  return bits.join(" · ");
}

export function unschedulableReason(
  kind: UnschedulableKind,
  args: { minutes: number; dueDate: string; dueIsExam: boolean; daysLeft: number; horizonEnd: string },
): string {
  const what = args.dueIsExam ? "the exam" : "the deadline";
  switch (kind) {
    case "deadline_passed":
      return `The deadline (${shortDate(args.dueDate)}) has passed. Update the deadline or mark the task done.`;
    case "beyond_horizon":
      return `Due ${shortDate(args.dueDate)}, beyond the planning window (to ${shortDate(args.horizonEnd)}). It will be planned nearer the time.`;
    case "not_enough_time":
      if (args.daysLeft <= 0) {
        return `Due today: there is no study day left before ${what}.`;
      }
      return (
        `${formatMinutes(args.minutes)} doesn't fit before ${what} on ${shortDate(args.dueDate)} ` +
        `within your free time, daily limit and buffer (after more urgent work). ` +
        `Add study time, move the deadline or lower the estimate.`
      );
  }
}
