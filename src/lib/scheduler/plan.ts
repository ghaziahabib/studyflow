/**
 * The planner: turns tasks + free time into proposed study sessions.
 *
 *   1. free time per day          (free-time.ts)
 *   2. priority score per task    (priority.ts)
 *   3. split work into sessions   (split.ts)
 *   4. place sessions             (this file)
 *
 * Placement is a deadline-aware greedy algorithm. Days are filled from today
 * onwards; each time a session is placed, the planner picks the
 * highest-priority task whose session does not make any deadline harder to
 * meet (checked with an earliest-deadline-first capacity test, see
 * `overload`). Within a day it prefers a slot where the previous and next
 * sessions are a different subject. Limits (availability, blocked time,
 * daily maximum, buffer, sessions per task per day) are never broken: work
 * that cannot fit is reported as unschedulable instead.
 *
 * Pure and deterministic: inputs are sorted canonically, every tie is broken
 * by id, and nothing reads the clock or randomness.
 */
import { daysBetween } from "../dates";
import { PLANNING } from "./config";
import { sessionReason, unschedulableReason } from "./explain";
import { buildDays, isKeptSession, type DayCapacity } from "./free-time";
import { compareStrings, subtractInterval, toClock, toMinutes, addDays } from "./intervals";
import { effectiveDueDate, scoreTask } from "./priority";
import { splitIntoSessions } from "./split";
import type {
  ExistingSession,
  PlanInput,
  PlanResult,
  ProposedSession,
  SubjectInput,
  TaskInput,
  TaskPriority,
  UnschedulableKind,
  UnschedulableWork,
} from "./types";

// ---------------------------------------------------------------------------
// Internal state
// ---------------------------------------------------------------------------

/** A task with work still to place. */
export type WorkItem = {
  task: TaskInput;
  subject: SubjectInput | undefined;
  priority: TaskPriority;
  /** Sessions may be placed on day indices < limit (the day before the due date). */
  limit: number;
  /** Session lengths still to place, in order. */
  chunks: number[];
  /** Sessions of this task per day index (kept + newly placed). */
  perDay: number[];
  maxPerDay: number;
};

/** Something on a day's timeline, used for the back-to-back subject check. */
type TimelineEntry = { start: number; end: number; subjectId: string };

export type Placement = { item: WorkItem; dayIndex: number; start: number; length: number };

export type CoreState = {
  input: PlanInput;
  days: DayCapacity[];
  items: WorkItem[];
  placements: Placement[];
  timelines: TimelineEntry[][];
  /** Study minutes on each day (kept + placed), for load balancing. */
  load: number[];
  horizonDays: number;
};

export type CoreOptions = {
  /** Existing sessions that stay exactly where they are. */
  keep: (session: ExistingSession) => boolean;
  /** Sessions-per-day cap for a task (default PLANNING.maxSessionsPerTaskPerDay). */
  maxPerDay?: (taskId: string) => number;
};

const byPriority = (a: WorkItem, b: WorkItem) =>
  b.priority.breakdown.total - a.priority.breakdown.total ||
  a.limit - b.limit ||
  compareStrings(a.task.id, b.task.id);

const byDeadline = (a: WorkItem, b: WorkItem) =>
  a.limit - b.limit ||
  b.priority.breakdown.total - a.priority.breakdown.total ||
  compareStrings(a.task.id, b.task.id);

/** Same data, canonical order: shuffled input arrays give identical output. */
function canonical(input: PlanInput): PlanInput {
  const byId = <T extends { id: string }>(a: T, b: T) => compareStrings(a.id, b.id);
  return {
    ...input,
    availability: [...input.availability].sort(
      (a, b) => a.weekday - b.weekday || toMinutes(a.start) - toMinutes(b.start) || toMinutes(a.end) - toMinutes(b.end),
    ),
    blocked: [...input.blocked].sort(byId),
    existingSessions: [...input.existingSessions].sort(byId),
    tasks: [...input.tasks].sort(byId),
    subjects: [...input.subjects].sort(byId),
  };
}

// ---------------------------------------------------------------------------
// Setup: free time, priorities, sessions to place
// ---------------------------------------------------------------------------

export function prepare(rawInput: PlanInput, options: CoreOptions): CoreState {
  const input = canonical(rawInput);
  const { today, profile } = input;
  const subjects = new Map(input.subjects.map((s) => [s.id, s]));
  const kept = input.existingSessions.filter(options.keep);

  // Future sessions we keep already cover part of their task's remaining work.
  const covered = new Map<string, number>();
  for (const s of kept) {
    if (s.status === "planned" && s.date >= today) {
      covered.set(s.taskId, (covered.get(s.taskId) ?? 0) + s.durationMinutes);
    }
  }

  const open = input.tasks
    .filter((t) => t.status !== "done")
    .map((task) => {
      const subject = subjects.get(task.subjectId);
      const remaining = Math.max(0, task.estimatedMinutes - task.minutesCompleted);
      const toPlan = Math.max(0, remaining - (covered.get(task.id) ?? 0));
      const due = effectiveDueDate(task, subject, today);
      return { task, subject, toPlan, due, daysLeft: daysBetween(today, due.date) };
    })
    .filter((o) => o.toPlan > 0);

  // Horizon: at least the default, long enough for the latest deadline, at most the cap.
  // Work is never planned on the due date itself (an essay due Friday is
  // handed in on Friday), so a task due in N days can use day indices 0..N-1.
  const needed = Math.max(1, ...open.map((o) => o.daysLeft));
  const horizonDays = Math.min(
    PLANNING.maxHorizonDays,
    Math.max(input.horizonDays ?? PLANNING.defaultHorizonDays, needed),
  );

  const days = buildDays(input, horizonDays, kept);

  // Study minutes available before each day index (for the workload factor).
  const capacityBefore = [0];
  for (const d of days) capacityBefore.push(capacityBefore[capacityBefore.length - 1] + d.budget);

  const timelines: TimelineEntry[][] = days.map((d) =>
    d.kept.map((k) => ({ start: k.start, end: k.end, subjectId: k.subjectId })),
  );
  const load = days.map((d) => d.kept.reduce((sum, k) => sum + k.countedMinutes, 0));

  const items: WorkItem[] = open.map(({ task, subject, toPlan, due, daysLeft }) => {
    const limit = Math.max(0, Math.min(daysLeft, horizonDays));
    const perDay = days.map((d) => d.kept.filter((k) => k.taskId === task.id).length);
    return {
      task,
      subject,
      limit,
      chunks: splitIntoSessions(toPlan, profile.sessionMinutes, task.difficulty),
      perDay,
      maxPerDay: options.maxPerDay?.(task.id) ?? PLANNING.maxSessionsPerTaskPerDay,
      priority: {
        taskId: task.id,
        dueDate: due.date,
        dueIsExam: due.isExam,
        daysLeft,
        minutesToPlan: toPlan,
        breakdown: scoreTask({
          task,
          subject,
          daysLeft,
          minutesToPlan: toPlan,
          minutesAvailableBeforeDue: capacityBefore[limit],
        }),
      },
    };
  });

  return { input, days, items, placements: [], timelines, load, horizonDays };
}

// ---------------------------------------------------------------------------
// Deadline safety check
// ---------------------------------------------------------------------------

/**
 * How many minutes of work cannot fit before their due dates, judged by
 * total capacity alone (earliest-deadline-first). For each due date D:
 *
 *     excess(D) = work due by D  -  study minutes available before D
 *
 * and overload = sum of positive excesses. Zero means every deadline can
 * still be met. A session is "safe" to place if it doesn't increase this.
 * Optionally evaluates a hypothetical placement of `len` minutes of `item`
 * on day `from`.
 */
export function overload(
  state: Pick<CoreState, "items" | "days">,
  from: number,
  hypothetical?: { item: WorkItem; len: number },
): number {
  const { items, days } = state;
  const capAt: number[] = [0]; // capAt[k] = capacity of days from..from+k-1
  for (let d = from; d < days.length; d++) {
    const budget = days[d].budget - (hypothetical && d === from ? hypothetical.len : 0);
    capAt.push(capAt[capAt.length - 1] + budget);
  }
  const capacityBefore = (limit: number) => (limit <= from ? 0 : capAt[Math.min(limit, days.length) - from]);

  const active = items
    .map((item) => ({
      item,
      remaining: item.chunks.reduce((a, b) => a + b, 0) - (hypothetical?.item === item ? hypothetical.len : 0),
    }))
    .filter((x) => x.remaining > 0 && x.item.limit > from)
    .sort((a, b) => a.item.limit - b.item.limit || compareStrings(a.item.task.id, b.item.task.id));

  let need = 0;
  let excess = 0;
  active.forEach((x, i) => {
    need += x.remaining;
    const lastOfGroup = i === active.length - 1 || active[i + 1].item.limit !== x.item.limit;
    if (lastOfGroup) excess += Math.max(0, need - capacityBefore(x.item.limit));
  });
  return excess;
}

// ---------------------------------------------------------------------------
// Fitting a session into a day
// ---------------------------------------------------------------------------

/** True if the sessions just before or after [start, end) on this day are the same subject. */
function sameSubjectNeighbour(timeline: TimelineEntry[], start: number, end: number, subjectId: string): boolean {
  let prev: TimelineEntry | undefined;
  let next: TimelineEntry | undefined;
  for (const e of timeline) {
    if (e.end <= start && (!prev || e.end > prev.end)) prev = e;
    if (e.start >= end && (!next || e.start < next.start)) next = e;
  }
  return prev?.subjectId === subjectId || next?.subjectId === subjectId;
}

/** Earliest start for a session of `len` minutes, optionally avoiding same-subject neighbours. */
function findStart(state: CoreState, dayIndex: number, len: number, subjectId: string, avoidSameSubject: boolean) {
  for (const gap of state.days[dayIndex].free) {
    if (gap.end - gap.start < len) continue;
    const start = gap.start;
    if (avoidSameSubject && sameSubjectNeighbour(state.timelines[dayIndex], start, start + len, subjectId)) continue;
    return start;
  }
  return null;
}

function canTakeSessionOn(item: WorkItem, day: DayCapacity): boolean {
  return (
    item.chunks.length > 0 &&
    day.index < item.limit &&
    item.perDay[day.index] < item.maxPerDay &&
    item.chunks[0] <= day.budget
  );
}

function place(state: CoreState, item: WorkItem, dayIndex: number, start: number) {
  const { profile } = state.input;
  const day = state.days[dayIndex];
  const length = item.chunks.shift()!;
  day.budget -= length;
  // The session plus a break on both sides is no longer free.
  day.free = subtractInterval(day.free, {
    start: start - profile.breakMinutes,
    end: start + length + profile.breakMinutes,
  }).filter((g) => g.end - g.start >= PLANNING.minSessionMinutes);
  state.timelines[dayIndex].push({ start, end: start + length, subjectId: item.task.subjectId });
  state.load[dayIndex] += length;
  item.perDay[dayIndex] += 1;
  state.placements.push({ item, dayIndex, start, length });
}

// ---------------------------------------------------------------------------
// Placement strategies
// ---------------------------------------------------------------------------

/**
 * Greedy: fill each day in turn. Candidates that keep every deadline safe
 * come first, by priority; if none do, earliest deadline first. Within that
 * order, the first candidate that fits without a same-subject neighbour wins;
 * failing that, the first that fits at all.
 */
export function placeGreedy(state: CoreState) {
  for (const day of state.days) {
    for (;;) {
      if (day.budget < PLANNING.minSessionMinutes) break;
      const candidates = state.items.filter((item) => canTakeSessionOn(item, day));
      if (candidates.length === 0) break;

      const before = overload(state, day.index);
      const safe: WorkItem[] = [];
      const unsafe: WorkItem[] = [];
      for (const c of candidates) {
        (overload(state, day.index, { item: c, len: c.chunks[0] }) <= before ? safe : unsafe).push(c);
      }
      const groups = [safe.sort(byPriority), unsafe.sort(byDeadline)];

      let pick: { item: WorkItem; start: number } | null = null;
      for (const group of groups) {
        for (const avoid of [true, false]) {
          for (const item of group) {
            const start = findStart(state, day.index, item.chunks[0], item.task.subjectId, avoid);
            if (start !== null) {
              pick = { item, start };
              break;
            }
          }
          if (pick) break;
        }
        if (pick) break;
      }
      if (!pick) break;
      place(state, pick.item, day.index, pick.start);
    }
  }
}

/**
 * Spread: used when slotting missed work into an existing plan. Tasks go in
 * deadline order; each session goes on the lightest suitable day within the
 * next `spreadWindowDays` (earliest day on ties), so recovered work is spread
 * out instead of piled onto tomorrow.
 */
export function placeSpread(state: CoreState, spreadWindowDays = 7) {
  const items = [...state.items].sort(byDeadline);
  for (const item of items) {
    while (item.chunks.length > 0) {
      const len = item.chunks[0];
      const eligible = state.days.filter((d) => canTakeSessionOn(item, d));
      if (eligible.length === 0) break;
      const windowEnd = eligible[0].index + spreadWindowDays;
      let best: { dayIndex: number; start: number; key: number[] } | null = null;
      for (const pool of [eligible.filter((d) => d.index < windowEnd), eligible]) {
        for (const d of pool) {
          const clean = findStart(state, d.index, len, item.task.subjectId, true);
          const start = clean ?? findStart(state, d.index, len, item.task.subjectId, false);
          if (start === null) continue;
          const key = [clean === null ? 1 : 0, state.load[d.index], d.index];
          if (!best || compareKeys(key, best.key) < 0) best = { dayIndex: d.index, start, key };
        }
        if (best) break;
      }
      if (!best) break;
      place(state, item, best.dayIndex, best.start);
    }
  }
}

function compareKeys(a: number[], b: number[]): number {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
}

// ---------------------------------------------------------------------------
// Results
// ---------------------------------------------------------------------------

export function toProposedSessions(state: CoreState): ProposedSession[] {
  const sorted = [...state.placements].sort(
    (a, b) => a.dayIndex - b.dayIndex || a.start - b.start || compareStrings(a.item.task.id, b.item.task.id),
  );
  const totals = new Map<string, number>();
  for (const p of sorted) totals.set(p.item.task.id, (totals.get(p.item.task.id) ?? 0) + 1);
  const seen = new Map<string, number>();

  return sorted.map((p) => {
    const id = p.item.task.id;
    const part = (seen.get(id) ?? 0) + 1;
    seen.set(id, part);
    const parts = totals.get(id)!;
    return {
      taskId: id,
      subjectId: p.item.task.subjectId,
      date: state.days[p.dayIndex].date,
      start: toClock(p.start),
      end: toClock(p.start + p.length),
      durationMinutes: p.length,
      part,
      parts,
      reason: sessionReason(p.item.priority, p.item.task, p.item.subject, part, parts),
    };
  });
}

export function toUnschedulable(state: CoreState): UnschedulableWork[] {
  const horizonEnd = state.days[state.days.length - 1].date;
  const horizonLimit = state.days.length;
  return [...state.items]
    .sort(byDeadline)
    .filter((item) => item.chunks.length > 0)
    .map((item) => {
      const minutes = item.chunks.reduce((a, b) => a + b, 0);
      const p = item.priority;
      const kind: UnschedulableKind =
        p.daysLeft < 0
          ? "deadline_passed"
          : p.daysLeft > horizonLimit
            ? "beyond_horizon"
            : "not_enough_time";
      return {
        taskId: item.task.id,
        title: item.task.title,
        minutes,
        kind,
        reason: unschedulableReason(kind, {
          minutes,
          dueDate: p.dueDate,
          dueIsExam: p.dueIsExam,
          daysLeft: p.daysLeft,
          horizonEnd,
        }),
      };
    });
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Builds a fresh plan. Fixed, manual, completed and partial sessions are kept
 * exactly as they are; flexible future auto sessions are replaced by this plan.
 */
export function generatePlan(input: PlanInput): PlanResult {
  const state = prepare(input, { keep: (s) => isKeptSession(s, input.today) });
  const minutesNeeded = state.items.reduce((sum, i) => sum + i.chunks.reduce((a, b) => a + b, 0), 0);
  const minutesAvailable = state.days.reduce((sum, d) => sum + d.budget, 0);
  placeGreedy(state);

  const sessions = toProposedSessions(state);
  const unschedulable = toUnschedulable(state);
  const minutesScheduled = sessions.reduce((sum, s) => sum + s.durationMinutes, 0);

  return {
    sessions,
    unschedulable,
    priorities: [...state.items].sort(byPriority).map((i) => i.priority),
    stats: {
      horizonStart: input.today,
      horizonEnd: addDays(input.today, state.horizonDays - 1),
      minutesFree: state.days.reduce((sum, d) => sum + d.freeMinutes, 0),
      minutesBuffer: state.days.reduce((sum, d) => sum + d.bufferMinutes, 0),
      minutesAvailable,
      minutesNeeded,
      minutesScheduled,
      minutesUnschedulable: unschedulable.reduce((sum, u) => sum + u.minutes, 0),
    },
  };
}
