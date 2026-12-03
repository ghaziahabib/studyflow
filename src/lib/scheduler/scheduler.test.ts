import { describe, expect, it } from "vitest";
import {
  clashReason,
  displacedSessions,
  generatePlan,
  isKeptSession,
  pastPaperFactor,
  PLANNING,
  rescheduleMissed,
  scoreTask,
  sessionLengthFor,
  splitIntoSessions,
  urgencyFactor,
  type AvailabilitySlot,
  type BlockedEvent,
  type ExistingSession,
  type PlanInput,
  type PlanResult,
  type SubjectInput,
  type TaskInput,
} from "./index";
import { addDays, toMinutes } from "./intervals";
import { effectiveDueDate } from "./priority";

// ---------------------------------------------------------------------------
// Fixtures. Monday 7 Dec 2026 is "today" throughout.
// ---------------------------------------------------------------------------

const TODAY = "2026-12-07"; // Monday
const day = (n: number) => addDays(TODAY, n);

const everyDay = (start: string, end: string): AvailabilitySlot[] =>
  [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, start, end }));

function subject(id: string, extra: Partial<SubjectInput> = {}): SubjectInput {
  return { id, name: id, examDate: null, pastPaperAverage: null, ...extra };
}

function task(id: string, extra: Partial<TaskInput> = {}): TaskInput {
  return {
    id,
    subjectId: "maths",
    title: id,
    type: "assignment",
    deadline: day(10),
    estimatedMinutes: 90,
    minutesCompleted: 0,
    difficulty: 3,
    confidence: null,
    priorityBoost: 0,
    status: "todo",
    ...extra,
  };
}

function session(id: string, extra: Partial<ExistingSession> = {}): ExistingSession {
  return {
    id,
    taskId: "t1",
    subjectId: "maths",
    date: day(0),
    start: "16:00",
    durationMinutes: 45,
    source: "auto",
    isFixed: false,
    status: "planned",
    actualMinutes: null,
    ...extra,
  };
}

function baseInput(extra: Partial<PlanInput> = {}): PlanInput {
  return {
    today: TODAY,
    profile: { maxDailyMinutes: 180, sessionMinutes: 45, breakMinutes: 10, bufferPercent: 0, restDays: [] },
    availability: everyDay("16:00", "20:00"),
    blocked: [],
    existingSessions: [],
    tasks: [],
    subjects: [subject("maths"), subject("physics"), subject("chemistry")],
    ...extra,
  };
}

const minutesOn = (plan: PlanResult, date: string) =>
  plan.sessions.filter((s) => s.date === date).reduce((sum, s) => sum + s.durationMinutes, 0);

/**
 * Invariants every plan must satisfy, whatever the input:
 * availability, blocked time, kept sessions, breaks, daily max, per-task cap, deadlines.
 */
function expectValidPlan(input: PlanInput, plan: PlanResult) {
  const { profile } = input;
  const kept = input.existingSessions.filter((s) => isKeptSession(s, input.today));
  const weekdayOf = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();

  for (const s of plan.sessions) {
    const start = toMinutes(s.start);
    const end = toMinutes(s.end);
    const wd = weekdayOf(s.date);
    expect(end - start).toBe(s.durationMinutes);
    expect(s.durationMinutes).toBeGreaterThanOrEqual(PLANNING.minSessionMinutes);
    expect(profile.restDays).not.toContain(wd);

    const inSlot = input.availability.some(
      (a) => a.weekday === wd && toMinutes(a.start) <= start && end <= toMinutes(a.end),
    );
    expect(inSlot, `${s.date} ${s.start} is outside availability`).toBe(true);

    for (const b of input.blocked) {
      if (b.weekday === wd || b.date === s.date) {
        const overlaps = start < toMinutes(b.end) && toMinutes(b.start) < end;
        expect(overlaps, `${s.date} ${s.start} overlaps blocked "${b.title}"`).toBe(false);
      }
    }

    // Keeps a break from kept sessions and from other new sessions on the same day.
    const others = [
      ...kept.filter((k) => k.date === s.date).map((k) => ({ start: toMinutes(k.start), end: toMinutes(k.start) + k.durationMinutes })),
      ...plan.sessions.filter((o) => o !== s && o.date === s.date).map((o) => ({ start: toMinutes(o.start), end: toMinutes(o.end) })),
    ];
    for (const o of others) {
      const apart = end + profile.breakMinutes <= o.start || o.end + profile.breakMinutes <= start;
      expect(apart, `${s.date} ${s.start} is too close to another session`).toBe(true);
    }

    const t = input.tasks.find((x) => x.id === s.taskId)!;
    const due = effectiveDueDate(t, input.subjects.find((x) => x.id === t.subjectId), input.today);
    expect(s.date < due.date, `${t.id} scheduled on ${s.date}, due ${due.date}`).toBe(true);
    expect(s.date >= input.today).toBe(true);
  }

  const dates = [...new Set(plan.sessions.map((s) => s.date))];
  for (const date of dates) {
    const keptMinutes = kept
      .filter((k) => k.date === date)
      .reduce((sum, k) => sum + (k.status === "planned" ? k.durationMinutes : (k.actualMinutes ?? k.durationMinutes)), 0);
    expect(minutesOn(plan, date) + keptMinutes).toBeLessThanOrEqual(profile.maxDailyMinutes);

    const perTask = new Map<string, number>();
    for (const s of plan.sessions.filter((x) => x.date === date)) perTask.set(s.taskId, (perTask.get(s.taskId) ?? 0) + 1);
    for (const count of perTask.values()) expect(count).toBeLessThanOrEqual(PLANNING.maxSessionsPerTaskPerDay);
  }
}

// ---------------------------------------------------------------------------
// Free time: availability, blocked time, limits
// ---------------------------------------------------------------------------

describe("free time", () => {
  it("only plans inside availability and never over weekly or one-off blocked events", () => {
    const blocked: BlockedEvent[] = [
      { id: "b1", title: "Tuition", weekday: 1, date: null, start: "17:00", end: "18:00" }, // every Monday
      { id: "b2", title: "Wedding", weekday: null, date: day(1), start: "00:00", end: "24:00" }, // Tuesday, all day
    ];
    const input = baseInput({
      blocked,
      tasks: [task("t1", { estimatedMinutes: 600, deadline: day(14) }), task("t2", { subjectId: "physics", estimatedMinutes: 600, deadline: day(14) })],
    });
    const plan = generatePlan(input);

    expectValidPlan(input, plan);
    expect(plan.sessions.some((s) => s.date === day(1))).toBe(false); // the wedding day stays empty
    const mondays = plan.sessions.filter((s) => s.date === day(0) || s.date === day(7));
    expect(mondays.length).toBeGreaterThan(0);
    for (const s of mondays) {
      expect(toMinutes(s.end) <= 17 * 60 || toMinutes(s.start) >= 18 * 60).toBe(true);
    }
  });

  it("never exceeds the daily maximum", () => {
    const input = baseInput({
      profile: { maxDailyMinutes: 120, sessionMinutes: 45, breakMinutes: 10, bufferPercent: 0, restDays: [] },
      availability: everyDay("08:00", "22:00"),
      tasks: [task("t1", { estimatedMinutes: 3000, deadline: day(30) })],
    });
    const plan = generatePlan(input);
    expectValidPlan(input, plan);
    for (const date of new Set(plan.sessions.map((s) => s.date))) {
      expect(minutesOn(plan, date)).toBeLessThanOrEqual(120);
    }
  });

  it("keeps the buffer share of each day's free time empty", () => {
    // 4h free a day, 25% buffer: at most 3h may be planned even though the cap is higher.
    const input = baseInput({
      profile: { maxDailyMinutes: 600, sessionMinutes: 45, breakMinutes: 0, bufferPercent: 25, restDays: [] },
      tasks: [task("t1", { estimatedMinutes: 6000, deadline: day(40) }), task("t2", { subjectId: "physics", estimatedMinutes: 6000, deadline: day(40) })],
    });
    const plan = generatePlan(input);
    expectValidPlan(input, plan);
    for (const date of new Set(plan.sessions.map((s) => s.date))) {
      expect(minutesOn(plan, date)).toBeLessThanOrEqual(180);
    }
    expect(plan.stats.minutesBuffer).toBe(plan.stats.minutesFree * 0.25);
  });

  it("skips rest days and the part of today that has passed", () => {
    const input = baseInput({
      nowTime: "17:32",
      profile: { maxDailyMinutes: 180, sessionMinutes: 45, breakMinutes: 10, bufferPercent: 0, restDays: [0, 6] },
      tasks: [task("t1", { estimatedMinutes: 900, deadline: day(14) })],
    });
    const plan = generatePlan(input);
    expectValidPlan(input, plan);
    for (const s of plan.sessions.filter((x) => x.date === TODAY)) {
      expect(toMinutes(s.start)).toBeGreaterThanOrEqual(toMinutes("17:35"));
    }
    expect(plan.sessions.some((s) => s.date === day(5) || s.date === day(6))).toBe(false); // Sat 12, Sun 13 Dec
  });
});

// ---------------------------------------------------------------------------
// Priorities and deadlines
// ---------------------------------------------------------------------------

describe("priority score", () => {
  it("is the sum of its parts and rises as the deadline approaches", () => {
    const t = task("t1", { difficulty: 5, confidence: 1, priorityBoost: 1 });
    const near = scoreTask({ task: t, subject: subject("maths"), daysLeft: 1, minutesToPlan: 90, minutesAvailableBeforeDue: 180 });
    const far = scoreTask({ task: t, subject: subject("maths"), daysLeft: 30, minutesToPlan: 90, minutesAvailableBeforeDue: 3000 });
    const { total, ...parts } = near;
    expect(Object.values(parts).reduce((a, b) => a + b, 0)).toBeCloseTo(total, 5);
    expect(near.total).toBeGreaterThan(far.total);
    expect(near).toMatchObject({ difficulty: 10, confidence: 10, boost: 8, workload: 12.5 });
    expect(urgencyFactor(0)).toBe(1);
    expect(urgencyFactor(7)).toBe(0.5);
  });

  it("raises priority for weak past papers and lowers it for strong ones", () => {
    expect(pastPaperFactor(null)).toBe(0);
    expect(pastPaperFactor(72)).toBe(0);
    expect(pastPaperFactor(30)).toBeCloseTo(0.5);
    expect(pastPaperFactor(100)).toBe(-1);
    const args = { task: task("t1"), daysLeft: 10, minutesToPlan: 90, minutesAvailableBeforeDue: 900 };
    const weak = scoreTask({ ...args, subject: subject("maths", { pastPaperAverage: 30 }) });
    const strong = scoreTask({ ...args, subject: subject("maths", { pastPaperAverage: 95 }) });
    const none = scoreTask({ ...args, subject: subject("maths") });
    expect(weak.total).toBeGreaterThan(none.total);
    expect(strong.total).toBeLessThan(none.total);
  });

  it("uses the exam date when it comes before the task deadline", () => {
    const s = subject("maths", { examDate: day(5) });
    expect(effectiveDueDate(task("t1", { deadline: day(10) }), s, TODAY)).toEqual({ date: day(5), isExam: true });
    expect(effectiveDueDate(task("t1", { deadline: day(3) }), s, TODAY)).toEqual({ date: day(3), isExam: false });
    // An exam that already happened is ignored.
    expect(effectiveDueDate(task("t1", { deadline: day(3) }), subject("m", { examDate: day(-2) }), TODAY).isExam).toBe(false);
  });
});

describe("deadlines", () => {
  it("finishes every task before its deadline, even ahead of higher-priority work", () => {
    // "big" has a much higher score (boost, difficulty, low confidence) but is due later.
    // "urgent" needs every minute of today and tomorrow, so it must go first.
    const input = baseInput({
      profile: { maxDailyMinutes: 90, sessionMinutes: 45, breakMinutes: 10, bufferPercent: 0, restDays: [] },
      tasks: [
        task("urgent", { subjectId: "physics", deadline: day(2), estimatedMinutes: 180, difficulty: 1, confidence: 5, priorityBoost: -2 }),
        task("big", { deadline: day(12), estimatedMinutes: 360, priorityBoost: 2, confidence: 1 }),
      ],
    });
    const plan = generatePlan(input);
    expectValidPlan(input, plan);

    const big = plan.priorities.find((p) => p.taskId === "big")!.breakdown.total;
    const urgent = plan.priorities.find((p) => p.taskId === "urgent")!.breakdown.total;
    expect(big).toBeGreaterThan(urgent); // so ordering by score alone would have failed

    expect(plan.unschedulable).toEqual([]);
    const urgentSessions = plan.sessions.filter((s) => s.taskId === "urgent");
    expect(urgentSessions.reduce((sum, s) => sum + s.durationMinutes, 0)).toBe(180);
    expect(urgentSessions.every((s) => s.date < day(2))).toBe(true);
  });

  it("does work for the nearest deadline first when there is room for everything", () => {
    const input = baseInput({
      tasks: [task("later", { deadline: day(9), estimatedMinutes: 90 }), task("sooner", { subjectId: "physics", deadline: day(3), estimatedMinutes: 90 })],
    });
    const plan = generatePlan(input);
    expectValidPlan(input, plan);
    expect(plan.sessions[0].taskId).toBe("sooner");
    expect(plan.sessions[0].reason).toMatch(/^Due Thu, 10 Dec \(in 3 days\)/);
  });
});

// ---------------------------------------------------------------------------
// Splitting
// ---------------------------------------------------------------------------

describe("splitting", () => {
  it("cuts work into session-length pieces with no piece under 20 minutes", () => {
    expect(splitIntoSessions(90, 45, 3)).toEqual([45, 45]);
    expect(splitIntoSessions(100, 45, 3)).toEqual([45, 35, 20]); // 45, 45, 10 rebalanced
    expect(splitIntoSessions(50, 45, 3)).toEqual([30, 20]); // 45, 5 rebalanced
    expect(splitIntoSessions(10, 45, 3)).toEqual([20]); // a short wrap-up is still a real session
    expect(splitIntoSessions(43, 45, 3)).toEqual([45]); // rounded up to the 5-minute grid
    expect(splitIntoSessions(0, 45, 3)).toEqual([]);
  });

  it("uses shorter sessions for hard tasks", () => {
    expect(sessionLengthFor(45, 3)).toBe(45);
    expect(sessionLengthFor(45, 4)).toBe(35);
    expect(sessionLengthFor(45, 5)).toBe(30);
    expect(splitIntoSessions(100, 45, 5)).toEqual([30, 30, 20, 20]);
    expect(splitIntoSessions(100, 45, 4)).toEqual([35, 35, 30]);
  });

  it("merges instead of rebalancing when sessions are already minimum length", () => {
    expect(splitIntoSessions(45, 20, 3)).toEqual([20, 25]);
  });

  it("produces planned sessions that respect the split", () => {
    const input = baseInput({ tasks: [task("hard", { difficulty: 5, estimatedMinutes: 100 })] });
    const plan = generatePlan(input);
    expect(plan.sessions.map((s) => s.durationMinutes)).toEqual([30, 30, 20, 20]);
    expect(plan.sessions.map((s) => `${s.part}/${s.parts}`)).toEqual(["1/4", "2/4", "3/4", "4/4"]);
  });
});

// ---------------------------------------------------------------------------
// Variety
// ---------------------------------------------------------------------------

describe("variety", () => {
  it("avoids the same subject back to back when another subject is available", () => {
    // Two sessions fit per day. Maths has the higher score, so without the
    // variety rule each day would be "maths, maths".
    const input = baseInput({
      profile: { maxDailyMinutes: 90, sessionMinutes: 45, breakMinutes: 10, bufferPercent: 0, restDays: [] },
      tasks: [
        task("m", { subjectId: "maths", estimatedMinutes: 180, priorityBoost: 2, deadline: day(12) }),
        task("p", { subjectId: "physics", estimatedMinutes: 180, deadline: day(12) }),
      ],
    });
    const plan = generatePlan(input);
    expectValidPlan(input, plan);

    for (const date of new Set(plan.sessions.map((s) => s.date))) {
      const subjects = plan.sessions.filter((s) => s.date === date).map((s) => s.subjectId);
      for (let i = 1; i < subjects.length; i++) expect(subjects[i]).not.toBe(subjects[i - 1]);
    }
    expect(plan.sessions.filter((s) => s.date === day(0)).map((s) => s.taskId)).toEqual(["m", "p"]);
  });

  it("still plans one subject back to back when it is the only work left", () => {
    const input = baseInput({ tasks: [task("only", { estimatedMinutes: 135 })] });
    const plan = generatePlan(input);
    expectValidPlan(input, plan);
    expect(plan.sessions.filter((s) => s.date === day(0))).toHaveLength(2); // per-task daily cap
    expect(plan.unschedulable).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Existing sessions
// ---------------------------------------------------------------------------

describe("existing sessions", () => {
  const fixed = session("fixed", { taskId: "t1", isFixed: true, date: day(0), start: "16:00", durationMinutes: 60 });
  const manual = session("manual", { taskId: "t1", source: "manual", date: day(1), start: "18:00", durationMinutes: 45 });
  const done = session("done", { taskId: "t2", subjectId: "physics", status: "completed", date: day(0), start: "18:00", durationMinutes: 45, actualMinutes: 45 });
  const flexible = session("flex", { taskId: "t1", date: day(2), start: "16:00" });

  it("works around fixed, manual and completed sessions and counts them toward the day", () => {
    const input = baseInput({
      existingSessions: [fixed, manual, done, flexible],
      tasks: [task("t1", { estimatedMinutes: 600, deadline: day(14) }), task("t2", { subjectId: "physics", estimatedMinutes: 600, minutesCompleted: 45, deadline: day(14) })],
    });
    const plan = generatePlan(input);
    expectValidPlan(input, plan); // checks overlap, breaks and the daily cap including kept sessions
    expect(minutesOn(plan, day(0))).toBeLessThanOrEqual(180 - 60 - 45);
  });

  it("counts future fixed or manual sessions as work already planned", () => {
    const input = baseInput({
      existingSessions: [fixed, manual],
      tasks: [task("t1", { estimatedMinutes: 150 })], // 60 fixed + 45 manual cover 105 of it
    });
    const plan = generatePlan(input);
    expect(plan.stats.minutesNeeded).toBe(45);
    expect(plan.sessions.reduce((sum, s) => sum + s.durationMinutes, 0)).toBe(45);
  });

  it("replaces flexible future auto sessions instead of planning around them", () => {
    const input = baseInput({ existingSessions: [flexible], tasks: [task("t1", { estimatedMinutes: 90 })] });
    const plan = generatePlan(input);
    expect(plan.stats.minutesNeeded).toBe(90);
    expect(plan.sessions[0]).toMatchObject({ date: day(0), start: "16:00" });
  });
});

// ---------------------------------------------------------------------------
// Rescheduling missed work
// ---------------------------------------------------------------------------

describe("rescheduleMissed", () => {
  it("spreads missed work over several days without moving anything", () => {
    // Yesterday's three Physics sessions were missed. "other" has a session
    // every evening that must stay where it is.
    const missed = [0, 1, 2].map((i) =>
      session(`missed-${i}`, { taskId: "phys", subjectId: "physics", date: day(-1), start: `${16 + i}:00`, status: "missed" }),
    );
    const otherPlan = [0, 1, 2, 3, 4, 5, 6].map((i) => session(`o-${i}`, { taskId: "other", date: day(i), start: "16:00" }));
    const input = {
      ...baseInput({
        existingSessions: [...missed, ...otherPlan],
        tasks: [
          task("phys", { subjectId: "physics", estimatedMinutes: 135, deadline: day(10) }),
          task("other", { estimatedMinutes: 315, deadline: day(10) }),
        ],
      }),
      missedSessionIds: missed.map((s) => s.id),
    };
    const result = rescheduleMissed(input);

    expect(result.strategy).toBe("gaps");
    expect(result.unfinishedMinutes).toBe(135);
    expect(result.diff.moved).toEqual([]);
    expect(result.diff.removed).toEqual([]);
    expect(result.diff.unchanged).toBe(7);
    const dates = result.diff.added.map((s) => s.date);
    expect(result.diff.added.every((s) => s.taskId === "phys")).toBe(true);
    expect(new Set(dates).size).toBe(3); // one per day, not piled onto tomorrow
    expect(result.explanation).toMatch(/^You missed 3 sessions \(phys\), leaving 2h 15m unfinished\./);
    expect(result.explanation).toMatch(/spreading it out/);
  });

  it("rebuilds flexible sessions when the gaps aren't enough, never touching fixed or manual ones", () => {
    // Only 90 minutes a day. Flexible "other" sessions fill the early days, so the
    // missed work (due soon) only fits if they move later.
    const profile = { maxDailyMinutes: 90, sessionMinutes: 45, breakMinutes: 10, bufferPercent: 0, restDays: [] };
    const missed = session("missed", { taskId: "urgent", subjectId: "physics", date: day(-1), status: "partial", actualMinutes: 0, durationMinutes: 90 });
    const fixed = session("fixed", { taskId: "other", isFixed: true, date: day(0), start: "16:00" });
    const manual = session("manual", { taskId: "other", source: "manual", date: day(1), start: "16:00" });
    const flex = [0, 1].map((i) => session(`flex-${i}`, { taskId: "other", date: day(i), start: "17:00" }));
    const input = {
      ...baseInput({
        profile,
        existingSessions: [missed, fixed, manual, ...flex],
        tasks: [
          task("urgent", { subjectId: "physics", estimatedMinutes: 90, deadline: day(2) }),
          task("other", { estimatedMinutes: 180, deadline: day(10) }),
        ],
      }),
      missedSessionIds: ["missed"],
    };
    const result = rescheduleMissed(input);

    expect(result.strategy).toBe("replan");
    expect(result.unschedulable).toEqual([]);
    const touched = [...result.diff.moved.map((m) => m.sessionId), ...result.diff.removed.map((r) => r.id)];
    expect(touched).not.toContain("fixed");
    expect(touched).not.toContain("manual");
    expect(result.diff.moved.length).toBeGreaterThan(0);
    const urgentNew = [...result.diff.added, ...result.diff.moved.map((m) => ({ ...m.to, taskId: m.taskId }))].filter((s) => s.taskId === "urgent");
    expect(urgentNew.every((s) => s.date < day(2))).toBe(true);
    expect(result.explanation).toMatch(/rebuilt your flexible sessions/);
    expect(result.explanation).toMatch(/Your 2 fixed or manual sessions were not touched\./);
  });

  it("explains when nothing was missed", () => {
    const result = rescheduleMissed({ ...baseInput(), missedSessionIds: [] });
    expect(result.diff.added).toEqual([]);
    expect(result.explanation).toMatch(/no unfinished work and every planned session still fits/);
  });
});

// ---------------------------------------------------------------------------
// Impossible workloads
// ---------------------------------------------------------------------------

describe("unschedulable work", () => {
  it("reports work that can't fit before the deadline instead of breaking limits", () => {
    const input = baseInput({ tasks: [task("huge", { estimatedMinutes: 1000, deadline: day(3) })] });
    const plan = generatePlan(input);
    expectValidPlan(input, plan);

    // Per-task cap: 2 x 45 min on each of the 3 days before the deadline = 270 min.
    expect(plan.stats.minutesScheduled).toBe(270);
    expect(plan.unschedulable).toHaveLength(1);
    expect(plan.unschedulable[0]).toMatchObject({ taskId: "huge", kind: "not_enough_time", minutes: 1000 - 270 });
    expect(plan.unschedulable[0].reason).toMatch(/doesn't fit before the deadline on Thu, 10 Dec/);
    expect(plan.stats.minutesUnschedulable).toBe(730);
  });

  it("reports overdue tasks and tasks due today", () => {
    const input = baseInput({
      tasks: [task("late", { deadline: day(-2) }), task("today", { subjectId: "physics", deadline: day(0) })],
    });
    const plan = generatePlan(input);
    expect(plan.sessions).toEqual([]);
    expect(plan.unschedulable.map((u) => [u.taskId, u.kind])).toEqual([
      ["late", "deadline_passed"],
      ["today", "not_enough_time"],
    ]);
    expect(plan.unschedulable[1].reason).toMatch(/^Due today/);
  });

  it("extends the horizon to the latest deadline, up to 60 days", () => {
    const thirty = generatePlan(baseInput({ tasks: [task("t", { deadline: day(30) })] }));
    expect(thirty.stats.horizonEnd).toBe(day(29));
    const far = generatePlan(
      baseInput({
        profile: { maxDailyMinutes: 30, sessionMinutes: 30, breakMinutes: 10, bufferPercent: 0, restDays: [] },
        tasks: [task("t", { deadline: day(90), estimatedMinutes: 6000 })],
      }),
    );
    expect(far.stats.horizonEnd).toBe(day(59));
    expect(far.unschedulable[0].kind).toBe("beyond_horizon");
  });
});

// ---------------------------------------------------------------------------
// Determinism
// ---------------------------------------------------------------------------

describe("determinism", () => {
  const input = baseInput({
    nowTime: "16:20",
    blocked: [{ id: "b1", title: "Football", weekday: 3, date: null, start: "17:00", end: "18:30" }],
    existingSessions: [session("fixed", { isFixed: true, date: day(2), start: "19:00" })],
    tasks: [
      task("t1", { estimatedMinutes: 300, deadline: day(6) }),
      task("t2", { subjectId: "physics", estimatedMinutes: 240, deadline: day(4), difficulty: 4 }),
      task("t3", { subjectId: "chemistry", estimatedMinutes: 200, deadline: day(9), confidence: 2 }),
      task("t4", { subjectId: "physics", estimatedMinutes: 120, deadline: day(4) }), // ties with t2 on deadline
    ],
  });

  it("gives identical output for identical input", () => {
    expect(generatePlan(input)).toEqual(generatePlan(input));
  });

  it("gives identical output when the input arrays are in a different order", () => {
    const shuffled: PlanInput = {
      ...input,
      tasks: [...input.tasks].reverse(),
      subjects: [...input.subjects].reverse(),
      availability: [...input.availability].reverse(),
    };
    expect(JSON.stringify(generatePlan(shuffled))).toBe(JSON.stringify(generatePlan(input)));
  });

  it("produces a valid plan for this mixed scenario", () => {
    expectValidPlan(input, generatePlan(input));
  });
});

// ---------------------------------------------------------------------------
// Adapting to a changed week (blocked time added after planning)
// ---------------------------------------------------------------------------

/** The plan after applying a reschedule diff: kept sessions, moved ones at their new time, added ones. */
function planAfter(input: PlanInput, result: ReturnType<typeof rescheduleMissed>) {
  const removed = new Set(result.diff.removed.map((r) => r.id));
  const moved = new Map(result.diff.moved.map((m) => [m.sessionId, m.to]));
  const live = input.existingSessions
    .filter((s) => s.status !== "missed" && !removed.has(s.id) && s.date >= input.today)
    .map((s) => {
      const to = moved.get(s.id);
      return to ? { ...s, date: to.date, start: to.start, durationMinutes: to.durationMinutes } : s;
    });
  return [...live, ...result.diff.added.map((a, i) => session(`new-${i}`, { taskId: a.taskId, subjectId: a.subjectId, date: a.date, start: a.start, durationMinutes: a.durationMinutes }))];
}

function expectWithinLimits(input: PlanInput, sessions: ExistingSession[]) {
  const byDay = new Map<string, number>();
  for (const s of sessions) byDay.set(s.date, (byDay.get(s.date) ?? 0) + (s.status === "planned" ? s.durationMinutes : (s.actualMinutes ?? 0)));
  for (const [date, minutes] of byDay) expect(minutes, `${date} over the daily limit`).toBeLessThanOrEqual(input.profile.maxDailyMinutes);
}

describe("rescheduleMissed: a changed week", () => {
  // Saturday 12 Dec gets a family function 14:00-20:00. Two flexible sessions
  // and one fixed session were planned in that window.
  const sat = day(5);
  const family: BlockedEvent = { id: "fam", title: "Family function", weekday: null, date: sat, start: "14:00", end: "20:00" };
  const existing = [
    session("flex-1", { taskId: "t1", date: sat, start: "16:00" }),
    session("flex-2", { taskId: "t2", subjectId: "physics", date: sat, start: "17:00" }),
    session("fixed", { taskId: "t1", date: sat, start: "18:00", isFixed: true }),
    session("other", { taskId: "t1", date: day(1), start: "16:00" }),
  ];
  const input = {
    ...baseInput({
      profile: { maxDailyMinutes: 120, sessionMinutes: 45, breakMinutes: 10, bufferPercent: 0, restDays: [] },
      availability: everyDay("14:00", "20:00"),
      blocked: [family],
      existingSessions: existing,
      tasks: [task("t1", { estimatedMinutes: 135, deadline: day(10) }), task("t2", { subjectId: "physics", estimatedMinutes: 45, deadline: day(10) })],
    }),
    missedSessionIds: [],
  };

  it("finds the flexible sessions that clash, and why", () => {
    expect(displacedSessions(input).map((d) => [d.session.id, d.reason])).toEqual([
      ["flex-1", "Family function"],
      ["flex-2", "Family function"],
    ]);
    const rest = { ...input, profile: { ...input.profile, restDays: [weekdayOfDate(day(1))] } };
    expect(clashReason(existing[3], rest)).toBe("a rest day");
    expect(clashReason({ ...existing[3], start: "21:00" }, input)).toBe("outside your study times");
    expect(clashReason(existing[3], input)).toBeNull();
  });

  it("moves clashing sessions to free days, leaving fixed and other sessions alone", () => {
    const result = rescheduleMissed(input);
    expect(result.strategy).toBe("gaps");
    expect(result.diff.moved.map((m) => m.sessionId).sort()).toEqual(["flex-1", "flex-2"]);
    expect(result.diff.moved.every((m) => m.to.date !== sat)).toBe(true);
    expect(result.diff.removed).toEqual([]);
    expect(result.diff.unchanged).toBe(1); // "other"
    const after = planAfter(input, result);
    expect(after.find((s) => s.id === "fixed")).toMatchObject({ date: sat, start: "18:00" });
    expectWithinLimits(input, after);
    // Nothing new lands in the blocked window.
    for (const m of result.diff.moved) expect(m.to.date === sat && m.to.start < "20:00" && m.to.end > "14:00").toBe(false);
    expect(result.explanation).toMatch(/^2 planned sessions no longer fit your week \(Family function\)\. StudyFlow fitted the work/);
    expect(result.explanation).toMatch(/Your 1 fixed or manual session was not touched\./);
  });

  it("spreads a missed session's minutes over several days within the daily limit", () => {
    const missed = session("m", { taskId: "big", subjectId: "chemistry", date: day(-1), start: "16:00", durationMinutes: 135, status: "missed" });
    const fixedTomorrow = session("fx", { taskId: "big", subjectId: "chemistry", date: day(1), start: "16:00", isFixed: true, durationMinutes: 60 });
    const busy = [0, 1, 2, 3].map((i) => session(`p${i}`, { taskId: "t1", date: day(i), start: "18:00", durationMinutes: 45 }));
    const missedInput = {
      ...baseInput({
        profile: { maxDailyMinutes: 120, sessionMinutes: 45, breakMinutes: 10, bufferPercent: 0, restDays: [] },
        existingSessions: [missed, fixedTomorrow, ...busy],
        tasks: [
          task("big", { subjectId: "chemistry", estimatedMinutes: 195, deadline: day(10) }),
          task("t1", { estimatedMinutes: 180, deadline: day(10) }),
        ],
      }),
      missedSessionIds: ["m"],
    };
    const result = rescheduleMissed(missedInput);
    const added = result.diff.added.filter((s) => s.taskId === "big");
    expect(added.reduce((sum, s) => sum + s.durationMinutes, 0)).toBe(135);
    expect(new Set(added.map((s) => s.date)).size).toBe(added.length); // one per day
    expect(added.length).toBeGreaterThanOrEqual(3);
    // Tomorrow already has this task's fixed session, and spreading allows one per task per day.
    expect(added.filter((s) => s.date === day(1))).toHaveLength(0);
    const after = planAfter(missedInput, result);
    expect(after.find((s) => s.id === "fx")).toMatchObject({ date: day(1), start: "16:00" });
    expectWithinLimits(missedInput, after);
  });
});

function weekdayOfDate(date: string) {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}
