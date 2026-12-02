/**
 * Wall-clock time helpers for Postgres `time` values ("HH:MM" or "HH:MM:SS").
 * "24:00" means end of day, so 00:00-24:00 is "all day". Pure, unit-tested.
 */

const TIME = /^([01]\d|2[0-3]):([0-5]\d)(:[0-5]\d)?$|^24:00(:00)?$/;

export const END_OF_DAY = "24:00";

export function isClockTime(value: string): boolean {
  return TIME.test(value);
}

/** "16:00:00" -> "16:00" */
export function toHHMM(time: string): string {
  return time.slice(0, 5);
}

/** Minutes since midnight: "16:30" -> 990, "24:00" -> 1440. */
export function minutesOfDay(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}

export function isAllDay(start: string, end: string): boolean {
  return minutesOfDay(start) === 0 && minutesOfDay(end) === 24 * 60;
}

/** "16:00–18:30", or "All day". */
export function formatTimeRange(start: string, end: string): string {
  if (isAllDay(start, end)) return "All day";
  return `${toHHMM(start)}–${toHHMM(end)}`;
}

export type TimeRange = { start_time: string; end_time: string };

/** True if two ranges share any time (touching end-to-start is not an overlap). */
export function rangesOverlap(a: TimeRange, b: TimeRange): boolean {
  return (
    minutesOfDay(a.start_time) < minutesOfDay(b.end_time) &&
    minutesOfDay(b.start_time) < minutesOfDay(a.end_time)
  );
}

/** The first existing range on the same weekday that overlaps `candidate`, if any. */
export function findOverlap<T extends TimeRange & { weekday: number; id?: string }>(
  candidate: TimeRange & { weekday: number; id?: string },
  existing: T[],
): T | undefined {
  return existing.find(
    (slot) =>
      slot.weekday === candidate.weekday &&
      (candidate.id === undefined || slot.id !== candidate.id) &&
      rangesOverlap(slot, candidate),
  );
}

export function rangeMinutes(range: TimeRange): number {
  return minutesOfDay(range.end_time) - minutesOfDay(range.start_time);
}
