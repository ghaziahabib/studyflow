/**
 * Calendar helpers for the Timetable page: weeks, URL state, what is blocked
 * on a day, and overlap warnings for sessions. Pure, unit-tested, and free of
 * Intl so the same output renders on server and client.
 */
import { minutesOfDay, toHHMM } from "@/lib/clock";
import { addDays, isIsoDate, weekdayOf } from "@/lib/dates";
import type { BlockedEvent, StudySession } from "@/lib/db/types";

export type TimetableView = "week" | "day" | "history";

export type HistoryStatus = "all" | "completed" | "partial" | "missed" | "planned";
const HISTORY_STATUSES: HistoryStatus[] = ["all", "completed", "partial", "missed", "planned"];

/** Monday of the week containing `date` (weeks run Monday to Sunday). */
export function weekStart(date: string): string {
  const offset = (weekdayOf(date) + 6) % 7; // Mon 0 ... Sun 6
  return addDays(date, -offset);
}

export function weekDates(monday: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

/** URL search params -> a valid view and anchor date (falls back to today). */
export function parseTimetableParams(
  params: Record<string, string | string[] | undefined>,
  today: string,
): { view: TimetableView; date: string; status: HistoryStatus } {
  const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const rawView = first(params.view);
  const view: TimetableView = rawView === "day" || rawView === "history" ? rawView : "week";
  const raw = first(params.date);
  const rawStatus = first(params.status) as HistoryStatus | undefined;
  return {
    view,
    date: raw && isIsoDate(raw) ? raw : today,
    status: rawStatus && HISTORY_STATUSES.includes(rawStatus) ? rawStatus : "all",
  };
}

/** Link to a view of the timetable. Today's week/day gets the clean URL. */
export function timetableHref(view: TimetableView, date: string, today: string): string {
  if (view === "history") return "/app/timetable?view=history";
  const query = new URLSearchParams();
  if (view === "day") query.set("view", "day");
  const isCurrent = view === "day" ? date === today : weekStart(date) === weekStart(today);
  if (!isCurrent) query.set("date", date);
  const qs = query.toString();
  return qs ? `/app/timetable?${qs}` : "/app/timetable";
}

/** "16:30" + 45 -> "17:15" (sessions never cross midnight, so no wrap). */
export function endTime(start: string, durationMinutes: number): string {
  const end = minutesOfDay(start) + durationMinutes;
  return `${String(Math.floor(end / 60)).padStart(2, "0")}:${String(end % 60).padStart(2, "0")}`;
}

/** Blocked events that apply on `date` (weekly ones on that weekday, one-offs on that date), by start time. */
export function blockedOn(date: string, blocked: BlockedEvent[]): BlockedEvent[] {
  const weekday = weekdayOf(date);
  return blocked
    .filter((b) => b.event_date === date || (b.event_date === null && b.weekday === weekday))
    .sort((a, b) => minutesOfDay(a.start_time) - minutesOfDay(b.start_time));
}

export function sessionsOn(date: string, sessions: StudySession[]): StudySession[] {
  return sessions
    .filter((s) => s.date === date)
    .sort((a, b) => minutesOfDay(a.start_time) - minutesOfDay(b.start_time) || (a.id < b.id ? -1 : 1));
}

export type Conflict = { kind: "blocked" | "session"; label: string; start: string; end: string };

/**
 * Everything a proposed session would overlap: blocked events and other
 * sessions that day (missed ones don't occupy time). Used to warn, not block.
 */
export function findConflicts(
  candidate: { date: string; start: string; durationMinutes: number; id?: string },
  sessions: Pick<StudySession, "id" | "date" | "start_time" | "duration_minutes" | "status">[],
  blocked: BlockedEvent[],
  sessionLabel: (s: { id: string }) => string = () => "another session",
): Conflict[] {
  const start = minutesOfDay(candidate.start);
  const end = start + candidate.durationMinutes;
  const overlaps = (s: number, e: number) => start < e && s < end;
  const out: Conflict[] = [];

  for (const b of blockedOn(candidate.date, blocked)) {
    if (overlaps(minutesOfDay(b.start_time), minutesOfDay(b.end_time))) {
      out.push({ kind: "blocked", label: b.title, start: toHHMM(b.start_time), end: toHHMM(b.end_time) });
    }
  }
  for (const s of sessions) {
    if (s.date !== candidate.date || s.id === candidate.id || s.status === "missed") continue;
    const sStart = minutesOfDay(s.start_time);
    if (overlaps(sStart, sStart + s.duration_minutes)) {
      out.push({
        kind: "session",
        label: sessionLabel(s),
        start: toHHMM(s.start_time),
        end: endTime(toHHMM(s.start_time), s.duration_minutes),
      });
    }
  }
  return out;
}

/** "Overlaps Football (17:00–18:00) and Physics worksheet (16:30–17:15)." */
export function describeConflicts(conflicts: Conflict[]): string | undefined {
  if (conflicts.length === 0) return undefined;
  const items = conflicts.map((c) => `${c.label} (${c.start}–${c.end})`);
  const list = items.length === 1 ? items[0] : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
  return `Overlaps ${list}.`;
}
