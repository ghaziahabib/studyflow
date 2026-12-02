/**
 * Timezone rules for StudyFlow:
 * - Store instants as UTC (`timestamptz` in Postgres, ISO strings / Date in TS).
 * - Render every date/time in the student's IANA timezone, always passing it
 *   explicitly. Never call toLocaleString()/toLocaleDateString() without one.
 *
 * Pure module: safe on server and client, unit-tested.
 */

export const TZ_COOKIE = "sf_tz";
export const DEFAULT_TZ = "UTC";

export function isValidTimeZone(tz: unknown): tz is string {
  if (typeof tz !== "string" || tz.length === 0 || tz.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function normaliseTimeZone(tz: unknown): string {
  return isValidTimeZone(tz) ? tz : DEFAULT_TZ;
}

type DateInput = Date | string | number;

function toDate(value: DateInput): Date {
  return value instanceof Date ? value : new Date(value);
}

/** e.g. "Thu, 3 Dec 2026" */
export function formatDate(value: DateInput, timeZone: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone,
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(toDate(value));
}

/** e.g. "14:30" (24-hour clock, the norm for Cambridge exam timetables) */
export function formatTime(value: DateInput, timeZone: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(toDate(value));
}

/** e.g. "Thu, 3 Dec 2026, 14:30" */
export function formatDateTime(value: DateInput, timeZone: string): string {
  return `${formatDate(value, timeZone)}, ${formatTime(value, timeZone)}`;
}
