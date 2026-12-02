/**
 * Minute-of-day intervals and calendar arithmetic used by the scheduler.
 * An interval [start, end) is in minutes since midnight (0..1440).
 */
import { minutesOfDay } from "../clock";
import type { Clock, ISODate } from "./types";

export type Interval = { start: number; end: number };

export function toMinutes(time: Clock): number {
  return minutesOfDay(time);
}

/** 990 -> "16:30", 1440 -> "24:00". */
export function toClock(minutes: number): Clock {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function addDays(date: ISODate, days: number): ISODate {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Sorts and merges overlapping or touching intervals. */
export function mergeIntervals(intervals: Interval[]): Interval[] {
  const sorted = intervals
    .filter((i) => i.end > i.start)
    .sort((a, b) => a.start - b.start || a.end - b.end);
  const out: Interval[] = [];
  for (const i of sorted) {
    const last = out[out.length - 1];
    if (last && i.start <= last.end) last.end = Math.max(last.end, i.end);
    else out.push({ ...i });
  }
  return out;
}

/** Removes `cut` from every interval in `from`. */
export function subtractInterval(from: Interval[], cut: Interval): Interval[] {
  const out: Interval[] = [];
  for (const i of from) {
    if (cut.end <= i.start || cut.start >= i.end) {
      out.push(i);
      continue;
    }
    if (cut.start > i.start) out.push({ start: i.start, end: cut.start });
    if (cut.end < i.end) out.push({ start: cut.end, end: i.end });
  }
  return out;
}

export function totalMinutes(intervals: Interval[]): number {
  return intervals.reduce((sum, i) => sum + (i.end - i.start), 0);
}

/** Rounds up / down to the slot grid (e.g. 5 minutes). */
export function ceilTo(value: number, step: number): number {
  return Math.ceil(value / step) * step;
}
export function floorTo(value: number, step: number): number {
  return Math.floor(value / step) * step;
}

/**
 * Plain code-point string comparison. Used for every tie-break instead of
 * localeCompare, whose result can depend on the runtime's locale data; the
 * scheduler must give identical output everywhere.
 */
export function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
