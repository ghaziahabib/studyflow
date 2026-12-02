/**
 * Step 2: a transparent priority score per task.
 *
 *   score = 40 x urgency        urgency   = 1 / (1 + daysLeft / 7)
 *         + 25 x workload       workload  = min(1, minutesToPlan / study minutes available before due)
 *         + 10 x difficulty     difficulty = (difficulty - 1) / 4
 *         + 10 x lowConfidence  lowConf   = (5 - confidence) / 4   (unrated counts as 3)
 *         + 10 x pastPapers     +(60 - avg) / 60 below 60%, -(avg - 85) / 15 above 85%, else 0
 *         +  8 x priorityBoost  the student's own -2..+2
 *
 * Weights live in config.ts. Each factor's points are returned so the UI (and
 * a student in an interview) can see exactly why a task ranks where it does.
 */
import { daysBetween } from "../dates";
import { PRIORITY_TUNING, PRIORITY_WEIGHTS } from "./config";
import type { ISODate, PriorityBreakdown, SubjectInput, TaskInput } from "./types";

const round1 = (n: number) => Math.round(n * 10) / 10;
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/**
 * The date work must be finished by: the task's deadline, or the subject's
 * exam if that comes first (revising after the exam is pointless). Exams that
 * have already happened are ignored.
 */
export function effectiveDueDate(
  task: Pick<TaskInput, "deadline">,
  subject: Pick<SubjectInput, "examDate"> | undefined,
  today: ISODate,
): { date: ISODate; isExam: boolean } {
  const exam = subject?.examDate;
  if (exam && exam >= today && exam < task.deadline) return { date: exam, isExam: true };
  return { date: task.deadline, isExam: false };
}

/** 0..1, rising steeply as the due date approaches. */
export function urgencyFactor(daysLeft: number): number {
  if (daysLeft <= 0) return 1;
  return 1 / (1 + daysLeft / PRIORITY_TUNING.urgencyHalfLifeDays);
}

/** -1..1: positive for weak past-paper results, negative for strong ones. */
export function pastPaperFactor(average: number | null | undefined): number {
  if (average === null || average === undefined) return 0;
  const { pastPaperWeakBelow: weak, pastPaperStrongAbove: strong } = PRIORITY_TUNING;
  if (average < weak) return clamp((weak - average) / weak, 0, 1);
  if (average > strong) return -clamp((average - strong) / (100 - strong), 0, 1);
  return 0;
}

export function scoreTask(args: {
  task: TaskInput;
  subject: SubjectInput | undefined;
  daysLeft: number;
  minutesToPlan: number;
  /** Study minutes the planner may use between today and the due date. */
  minutesAvailableBeforeDue: number;
}): PriorityBreakdown {
  const { task, subject, daysLeft, minutesToPlan, minutesAvailableBeforeDue } = args;
  const W = PRIORITY_WEIGHTS;

  const workload = minutesAvailableBeforeDue > 0 ? Math.min(1, minutesToPlan / minutesAvailableBeforeDue) : 1;
  const confidence = task.confidence ?? PRIORITY_TUNING.unknownConfidence;

  const parts = {
    urgency: round1(W.urgency * urgencyFactor(daysLeft)),
    workload: round1(W.workload * workload),
    difficulty: round1(W.difficulty * ((clamp(task.difficulty, 1, 5) - 1) / 4)),
    confidence: round1(W.lowConfidence * ((5 - clamp(confidence, 1, 5)) / 4)),
    pastPapers: round1(W.pastPapers * pastPaperFactor(subject?.pastPaperAverage)),
    boost: round1(W.boostPerStep * clamp(task.priorityBoost, -2, 2)),
  };
  const total = round1(
    parts.urgency + parts.workload + parts.difficulty + parts.confidence + parts.pastPapers + parts.boost,
  );
  return { ...parts, total };
}

export function daysUntil(today: ISODate, date: ISODate): number {
  return daysBetween(today, date);
}
