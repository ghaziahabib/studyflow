/**
 * Scheduler input and output types.
 *
 * The scheduler has its own types (camelCase, no database imports) so it stays
 * a self-contained, pure module. The app maps database rows to these.
 *
 * Conventions:
 *   ISODate  "YYYY-MM-DD" calendar date (no timezone)
 *   Clock    "HH:MM" (or "HH:MM:SS") wall-clock time in the student's timezone;
 *            "24:00" means the end of the day
 *   Weekdays 0-6, 0 = Sunday (JavaScript getDay)
 */

export type ISODate = string;
export type Clock = string;

export type TaskType = "assignment" | "exam_prep" | "topic_revision" | "past_paper" | "other";

export interface SchedulerProfile {
  /** Hard ceiling on study minutes in one day (all sessions, including fixed ones). */
  maxDailyMinutes: number;
  /** Target session length; the last session of a task can be shorter (>= minimum). */
  sessionMinutes: number;
  /** Gap left between two sessions. */
  breakMinutes: number;
  /** Share (0-50) of each day's free time deliberately left empty for the unexpected. */
  bufferPercent: number;
  /** Weekdays with no study at all. */
  restDays: number[];
}

/** A weekly window when the student is free to study. Several per day allowed. */
export interface AvailabilitySlot {
  weekday: number;
  start: Clock;
  end: Clock;
}

/** Never schedulable. Either weekly (weekday set) or one-off (date set). */
export interface BlockedEvent {
  id: string;
  title: string;
  weekday: number | null;
  date: ISODate | null;
  start: Clock;
  end: Clock;
}

export type SessionStatus = "planned" | "completed" | "partial" | "missed";

/** A session already stored in the database. */
export interface ExistingSession {
  id: string;
  taskId: string;
  subjectId: string;
  date: ISODate;
  start: Clock;
  durationMinutes: number;
  source: "auto" | "manual";
  /** Fixed sessions are never moved by the scheduler. */
  isFixed: boolean;
  status: SessionStatus;
  /** Minutes actually studied (completed/partial sessions). */
  actualMinutes: number | null;
}

export interface TaskInput {
  id: string;
  subjectId: string;
  title: string;
  type: TaskType;
  deadline: ISODate;
  estimatedMinutes: number;
  /** Already studied; remaining = estimated - completed. */
  minutesCompleted: number;
  /** 1 (very easy) - 5 (very hard). */
  difficulty: number;
  /** 1 (not confident) - 5 (very confident); null = not stated. */
  confidence: number | null;
  /** The student's own override, -2 to +2. */
  priorityBoost: number;
  status: "todo" | "in_progress" | "done";
}

export interface SubjectInput {
  id: string;
  name: string;
  examDate: ISODate | null;
  /** Average past-paper score for this subject, 0-100, if any papers were logged. */
  pastPaperAverage?: number | null;
}

export interface PlanInput {
  /** Today's date in the student's timezone. */
  today: ISODate;
  /** Current time today; nothing is planned before it. Omit to allow the whole day. */
  nowTime?: Clock;
  /** Minimum days to plan (default 14). Extended to the latest deadline, capped at 60. */
  horizonDays?: number;
  profile: SchedulerProfile;
  availability: AvailabilitySlot[];
  blocked: BlockedEvent[];
  existingSessions: ExistingSession[];
  tasks: TaskInput[];
  subjects: SubjectInput[];
}

/** Why a task got its priority: each factor's points, so the UI can show them. */
export interface PriorityBreakdown {
  urgency: number;
  workload: number;
  difficulty: number;
  confidence: number;
  pastPapers: number;
  boost: number;
  total: number;
}

export interface TaskPriority {
  taskId: string;
  /** Effective due date: the deadline, or the subject's exam if that comes first. */
  dueDate: ISODate;
  dueIsExam: boolean;
  daysLeft: number;
  /** Minutes still to plan (remaining work minus sessions already kept in the plan). */
  minutesToPlan: number;
  breakdown: PriorityBreakdown;
}

export interface ProposedSession {
  taskId: string;
  subjectId: string;
  date: ISODate;
  start: Clock;
  end: Clock;
  durationMinutes: number;
  /** 1-based position among this task's sessions in this plan. */
  part: number;
  parts: number;
  /** Short human-readable reason, e.g. "Due Fri 11 Dec (in 3 days) · hard (4/5) · part 2 of 4". */
  reason: string;
}

export type UnschedulableKind = "deadline_passed" | "not_enough_time" | "beyond_horizon";

export interface UnschedulableWork {
  taskId: string;
  title: string;
  minutes: number;
  kind: UnschedulableKind;
  reason: string;
}

export interface PlanStats {
  horizonStart: ISODate;
  /** Last day planned (inclusive). */
  horizonEnd: ISODate;
  /** Free time inside availability after blocked events, existing sessions and rest days. */
  minutesFree: number;
  /** Part of the free time deliberately kept empty (buffer_percent). */
  minutesBuffer: number;
  /** Study time the planner may use: free time minus buffer, capped per day. */
  minutesAvailable: number;
  /** Work that still needs planning across all open tasks. */
  minutesNeeded: number;
  minutesScheduled: number;
  minutesUnschedulable: number;
}

export interface PlanResult {
  sessions: ProposedSession[];
  unschedulable: UnschedulableWork[];
  priorities: TaskPriority[];
  stats: PlanStats;
}

export interface SessionMove {
  sessionId: string;
  taskId: string;
  from: { date: ISODate; start: Clock; durationMinutes: number };
  to: { date: ISODate; start: Clock; end: Clock; durationMinutes: number; reason: string };
}

export interface RescheduleInput extends PlanInput {
  /** The sessions just marked missed or partial. */
  missedSessionIds: string[];
}

export interface RescheduleResult {
  /** "gaps": missed work slotted into free time, nothing moved. "replan": flexible sessions rebuilt. */
  strategy: "gaps" | "replan";
  diff: {
    added: ProposedSession[];
    moved: SessionMove[];
    /** Existing flexible sessions that are no longer needed. */
    removed: ExistingSession[];
    unchanged: number;
  };
  unfinishedMinutes: number;
  unschedulable: UnschedulableWork[];
  /** One plain-English paragraph built from the data (no AI). */
  explanation: string;
}
