import { describe, expect, it } from "vitest";
import type { AvailabilitySlot, BlockedEvent, Profile, StudySession, Subject, Task } from "@/lib/db/types";
import { applyRescheduleSchema, markSessionSchema } from "@/lib/validation/schemas";
import { hasEnded, hasStarted, sessionsToMark, toPlanInput, unmarkedSessions, type PlanData } from "./engine-input";
import {
  adjustmentSummary,
  buildRescheduleView,
  cantStudyTodayBlock,
  findAdjustments,
  type RescheduleView,
} from "./reschedule-view";
import { endTime } from "./timetable";

// Monday 7 Dec 2026, 15:00 local.
const TODAY = "2026-12-07";
const NOW = "15:00";
const U = "00000000-0000-4000-8000-000000000000";
const ts = { created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-01T00:00:00Z" };
const addDays = (n: number) => new Date(Date.parse(`${TODAY}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

const profile = {
  id: "p",
  user_id: U,
  name: null,
  level: null,
  timezone: "UTC",
  max_daily_minutes: 120,
  session_minutes: 45,
  break_minutes: 10,
  buffer_percent: 0,
  rest_days: [],
  onboarded_at: null,
  ...ts,
} as Profile;
const subject = (id: string): Subject =>
  ({ id, user_id: U, name: id, colour: "#4f46e5", exam_date: null, ...ts }) as Subject;
const task = (id: string, extra: Partial<Task> = {}): Task =>
  ({
    id,
    user_id: U,
    subject_id: "maths",
    title: id,
    type: "assignment",
    deadline: addDays(10),
    estimated_minutes: 90,
    difficulty: 3,
    confidence: null,
    priority_boost: 0,
    status: "todo",
    minutes_completed: 0,
    notes: null,
    ...ts,
    ...extra,
  }) as Task;
const session = (id: string, extra: Partial<StudySession> = {}): StudySession =>
  ({
    id,
    user_id: U,
    task_id: "other",
    subject_id: "maths",
    date: addDays(1),
    start_time: "16:00:00",
    duration_minutes: 45,
    source: "auto",
    is_fixed: false,
    status: "planned",
    actual_minutes: null,
    notes: null,
    type: "assignment",
    plan_batch_id: null,
    replanned: false,
    ...ts,
    ...extra,
  }) as StudySession;
const everyDay: AvailabilitySlot[] = [0, 1, 2, 3, 4, 5, 6].map(
  (weekday) =>
    ({
      id: `a${weekday}`,
      user_id: U,
      weekday,
      start_time: "16:00:00",
      end_time: "19:00:00",
      ...ts,
    }) as AvailabilitySlot,
);

/** Splits sessions the way getPlanData() loads them. */
function data(all: StudySession[], extra: Partial<PlanData> = {}): PlanData {
  return {
    profile,
    subjects: [subject("maths"), subject("physics")],
    tasks: [task("phys", { subject_id: "physics", estimated_minutes: 135 }), task("other", { estimated_minutes: 315 })],
    availability: everyDay,
    blocked: [],
    sessions: all.filter((s) => s.date >= TODAY),
    pastPlanned: all.filter((s) => s.date < TODAY && s.status === "planned"),
    unhandled: all.filter((s) => (s.status === "missed" || s.status === "partial") && !s.replanned),
    pastPapers: [],
    ...extra,
  };
}

/** What the timetable looks like after applying a reschedule preview (as apply_reschedule() would). */
function applied(all: StudySession[], view: RescheduleView): StudySession[] {
  const removed = new Set(view.removed.map((r) => r.sessionId));
  const moved = new Map(view.moved.map((m) => [m.sessionId, m.to]));
  const kept = all
    .filter((s) => !removed.has(s.id))
    .map((s) => {
      const to = moved.get(s.id);
      return to ? { ...s, date: to.date, start_time: `${to.start}:00`, duration_minutes: to.durationMinutes } : s;
    });
  const added = view.added.map((a, i) =>
    session(`new-${i}`, {
      task_id: a.taskId,
      date: a.date,
      start_time: `${a.start}:00`,
      duration_minutes: a.durationMinutes,
    }),
  );
  return [...kept, ...added];
}

function expectDailyLimit(sessions: StudySession[], max: number) {
  const byDay = new Map<string, number>();
  for (const s of sessions) {
    if (s.date < TODAY || s.status === "missed") continue;
    byDay.set(
      s.date,
      (byDay.get(s.date) ?? 0) + (s.status === "planned" ? s.duration_minutes : (s.actual_minutes ?? 0)),
    );
  }
  for (const [date, minutes] of byDay) expect(minutes, `${date} is over the daily limit`).toBeLessThanOrEqual(max);
}

function expectNoOverlaps(sessions: StudySession[]) {
  const live = sessions.filter((s) => s.date >= TODAY && s.status !== "missed");
  for (const a of live) {
    for (const b of live) {
      if (a === b || a.date !== b.date) continue;
      const aStart = Number(a.start_time.slice(0, 2)) * 60 + Number(a.start_time.slice(3, 5));
      const bStart = Number(b.start_time.slice(0, 2)) * 60 + Number(b.start_time.slice(3, 5));
      expect(
        aStart + a.duration_minutes <= bStart || bStart + b.duration_minutes <= aStart,
        `${a.id} overlaps ${b.id}`,
      ).toBe(true);
    }
  }
}

describe("session timing", () => {
  it("knows when a session has started and ended", () => {
    const s = session("s", { date: TODAY, start_time: "14:30:00", duration_minutes: 45 });
    expect(hasStarted(s, TODAY, "14:30")).toBe(true);
    expect(hasStarted(s, TODAY, "14:29")).toBe(false);
    expect(hasEnded(s, TODAY, "15:14")).toBe(false);
    expect(hasEnded(s, TODAY, "15:15")).toBe(true);
    expect(hasEnded(session("y", { date: addDays(-1) }), TODAY, "00:00")).toBe(true);
    expect(hasStarted(session("t", { date: addDays(1) }), TODAY, "23:59")).toBe(false);
  });

  it("assumes unmarked past sessions happened instead of re-planning their work", () => {
    const all = [
      session("past", { task_id: "phys", date: addDays(-1) }),
      session("earlier-today", { task_id: "phys", date: TODAY, start_time: "09:00:00" }),
      session("fixed-earlier-today", { task_id: "phys", date: TODAY, start_time: "10:00:00", is_fixed: true }),
      session("starting-now", { task_id: "phys", date: TODAY, start_time: "15:00:00" }),
      session("done", { task_id: "phys", date: addDays(-2), status: "completed", actual_minutes: 45 }),
    ];
    const d = data(all);
    expect(
      unmarkedSessions(d, TODAY, NOW)
        .map((s) => s.id)
        .sort(),
    ).toEqual(["earlier-today", "past"]);
    // 2 x 45 unmarked minutes count as done; the fixed one is already counted by the scheduler.
    expect(toPlanInput(d, TODAY, NOW).tasks.find((t) => t.id === "phys")?.minutesCompleted).toBe(90);
    expect(sessionsToMark(d, TODAY, NOW).map((s) => s.id)).toEqual(["past", "earlier-today", "fixed-earlier-today"]);
  });
});

describe("marking a session missed, then adjusting the plan", () => {
  // Yesterday: three Physics sessions. Every evening this week: an "other"
  // session at 16:00. Tomorrow: a fixed Physics session at 17:00.
  const yesterday = [0, 1, 2].map((i) =>
    session(`phys-${i}`, { task_id: "phys", subject_id: "physics", date: addDays(-1), start_time: `${16 + i}:00:00` }),
  );
  const week = [0, 1, 2, 3, 4, 5, 6].map((i) =>
    session(`other-${i}`, { task_id: "other", date: addDays(i), start_time: "16:00:00" }),
  );
  const fixed = session("fixed", {
    task_id: "phys",
    subject_id: "physics",
    date: addDays(1),
    start_time: "17:00:00",
    is_fixed: true,
  });
  const before = [...yesterday, ...week, fixed];

  it("doesn't assume unmarked sessions were missed: no banner, they go in the tray", () => {
    const d = data(before);
    expect(adjustmentSummary(findAdjustments(d, toPlanInput(d, TODAY, NOW)))).toBeNull();
    expect(sessionsToMark(d, TODAY, NOW).map((s) => s.id)).toEqual(["phys-0", "phys-1", "phys-2"]);
  });

  it("spreads the missed minutes over several future days, keeps the fixed session and the daily limit", () => {
    // The student marks yesterday's sessions missed (what mark_session() does).
    const after = before.map((s) => (s.date < TODAY ? { ...s, status: "missed" as const } : s));
    // 180 minutes of Physics: the 135 missed plus the fixed 45 tomorrow.
    const d = data(after, {
      tasks: [
        task("phys", { subject_id: "physics", estimated_minutes: 180 }),
        task("other", { estimated_minutes: 315 }),
      ],
    });
    expect(adjustmentSummary(findAdjustments(d, toPlanInput(d, TODAY, NOW)))).toBe("3 missed or unfinished sessions");

    const view = buildRescheduleView({ data: d, today: TODAY, nowTime: NOW, batchId: "b" });
    expect(view.handledIds.sort()).toEqual(["phys-0", "phys-1", "phys-2"]);
    expect(view.moved).toEqual([]);
    expect(view.removed).toEqual([]);

    const phys = view.added.filter((s) => s.taskId === "phys");
    expect(phys.reduce((sum, s) => sum + s.durationMinutes, 0)).toBe(135);
    expect(new Set(phys.map((s) => s.date)).size).toBe(phys.length); // never two on one day
    expect(phys.length).toBeGreaterThanOrEqual(3); // spread over several days
    expect(phys.filter((s) => s.date === addDays(1))).toEqual([]); // not dumped on tomorrow (it has the fixed one)
    expect(view.explanation).toMatch(/^You missed 3 sessions \(phys\), leaving 2h 15m unfinished\./);
    expect(view.explanation).toMatch(/Your 1 fixed or manual session was not touched\./);

    const result = applied(after, view);
    expect(result.find((s) => s.id === "fixed")).toMatchObject({ date: addDays(1), start_time: "17:00:00" });
    expectDailyLimit(result, profile.max_daily_minutes);
    expectNoOverlaps(result);
  });

  it("re-plans sessions that clash with a newly added blocked event", () => {
    const family: BlockedEvent = {
      id: "fam",
      user_id: U,
      title: "Family function",
      kind: "family",
      weekday: null,
      event_date: addDays(5),
      start_time: "14:00:00",
      end_time: "20:00:00",
      ...ts,
    } as BlockedEvent;
    const d = data(
      before.map((s) => (s.date < TODAY ? { ...s, status: "completed" as const, actual_minutes: 45 } : s)),
      {
        blocked: [family],
        tasks: [
          task("phys", { subject_id: "physics", estimated_minutes: 135, minutes_completed: 135 }),
          task("other", { estimated_minutes: 315 }),
        ],
      },
    );
    const adjustments = findAdjustments(d, toPlanInput(d, TODAY, NOW));
    expect(adjustmentSummary(adjustments)).toBe("1 planned session that clashes with your week");

    const view = buildRescheduleView({ data: d, today: TODAY, nowTime: NOW, batchId: "b" });
    expect(view.moved).toHaveLength(1);
    expect(view.moved[0]).toMatchObject({ sessionId: "other-5", from: { date: addDays(5), start: "16:00" } });
    expect(view.moved[0].to.date).not.toBe(addDays(5));
    expect(view.explanation).toMatch(/^1 planned session no longer fits your week \(Family function\)\./);
    expectDailyLimit(applied(d.sessions, view), profile.max_daily_minutes);
  });
});

describe("I can't study today", () => {
  it("blocks the rest of today and moves today's flexible sessions, leaving fixed ones", () => {
    const all = [
      session("today-flex", { task_id: "other", date: TODAY, start_time: "16:00:00" }),
      session("today-fixed", { task_id: "other", date: TODAY, start_time: "18:00:00", is_fixed: true }),
    ];
    const view = buildRescheduleView({
      data: data(all),
      today: TODAY,
      nowTime: "15:03",
      batchId: "b",
      cantStudyToday: true,
    });
    expect(view.blockToday).toEqual({ date: TODAY, start: "15:00" }); // rounded down to 5 minutes
    expect(view.moved.map((m) => m.sessionId)).toEqual(["today-flex"]);
    expect(view.moved[0].to.date > TODAY).toBe(true);
    expect(view.stuck.map((s) => [s.sessionId, s.reason])).toEqual([["today-fixed", "Can't study today"]]);
    expect(view.isNoOp).toBe(false);
  });

  it("builds a blocked event to the end of the day", () => {
    expect(cantStudyTodayBlock(TODAY, "23:58").event).toMatchObject({
      event_date: TODAY,
      start_time: "23:55",
      end_time: "24:00",
    });
    expect(endTime("23:55", 5)).toBe("24:00");
  });
});

describe("tracking schemas", () => {
  const id = "9b2f6a3e-1c4d-4e5f-8a7b-0c1d2e3f4a5b";
  it("requires minutes for partial sessions only", () => {
    expect(markSessionSchema.safeParse({ id, status: "partial" }).success).toBe(false);
    expect(markSessionSchema.parse({ id, status: "partial", actualMinutes: 20, note: " tired " })).toMatchObject({
      actualMinutes: 20,
      note: "tired",
    });
    expect(markSessionSchema.parse({ id, status: "missed" })).toMatchObject({ actualMinutes: null, note: null });
    expect(markSessionSchema.safeParse({ id, status: "skipped" }).success).toBe(false);
  });

  it("validates a reschedule payload", () => {
    const ok = {
      batchId: id,
      add: [],
      move: [{ id, date: TODAY, start: "16:00:00", durationMinutes: 45 }],
      remove: [id],
      handled: [],
      blockToday: false,
    };
    expect(applyRescheduleSchema.parse(ok).move[0].start).toBe("16:00");
    expect(applyRescheduleSchema.safeParse({ ...ok, remove: ["x"] }).success).toBe(false);
    expect(applyRescheduleSchema.safeParse({ ...ok, blockToday: "yes" }).success).toBe(false);
  });
});

describe("daily limit with unmarked sessions from earlier today", () => {
  it("counts them towards today's limit when fitting missed work back in", () => {
    // 15:00 now. Earlier today: an unmarked 45m session (assumed done). Later
    // today: one planned. Yesterday: three missed Physics sessions.
    const all = [
      session("earlier", { task_id: "other", date: TODAY, start_time: "14:00:00" }),
      session("later", { task_id: "other", date: TODAY, start_time: "16:00:00" }),
      ...[0, 1, 2].map((i) =>
        session(`m-${i}`, {
          task_id: "phys",
          subject_id: "physics",
          date: addDays(-1),
          start_time: `${16 + i}:00:00`,
          status: "missed",
        }),
      ),
    ];
    const d = data(all, { profile: { ...profile, max_daily_minutes: 90 } });
    const view = buildRescheduleView({ data: d, today: TODAY, nowTime: NOW, batchId: "b" });
    expect(view.added.length + view.moved.length).toBeGreaterThan(0);
    // 45 assumed done + 45 later = 90: nothing else fits today.
    expect([...view.added, ...view.moved.map((m) => m.to)].filter((s) => s.date === TODAY)).toEqual([]);
    expectDailyLimit(applied(all, view), 90);
    expectNoOverlaps(applied(all, view));
  });
});
