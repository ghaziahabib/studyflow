/**
 * Step 1: work out how much study time each day really has.
 *
 * For every day in the horizon:
 *   free intervals = availability slots for that weekday
 *                    - blocked events (weekly and one-off)
 *                    - sessions we must keep (plus a break either side)
 *                    - the part of today that has already passed
 *   (rest days have no free time at all)
 *
 *   budget = min( free time x (1 - buffer%),  max_daily_minutes - minutes already kept that day )
 *
 * The budget is how many minutes of study the planner may add that day; the
 * rest of the free time stays empty on purpose.
 */
import { weekdayOf } from "../dates";
import { PLANNING } from "./config";
import {
  addDays,
  ceilTo,
  compareStrings,
  floorTo,
  mergeIntervals,
  subtractInterval,
  toMinutes,
  totalMinutes,
  type Interval,
} from "./intervals";
import type { ExistingSession, ISODate, PlanInput } from "./types";

/** A session that occupies time on a day and is never changed by this run. */
export type KeptSession = {
  id: string;
  taskId: string;
  subjectId: string;
  start: number;
  end: number;
  /** Minutes counted against the daily maximum. */
  countedMinutes: number;
};

export type DayCapacity = {
  date: ISODate;
  index: number;
  weekday: number;
  isRestDay: boolean;
  /** Free intervals still open for new sessions (mutated while placing). */
  free: Interval[];
  /** Free minutes before the buffer and cap were applied. */
  freeMinutes: number;
  /** Minutes deliberately kept empty on this day. */
  bufferMinutes: number;
  /** Study minutes the planner may still add (mutated while placing). */
  budget: number;
  /** Fixed/manual/completed sessions on this day, in time order. */
  kept: KeptSession[];
};

/**
 * Which existing sessions are kept as they are (they occupy time and count
 * toward the daily cap): fixed ones, manual ones, and ones already studied.
 * Flexible future auto sessions are not kept: the planner replaces them.
 * Missed sessions are history and occupy nothing.
 */
export function isKeptSession(s: ExistingSession, today: ISODate): boolean {
  if (s.status === "missed") return false;
  if (s.status === "completed" || s.status === "partial") return true;
  // planned:
  if (s.date < today) return false; // stale plan from the past; ignored
  return s.isFixed || s.source === "manual";
}

export function buildDays(input: PlanInput, horizonDays: number, keptSessions: ExistingSession[]): DayCapacity[] {
  const { profile, today } = input;
  const step = PLANNING.slotGranularityMinutes;
  const nowMinutes = input.nowTime ? ceilTo(toMinutes(input.nowTime), step) : 0;

  const days: DayCapacity[] = [];
  for (let index = 0; index < horizonDays; index++) {
    const date = addDays(today, index);
    const weekday = weekdayOf(date);
    const isRestDay = profile.restDays.includes(weekday);

    const kept: KeptSession[] = keptSessions
      .filter((s) => s.date === date)
      .map((s) => {
        const start = toMinutes(s.start);
        return {
          id: s.id,
          taskId: s.taskId,
          subjectId: s.subjectId,
          start,
          end: start + s.durationMinutes,
          countedMinutes: s.status === "planned" ? s.durationMinutes : (s.actualMinutes ?? s.durationMinutes),
        };
      })
      .sort((a, b) => a.start - b.start || compareStrings(a.id, b.id));

    let free: Interval[] = [];
    if (!isRestDay) {
      free = mergeIntervals(
        input.availability
          .filter((a) => a.weekday === weekday)
          .map((a) => ({ start: toMinutes(a.start), end: toMinutes(a.end) })),
      );
      for (const b of input.blocked) {
        if (b.weekday === weekday || b.date === date) {
          free = subtractInterval(free, { start: toMinutes(b.start), end: toMinutes(b.end) });
        }
      }
      for (const k of kept) {
        free = subtractInterval(free, { start: k.start - profile.breakMinutes, end: k.end + profile.breakMinutes });
      }
      if (index === 0 && nowMinutes > 0) free = subtractInterval(free, { start: 0, end: nowMinutes });
      // Gaps too short for any session are not free time in practice.
      free = free.filter((i) => i.end - i.start >= PLANNING.minSessionMinutes);
    }

    const freeMinutes = totalMinutes(free);
    const afterBuffer = floorTo(freeMinutes * (1 - profile.bufferPercent / 100), step);
    const keptMinutes = kept.reduce((sum, k) => sum + k.countedMinutes, 0);
    const capLeft = Math.max(0, profile.maxDailyMinutes - keptMinutes);

    days.push({
      date,
      index,
      weekday,
      isRestDay,
      free,
      freeMinutes,
      bufferMinutes: freeMinutes - afterBuffer,
      budget: Math.min(afterBuffer, capLeft),
      kept,
    });
  }
  return days;
}
