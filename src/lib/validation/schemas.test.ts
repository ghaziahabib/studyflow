import { describe, expect, it } from "vitest";
import {
  availabilitySchema,
  blockedEventSchema,
  fieldErrors,
  formValues,
  profileSchema,
  savePlanSchema,
  sessionSchema,
  studyLimitsSchema,
  subjectSchema,
  taskSchema,
} from "./schemas";

function fd(entries: [string, string][]): FormData {
  const f = new FormData();
  for (const [k, v] of entries) f.append(k, v);
  return f;
}

const SUBJECT_ID = "3f1c2a7e-8b4d-4c1e-9f2a-1b2c3d4e5f60";

describe("formValues", () => {
  it("collects repeated keys as arrays and defaults missing arrays to []", () => {
    const v = formValues(fd([["weekdays", "1"], ["weekdays", "3"], ["name", "x"]]), ["weekdays", "rest_days"]);
    expect(v).toEqual({ weekdays: ["1", "3"], name: "x", rest_days: [] });
  });
});

describe("profileSchema", () => {
  it("accepts a valid profile and turns blanks into null", () => {
    expect(profileSchema.parse({ name: "  ", level: "", timezone: "Asia/Karachi" })).toEqual({
      name: null,
      level: null,
      timezone: "Asia/Karachi",
    });
  });

  it("rejects an unknown timezone or level", () => {
    const r = profileSchema.safeParse({ name: "Ayesha", level: "B", timezone: "Mars/Base" });
    expect(r.success).toBe(false);
    if (!r.success) expect(Object.keys(fieldErrors(r.error)).sort()).toEqual(["level", "timezone"]);
  });
});

describe("studyLimitsSchema", () => {
  const base = { max_daily_hours: "3", max_daily_mins: "0", session_minutes: "45", break_minutes: "10", buffer_percent: "15" };

  it("combines hours and minutes and dedupes rest days", () => {
    expect(studyLimitsSchema.parse({ ...base, max_daily_mins: "30", rest_days: ["5", "0", "5"] })).toEqual({
      max_daily_minutes: 210,
      session_minutes: 45,
      break_minutes: 10,
      buffer_percent: 15,
      rest_days: [0, 5],
    });
  });

  it("rejects a session longer than the daily maximum", () => {
    const r = studyLimitsSchema.safeParse({ ...base, max_daily_hours: "0", max_daily_mins: "40", session_minutes: "45", rest_days: [] });
    expect(r.success).toBe(false);
    if (!r.success) expect(fieldErrors(r.error).session_minutes).toMatch(/longer than your daily maximum/);
  });

  it("rejects resting all seven days and buffers over 50%", () => {
    const r = studyLimitsSchema.safeParse({ ...base, buffer_percent: "60", rest_days: ["0", "1", "2", "3", "4", "5", "6"] });
    expect(r.success).toBe(false);
    if (!r.success) expect(Object.keys(fieldErrors(r.error)).sort()).toEqual(["buffer_percent", "rest_days"]);
  });
});

describe("subjectSchema", () => {
  it("applies the default board and nulls optional fields", () => {
    expect(subjectSchema.parse({ name: " Physics ", board: "", level: "A", syllabus_code: "9702", exam_date: "", target_grade: "", colour: "#0284c7" })).toEqual({
      name: "Physics",
      board: "Cambridge International",
      level: "A",
      syllabus_code: "9702",
      exam_date: null,
      target_grade: null,
      colour: "#0284c7",
    });
  });

  it("requires a name and a hex colour", () => {
    const r = subjectSchema.safeParse({ name: "", colour: "blue" });
    expect(r.success).toBe(false);
    if (!r.success) expect(Object.keys(fieldErrors(r.error)).sort()).toEqual(["colour", "name"]);
  });
});

describe("taskSchema", () => {
  const base = {
    subject_id: SUBJECT_ID,
    title: "Kinematics worksheet",
    type: "assignment",
    deadline: "2026-12-11",
    est_hours: "1",
    est_minutes: "30",
    difficulty: "3",
    confidence: "",
    priority_boost: "0",
    notes: "",
  };

  it("converts hours + minutes to estimated_minutes", () => {
    const v = taskSchema.parse(base);
    expect(v.estimated_minutes).toBe(90);
    expect(v.confidence).toBeNull();
    expect(v.notes).toBeNull();
    expect(v).not.toHaveProperty("est_hours");
  });

  it("rejects zero time, a missing subject and out-of-range ratings", () => {
    const r = taskSchema.safeParse({ ...base, subject_id: "", est_hours: "0", est_minutes: "0", difficulty: "6", priority_boost: "3" });
    expect(r.success).toBe(false);
    // The total-time rule runs only once the fields themselves are valid.
    if (!r.success) expect(Object.keys(fieldErrors(r.error)).sort()).toEqual(["difficulty", "priority_boost", "subject_id"]);
    const zero = taskSchema.safeParse({ ...base, est_hours: "0", est_minutes: "0" });
    expect(zero.success).toBe(false);
    if (!zero.success) expect(fieldErrors(zero.error).est_hours).toMatch(/between 5 minutes and 100 hours/);
  });

  it("rejects an invalid deadline", () => {
    expect(taskSchema.safeParse({ ...base, deadline: "2026-02-30" }).success).toBe(false);
  });
});

describe("availabilitySchema", () => {
  it("accepts several days and treats an end of 00:00 as midnight", () => {
    expect(availabilitySchema.parse({ weekdays: ["1", "2", "1"], start_time: "20:00", end_time: "00:00" })).toEqual({
      weekdays: [1, 2],
      start_time: "20:00",
      end_time: "24:00",
    });
  });

  it("rejects an end before the start and an empty day list", () => {
    const r = availabilitySchema.safeParse({ weekdays: [], start_time: "18:00", end_time: "16:00" });
    expect(r.success).toBe(false);
    if (!r.success) expect(Object.keys(fieldErrors(r.error))).toContain("weekdays");
    const r2 = availabilitySchema.safeParse({ weekdays: ["1"], start_time: "18:00", end_time: "16:00" });
    expect(r2.success).toBe(false);
    if (!r2.success) expect(fieldErrors(r2.error).end_time).toMatch(/after the start/);
  });
});

describe("blockedEventSchema", () => {
  it("builds a weekly event", () => {
    expect(blockedEventSchema.parse({ title: "School", kind: "school", repeat: "weekly", weekday: "1", start_time: "08:00", end_time: "14:30" })).toEqual({
      title: "School",
      kind: "school",
      weekday: 1,
      event_date: null,
      start_time: "08:00",
      end_time: "14:30",
    });
  });

  it("builds an all-day one-off event and ignores a stray weekday", () => {
    expect(blockedEventSchema.parse({ title: "Cousin's wedding", kind: "family", repeat: "once", weekday: "3", event_date: "2027-01-02", all_day: "on" })).toEqual({
      title: "Cousin's wedding",
      kind: "family",
      weekday: null,
      event_date: "2027-01-02",
      start_time: "00:00",
      end_time: "24:00",
    });
  });

  it("requires a date for one-off events and times unless all day", () => {
    const r = blockedEventSchema.safeParse({ title: "Match", kind: "sport", repeat: "once" });
    expect(r.success).toBe(false);
    if (!r.success) expect(Object.keys(fieldErrors(r.error)).sort()).toEqual(["end_time", "event_date", "start_time"]);
  });
});

describe("sessionSchema", () => {
  const base = { task_id: SUBJECT_ID, date: "2026-12-08", start_time: "16:00", dur_hours: "1", dur_minutes: "15", type: "past_paper" };

  it("builds a session, combining the duration and reading the fixed checkbox", () => {
    expect(sessionSchema.parse({ ...base, is_fixed: "on", notes: " " })).toEqual({
      task_id: SUBJECT_ID, date: "2026-12-08", start_time: "16:00", type: "past_paper",
      is_fixed: true, notes: null, duration_minutes: 75,
    });
    expect(sessionSchema.parse(base).is_fixed).toBe(false); // unticked checkboxes aren't posted
  });

  it("rejects a missing task, a zero duration and sessions past midnight", () => {
    const missing = sessionSchema.safeParse({ ...base, task_id: "" });
    expect(missing.success).toBe(false);
    if (!missing.success) expect(fieldErrors(missing.error).task_id).toBe("Choose a task.");

    const zero = sessionSchema.safeParse({ ...base, dur_hours: "0", dur_minutes: "0" });
    expect(zero.success).toBe(false);
    if (!zero.success) expect(fieldErrors(zero.error).dur_hours).toMatch(/between 5 minutes/);

    const late = sessionSchema.safeParse({ ...base, start_time: "23:30", dur_hours: "1", dur_minutes: "0" });
    expect(late.success).toBe(false);
    if (!late.success) expect(fieldErrors(late.error).dur_hours).toBe("A session must end by midnight.");
  });
});

describe("savePlanSchema", () => {
  const batchId = "9b2f6a3e-1c4d-4e5f-8a7b-0c1d2e3f4a5b";
  it("accepts a previewed plan and normalises times", () => {
    const r = savePlanSchema.parse({
      batchId,
      sessions: [{ taskId: SUBJECT_ID, date: "2026-12-08", start: "16:00:00", durationMinutes: 45 }],
    });
    expect(r.sessions[0].start).toBe("16:00");
  });

  it("rejects bad ids, dates and durations", () => {
    expect(savePlanSchema.safeParse({ batchId: "nope", sessions: [] }).success).toBe(false);
    const bad = (s: object) =>
      savePlanSchema.safeParse({ batchId, sessions: [{ taskId: SUBJECT_ID, date: "2026-12-08", start: "16:00", durationMinutes: 45, ...s }] }).success;
    expect(bad({ date: "2026-02-30" })).toBe(false);
    expect(bad({ start: "25:00" })).toBe(false);
    expect(bad({ durationMinutes: 0 })).toBe(false);
    expect(bad({ taskId: "x" })).toBe(false);
  });
});
