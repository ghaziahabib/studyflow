import { describe, expect, it } from "vitest";
import type { AvailabilitySlot, BlockedEvent, Profile, StudySession, Subject, Task } from "@/lib/db/types";
import { pastPaperAverages, toPlanInput, type PlanData } from "./engine-input";
import { previewFromData } from "./preview";
import {
  blockedOn,
  describeConflicts,
  endTime,
  findConflicts,
  parseTimetableParams,
  timetableHref,
  weekDates,
  weekStart,
} from "./timetable";

// Monday 7 Dec 2026, 15:00 local.
const TODAY = "2026-12-07";
const ts = { created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-01T00:00:00Z" };
const U = "00000000-0000-4000-8000-000000000000";

const profile: Profile = {
  id: "p1", user_id: U, name: "Sam", level: "A", timezone: "Asia/Karachi",
  max_daily_minutes: 120, session_minutes: 45, break_minutes: 10, buffer_percent: 0, rest_days: [0],
  onboarded_at: null, ...ts,
} as Profile;

const subject = (id: string, extra: Partial<Subject> = {}): Subject =>
  ({ id, user_id: U, name: id, board: "Cambridge International", level: "A", syllabus_code: null, exam_date: null,
     target_grade: null, colour: "#0d9488", ...ts, ...extra }) as Subject;

const task = (id: string, extra: Partial<Task> = {}): Task =>
  ({ id, user_id: U, subject_id: "maths", title: `Task ${id}`, type: "assignment", deadline: "2026-12-11",
     estimated_minutes: 90, difficulty: 3, confidence: null, priority_boost: 0, status: "todo", minutes_completed: 0,
     notes: null, ...ts, ...extra }) as Task;

const slot = (weekday: number, start = "16:00:00", end = "19:00:00"): AvailabilitySlot =>
  ({ id: `a${weekday}`, user_id: U, weekday, start_time: start, end_time: end, ...ts }) as AvailabilitySlot;

const blocked = (extra: Partial<BlockedEvent>): BlockedEvent =>
  ({ id: "b1", user_id: U, title: "Football", kind: "sport", weekday: null, event_date: null,
     start_time: "17:00:00", end_time: "18:00:00", ...ts, ...extra }) as BlockedEvent;

const session = (id: string, extra: Partial<StudySession> = {}): StudySession =>
  ({ id, user_id: U, task_id: "t1", subject_id: "maths", date: "2026-12-08", start_time: "16:00:00",
     duration_minutes: 45, source: "auto", is_fixed: false, status: "planned", actual_minutes: null, notes: null,
     type: "assignment", plan_batch_id: null, ...ts, ...extra }) as StudySession;

function data(extra: Partial<PlanData> = {}): PlanData {
  return {
    profile,
    subjects: [subject("maths", { colour: "#4f46e5" }), subject("physics")],
    tasks: [task("t1"), task("t2", { subject_id: "physics", deadline: "2026-12-09" })],
    availability: [1, 2, 3, 4, 5, 6].map((d) => slot(d)),
    blocked: [],
    sessions: [],
    pastPlanned: [],
    unhandled: [],
    pastPapers: [],
    ...extra,
  };
}

describe("toPlanInput", () => {
  it("maps database rows to scheduler input", () => {
    const input = toPlanInput(
      data({
        blocked: [blocked({ weekday: 3 })],
        sessions: [session("s1", { is_fixed: true, source: "manual" })],
        pastPapers: [{ subject_id: "maths", marks: 30, total_marks: 60 }],
      }),
      TODAY,
      "15:00",
    );
    expect(input.profile).toEqual({ maxDailyMinutes: 120, sessionMinutes: 45, breakMinutes: 10, bufferPercent: 0, restDays: [0] });
    expect(input.availability[0]).toEqual({ weekday: 1, start: "16:00", end: "19:00" }); // seconds dropped
    expect(input.blocked[0]).toMatchObject({ weekday: 3, date: null, start: "17:00", end: "18:00" });
    expect(input.existingSessions[0]).toMatchObject({ start: "16:00", source: "manual", isFixed: true });
    expect(input.subjects.find((s) => s.id === "maths")?.pastPaperAverage).toBe(50);
    expect(input.subjects.find((s) => s.id === "physics")?.pastPaperAverage).toBeNull();
    expect(input.nowTime).toBe("15:00");
  });

  it("falls back to the default limits when the profile is missing", () => {
    expect(toPlanInput(data({ profile: null }), TODAY).profile).toEqual({
      maxDailyMinutes: 180, sessionMinutes: 45, breakMinutes: 10, bufferPercent: 15, restDays: [],
    });
  });

  it("averages past papers as percentages, skipping incomplete ones", () => {
    const avg = pastPaperAverages([
      { subject_id: "a", marks: 40, total_marks: 50 }, // 80%
      { subject_id: "a", marks: 20, total_marks: 40 }, // 50%
      { subject_id: "a", marks: null, total_marks: 40 },
      { subject_id: "b", marks: 10, total_marks: null },
    ]);
    expect(avg.get("a")).toBe(65);
    expect(avg.has("b")).toBe(false);
  });
});

describe("previewFromData", () => {
  it("groups sessions by day with subject names and colours", () => {
    const preview = previewFromData(data(), TODAY, "15:00", "batch-1");
    expect(preview.batchId).toBe("batch-1");
    expect(preview.problems).toEqual([]);
    expect(preview.sessionCount).toBe(4);
    expect(preview.days.map((d) => d.date)).toEqual([TODAY, "2026-12-08"]);
    const first = preview.days[0].sessions[0];
    // Physics is due sooner, so it goes first.
    expect(first).toMatchObject({ taskTitle: "Task t2", subjectName: "physics", colour: "#0d9488", start: "16:00", end: "16:45" });
    expect(preview.days[0].minutes).toBe(preview.days[0].sessions.reduce((sum, s) => sum + s.durationMinutes, 0));
    expect(preview.priorities[0].taskId).toBe("t2");
    expect(preview.priorities[0].breakdown.total).toBeGreaterThan(0);
  });

  it("counts the sessions a save would replace and keep", () => {
    const preview = previewFromData(
      data({
        sessions: [
          session("flex"), // future auto: replaced
          session("today-later", { date: TODAY, start_time: "17:00:00" }), // later today: replaced
          session("today-earlier", { date: TODAY, start_time: "09:00:00" }), // already started: kept as history
          session("fixed", { is_fixed: true, date: "2026-12-09" }),
          session("manual", { source: "manual", date: "2026-12-10" }),
          session("done", { status: "completed", date: TODAY, start_time: "10:00:00" }),
        ],
      }),
      TODAY,
      "15:00",
      "b",
    );
    expect(preview.replacing).toBe(2);
    expect(preview.keeping).toBe(2);
  });

  it("reports work that can't fit, and missing setup", () => {
    const tight = previewFromData(data({ tasks: [task("big", { estimated_minutes: 900, deadline: "2026-12-09" })] }), TODAY, "15:00", "b");
    expect(tight.problems).toHaveLength(1);
    expect(tight.problems[0]).toMatchObject({ taskId: "big", kind: "not_enough_time", subjectName: "maths", colour: "#4f46e5" });

    expect(previewFromData(data({ tasks: [] }), TODAY, "15:00", "b").notices[0]).toMatch(/no open tasks/);
    expect(previewFromData(data({ availability: [] }), TODAY, "15:00", "b").notices[0]).toMatch(/study times in Settings/);
  });
});

describe("timetable helpers", () => {
  it("finds the Monday of a week", () => {
    expect(weekStart("2026-12-07")).toBe("2026-12-07"); // Monday
    expect(weekStart("2026-12-13")).toBe("2026-12-07"); // Sunday belongs to the week before
    expect(weekStart("2027-01-01")).toBe("2026-12-28"); // across a year
    expect(weekDates("2026-12-07")).toEqual([
      "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13",
    ]);
  });

  it("reads the view and date from the URL, defaulting to this week", () => {
    expect(parseTimetableParams({}, TODAY)).toEqual({ view: "week", date: TODAY, status: "all" });
    expect(parseTimetableParams({ view: "day", date: "2026-12-10" }, TODAY)).toMatchObject({ view: "day", date: "2026-12-10" });
    expect(parseTimetableParams({ view: "month", date: "2026-02-30" }, TODAY)).toMatchObject({ view: "week", date: TODAY });
    expect(parseTimetableParams({ view: "history", status: "missed" }, TODAY)).toMatchObject({ view: "history", status: "missed" });
    expect(parseTimetableParams({ view: "history", status: "nope" }, TODAY).status).toBe("all");
    expect(parseTimetableParams({ date: ["2026-12-20", "x"] }, TODAY).date).toBe("2026-12-20");
  });

  it("builds clean links for the current period", () => {
    expect(timetableHref("week", "2026-12-09", TODAY)).toBe("/app/timetable"); // same week as today
    expect(timetableHref("week", "2026-12-14", TODAY)).toBe("/app/timetable?date=2026-12-14");
    expect(timetableHref("day", TODAY, TODAY)).toBe("/app/timetable?view=day");
    expect(timetableHref("day", "2026-12-08", TODAY)).toBe("/app/timetable?view=day&date=2026-12-08");
    expect(timetableHref("history", "2026-12-08", TODAY)).toBe("/app/timetable?view=history");
  });

  it("knows which blocked events apply on a date", () => {
    const events = [
      blocked({ id: "wed", weekday: 3 }),
      blocked({ id: "once", event_date: "2026-12-09", start_time: "09:00:00", end_time: "12:00:00" }),
      blocked({ id: "thu", weekday: 4 }),
    ];
    expect(blockedOn("2026-12-09", events).map((e) => e.id)).toEqual(["once", "wed"]); // Wednesday, by start time
    expect(blockedOn("2026-12-07", events)).toEqual([]);
  });

  it("finds overlaps with blocked time and other sessions, but not with itself or missed sessions", () => {
    const events = [blocked({ weekday: 1 })]; // Mondays 17:00-18:00
    const sessions = [
      session("a", { date: TODAY, start_time: "16:00:00", duration_minutes: 45 }),
      session("b", { date: TODAY, start_time: "18:00:00", status: "missed" }),
      session("me", { date: TODAY, start_time: "16:30:00" }),
    ];
    const conflicts = findConflicts({ date: TODAY, start: "16:30", durationMinutes: 60, id: "me" }, sessions, events, (s) => `session ${s.id}`);
    expect(conflicts).toEqual([
      { kind: "blocked", label: "Football", start: "17:00", end: "18:00" },
      { kind: "session", label: "session a", start: "16:00", end: "16:45" },
    ]);
    expect(describeConflicts(conflicts)).toBe("Overlaps Football (17:00–18:00) and session a (16:00–16:45).");
    // Touching end-to-start is fine.
    expect(findConflicts({ date: TODAY, start: "16:45", durationMinutes: 15, id: "me" }, sessions, events)).toEqual([]);
    expect(describeConflicts([])).toBeUndefined();
  });

  it("computes end times", () => {
    expect(endTime("16:30", 45)).toBe("17:15");
    expect(endTime("23:00", 60)).toBe("24:00");
  });
});
