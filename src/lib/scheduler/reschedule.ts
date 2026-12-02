/**
 * Adapting the plan after missed or partly-done sessions.
 *
 * Unfinished minutes go back to their task automatically: a task's remaining
 * work is estimated - completed, and a missed session added nothing to
 * "completed". So after a miss, the task needs more time than its future
 * sessions cover. rescheduleMissed() finds that time in two stages:
 *
 *   Stage 1, "gaps": keep every future session where it is and slot the
 *   uncovered work into free time, one session per task per day, on the
 *   lightest suitable days. Nothing moves.
 *
 *   Stage 2, "replan" (only if stage 1 can't fit everything): rebuild the
 *   flexible future sessions (auto, not fixed, not yet started) with the
 *   normal planner, still spreading the affected tasks one session per day
 *   (two if a deadline needs it).
 *
 * Fixed and manual sessions never move in either stage.
 */
import { formatMinutes } from "../duration";
import { PLANNING } from "./config";
import { shortDate } from "./explain";
import { isKeptSession } from "./free-time";
import { compareStrings, toMinutes } from "./intervals";
import { placeGreedy, placeSpread, prepare, toProposedSessions, toUnschedulable } from "./plan";
import type {
  ExistingSession,
  ProposedSession,
  RescheduleInput,
  RescheduleResult,
  SessionMove,
  UnschedulableWork,
} from "./types";

/** A planned auto session that hasn't started yet: the only kind the scheduler may move. */
export function isFlexibleFutureSession(s: ExistingSession, today: string, nowTime?: string): boolean {
  if (s.status !== "planned" || s.source !== "auto" || s.isFixed) return false;
  if (s.date > today) return true;
  if (s.date < today) return false;
  return !nowTime || toMinutes(s.start) >= toMinutes(nowTime);
}

/** Minutes a missed or partial session left undone. */
function unfinishedMinutes(s: ExistingSession): number {
  if (s.status === "missed") return s.durationMinutes;
  if (s.status === "partial") return Math.max(0, s.durationMinutes - (s.actualMinutes ?? 0));
  return 0;
}

export function rescheduleMissed(input: RescheduleInput): RescheduleResult {
  const { today, nowTime } = input;
  const missedIds = new Set(input.missedSessionIds);
  const missed = input.existingSessions
    .filter((s) => missedIds.has(s.id) && (s.status === "missed" || s.status === "partial"))
    .sort((a, b) => compareStrings(a.date, b.date) || toMinutes(a.start) - toMinutes(b.start) || compareStrings(a.id, b.id));
  const unfinished = missed.reduce((sum, s) => sum + unfinishedMinutes(s), 0);
  const affected = new Set(missed.map((s) => s.taskId));

  const flexible = input.existingSessions.filter((s) => isFlexibleFutureSession(s, today, nowTime));
  const isKept = (s: ExistingSession) => isKeptSession(s, today);
  const protectedCount = input.existingSessions.filter(
    (s) => s.status === "planned" && s.date >= today && (s.isFixed || s.source === "manual"),
  ).length;

  // Stage 1: slot uncovered work into gaps, moving nothing.
  const gaps = prepare(input, {
    keep: (s) => isKept(s) || flexible.includes(s),
    maxPerDay: () => PLANNING.spreadSessionsPerTaskPerDay,
  });
  placeSpread(gaps);
  const gapsLeftover = toUnschedulable(gaps);
  if (!gapsLeftover.some((u) => u.kind === "not_enough_time")) {
    const added = toProposedSessions(gaps);
    return {
      strategy: "gaps",
      diff: { added, moved: [], removed: [], unchanged: flexible.length },
      unfinishedMinutes: unfinished,
      unschedulable: gapsLeftover,
      explanation: explain({ missed, unfinished, strategy: "gaps", added, moved: [], removed: [], unschedulable: gapsLeftover, protectedCount, taskTitles: titles(input) }),
    };
  }

  // Stage 2: rebuild the flexible part of the plan. Affected tasks are spread
  // one session per day; if that misses a deadline, allow the normal two.
  let replan = prepare(input, {
    keep: isKept,
    maxPerDay: (id) => (affected.has(id) ? PLANNING.spreadSessionsPerTaskPerDay : PLANNING.maxSessionsPerTaskPerDay),
  });
  placeGreedy(replan);
  if (toUnschedulable(replan).some((u) => u.kind === "not_enough_time" && affected.has(u.taskId))) {
    replan = prepare(input, { keep: isKept });
    placeGreedy(replan);
  }

  const proposed = toProposedSessions(replan);
  const unschedulable = toUnschedulable(replan);
  const diff = diffSessions(flexible, proposed);
  return {
    strategy: "replan",
    diff,
    unfinishedMinutes: unfinished,
    unschedulable,
    explanation: explain({ missed, unfinished, strategy: "replan", ...diff, unschedulable, protectedCount, taskTitles: titles(input) }),
  };
}

/**
 * Old flexible sessions vs the new plan, per task: identical ones are
 * unchanged, the rest are paired in time order as moves, and leftovers are
 * removed (old) or added (new).
 */
export function diffSessions(
  old: ExistingSession[],
  proposed: ProposedSession[],
): RescheduleResult["diff"] {
  const added: ProposedSession[] = [];
  const moved: SessionMove[] = [];
  const removed: ExistingSession[] = [];
  let unchanged = 0;

  const taskIds = [...new Set([...old.map((s) => s.taskId), ...proposed.map((s) => s.taskId)])].sort(compareStrings);
  for (const taskId of taskIds) {
    let olds = old
      .filter((s) => s.taskId === taskId)
      .sort((a, b) => compareStrings(a.date, b.date) || toMinutes(a.start) - toMinutes(b.start) || compareStrings(a.id, b.id));
    let news = proposed.filter((s) => s.taskId === taskId);

    // Identical position and length: nothing to do.
    const same = (o: ExistingSession, n: ProposedSession) =>
      o.date === n.date && toMinutes(o.start) === toMinutes(n.start) && o.durationMinutes === n.durationMinutes;
    const keptOld = new Set<ExistingSession>();
    const keptNew = new Set<ProposedSession>();
    for (const o of olds) {
      const n = news.find((x) => !keptNew.has(x) && same(o, x));
      if (n) {
        keptOld.add(o);
        keptNew.add(n);
        unchanged++;
      }
    }
    olds = olds.filter((o) => !keptOld.has(o));
    news = news.filter((n) => !keptNew.has(n));

    const pairs = Math.min(olds.length, news.length);
    for (let i = 0; i < pairs; i++) {
      const o = olds[i];
      const n = news[i];
      moved.push({
        sessionId: o.id,
        taskId,
        from: { date: o.date, start: o.start.slice(0, 5), durationMinutes: o.durationMinutes },
        to: { date: n.date, start: n.start, end: n.end, durationMinutes: n.durationMinutes, reason: n.reason },
      });
    }
    removed.push(...olds.slice(pairs));
    added.push(...news.slice(pairs));
  }
  return { added, moved, removed, unchanged };
}

// ---------------------------------------------------------------------------
// Plain-English explanation
// ---------------------------------------------------------------------------

function titles(input: RescheduleInput): Map<string, string> {
  return new Map(input.tasks.map((t) => [t.id, t.title]));
}

function listDates(dates: string[]): string {
  const unique = [...new Set(dates)].sort(compareStrings).map(shortDate);
  if (unique.length <= 1) return unique.join("");
  return `${unique.slice(0, -1).join(", ")} and ${unique[unique.length - 1]}`;
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

function explain(args: {
  missed: ExistingSession[];
  unfinished: number;
  strategy: "gaps" | "replan";
  added: ProposedSession[];
  moved: SessionMove[];
  removed: ExistingSession[];
  unschedulable: UnschedulableWork[];
  protectedCount: number;
  taskTitles: Map<string, string>;
}): string {
  const { missed, unfinished, strategy, added, moved, removed, unschedulable, protectedCount, taskTitles } = args;
  if (missed.length === 0 || unfinished === 0) {
    return "There was no unfinished work from missed sessions, so your plan stays as it is.";
  }

  const partial = missed.filter((s) => s.status === "partial").length;
  const what =
    partial === 0
      ? `You missed ${plural(missed.length, "session")}`
      : partial === missed.length
        ? `You only partly finished ${plural(missed.length, "session")}`
        : `You missed or only partly finished ${plural(missed.length, "session")}`;
  const names = [...new Set(missed.map((s) => taskTitles.get(s.taskId) ?? "a task"))];
  const nameList = names.length <= 2 ? names.join(" and ") : `${names.slice(0, 2).join(", ")} and ${names.length - 2} more`;
  const sentences = [`${what} (${nameList}), leaving ${formatMinutes(unfinished)} unfinished.`];

  const newDates = [...added.map((s) => s.date), ...moved.map((m) => m.to.date)];
  if (strategy === "gaps") {
    if (added.length > 0) {
      sentences.push(
        `StudyFlow fitted it into free time on ${listDates(added.map((s) => s.date))}` +
          (new Set(added.map((s) => s.date)).size > 1 ? ", spreading it out rather than piling it onto one day," : ",") +
          " without moving any of your other sessions.",
      );
    }
  } else {
    const changes = [
      added.length && `${added.length} added`,
      moved.length && `${moved.length} moved`,
      removed.length && `${removed.length} removed`,
    ].filter(Boolean);
    sentences.push(
      `There wasn't enough free time to slot it in as it was, so StudyFlow rebuilt your flexible sessions` +
        (changes.length ? ` (${changes.join(", ")})` : "") +
        (newDates.length ? `, with the changes on ${listDates(newDates)}.` : "."),
    );
  }

  if (protectedCount > 0) {
    sentences.push(`Your ${plural(protectedCount, "fixed or manual session")} ${protectedCount === 1 ? "was" : "were"} not touched.`);
  }

  const late = unschedulable.filter((u) => u.kind === "not_enough_time");
  if (late.length > 0) {
    const total = late.reduce((sum, u) => sum + u.minutes, 0);
    sentences.push(
      `However, ${formatMinutes(total)} of ${late.map((u) => u.title).join(", ")} can't fit before ${late.length === 1 ? "its deadline" : "their deadlines"}: ` +
        "add study time, move a deadline or lower an estimate.",
    );
  }
  return sentences.join(" ");
}
