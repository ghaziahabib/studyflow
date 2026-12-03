/**
 * zod schemas for every form. Server Actions parse FormData with these, so the
 * database only ever receives validated, normalised values. Pure, unit-tested.
 */
import { z } from "zod";
import { BLOCKED_KINDS, LEVELS, TASK_STATUSES, TASK_TYPES } from "@/lib/db/types";
import { END_OF_DAY, isClockTime, minutesOfDay } from "@/lib/clock";
import { isIsoDate } from "@/lib/dates";
import { isValidTimeZone } from "@/lib/time";

// ---------------------------------------------------------------------------
// FormData -> plain object
// ---------------------------------------------------------------------------

/** Turns FormData into an object. Keys in `arrayKeys` always become arrays. */
export function formValues(formData: FormData, arrayKeys: string[] = []): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of new Set(formData.keys())) {
    out[key] = arrayKeys.includes(key) ? formData.getAll(key) : formData.get(key);
  }
  for (const key of arrayKeys) out[key] ??= [];
  return out;
}

/** First error message per field, for showing under inputs. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    out[key] ??= issue.message;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Field builders
// ---------------------------------------------------------------------------

const blankToUndefined = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

const requiredText = (label: string, max: number) =>
  z.preprocess(
    blankToUndefined,
    z
      .string({ error: `${label} is required.` })
      .trim()
      .max(max, `${label} must be at most ${max} characters.`),
  );

/** Optional text: blank becomes null. */
const optionalText = (label: string, max: number) =>
  z.preprocess(
    blankToUndefined,
    z
      .string()
      .trim()
      .max(max, `${label} must be at most ${max} characters.`)
      .optional()
      .transform((v) => v ?? null),
  );

const int = (label: string, min: number, max: number) =>
  z.preprocess(
    blankToUndefined,
    z.coerce
      .number({ error: `${label} is required.` })
      .int(`${label} must be a whole number.`)
      .min(min, `${label} must be at least ${min}.`)
      .max(max, `${label} must be at most ${max}.`),
  );

const optionalInt = (label: string, min: number, max: number) =>
  z.preprocess(
    blankToUndefined,
    z.coerce
      .number()
      .int(`${label} must be a whole number.`)
      .min(min, `${label} must be at least ${min}.`)
      .max(max, `${label} must be at most ${max}.`)
      .optional()
      .transform((v) => v ?? null),
  );

const requiredDate = (label: string) =>
  z.preprocess(
    blankToUndefined,
    z.string({ error: `${label} is required.` }).refine(isIsoDate, `${label} must be a valid date.`),
  );

const optionalDate = (label: string) =>
  z.preprocess(
    blankToUndefined,
    z
      .string()
      .refine(isIsoDate, `${label} must be a valid date.`)
      .optional()
      .transform((v) => v ?? null),
  );

/** "HH:MM". An end time of 00:00 means midnight at the end of the day. */
const clockTime = (label: string, { isEnd = false } = {}) =>
  z.preprocess(
    blankToUndefined,
    z
      .string({ error: `${label} is required.` })
      .refine(isClockTime, `${label} must be a time like 16:30.`)
      .transform((v) => {
        const hhmm = v.slice(0, 5);
        return isEnd && hhmm === "00:00" ? END_OF_DAY : hhmm;
      }),
  );

const checkbox = z.preprocess((v) => v === "on" || v === "true" || v === true, z.boolean());

const optionalEnum = <T extends readonly [string, ...string[]]>(values: T, message: string) =>
  z.preprocess(
    blankToUndefined,
    z
      .enum(values, { error: message })
      .optional()
      .transform((v) => v ?? null),
  );

const weekday = z.coerce.number().int().min(0).max(6);

export const idSchema = z.uuid({ error: "Invalid id." });

// ---------------------------------------------------------------------------
// Profile & study limits
// ---------------------------------------------------------------------------

export const profileSchema = z.object({
  name: optionalText("Name", 80),
  level: optionalEnum(LEVELS, "Choose O, AS or A Level."),
  timezone: z.string({ error: "Choose your timezone." }).refine(isValidTimeZone, "Choose a valid timezone."),
});

export const studyLimitsSchema = z
  .object({
    max_daily_hours: int("Hours", 0, 12),
    max_daily_mins: int("Minutes", 0, 59),
    session_minutes: int("Session length", 15, 180),
    break_minutes: int("Break", 0, 60),
    buffer_percent: int("Buffer", 0, 50),
    rest_days: z.array(weekday).max(6, "Leave at least one day for studying."),
  })
  .transform(({ max_daily_hours, max_daily_mins, rest_days, ...rest }) => ({
    ...rest,
    max_daily_minutes: max_daily_hours * 60 + max_daily_mins,
    rest_days: [...new Set(rest_days)].sort(),
  }))
  .superRefine((v, ctx) => {
    if (v.max_daily_minutes < 30 || v.max_daily_minutes > 720) {
      ctx.addIssue({
        code: "custom",
        path: ["max_daily_hours"],
        message: "Daily maximum must be between 30 minutes and 12 hours.",
      });
    } else if (v.session_minutes > v.max_daily_minutes) {
      ctx.addIssue({
        code: "custom",
        path: ["session_minutes"],
        message: "A session can't be longer than your daily maximum.",
      });
    }
  });

// ---------------------------------------------------------------------------
// Subjects
// ---------------------------------------------------------------------------

export const subjectSchema = z.object({
  name: requiredText("Subject name", 80),
  board: optionalText("Board", 80).transform((v) => v ?? "Cambridge International"),
  level: optionalEnum(LEVELS, "Choose O, AS or A Level."),
  syllabus_code: optionalText("Syllabus code", 20),
  exam_date: optionalDate("Exam date"),
  target_grade: optionalText("Target grade", 4),
  colour: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Choose a colour."),
});

// ---------------------------------------------------------------------------
// Tasks
// ---------------------------------------------------------------------------

export const taskSchema = z
  .object({
    subject_id: z.preprocess(blankToUndefined, z.uuid({ error: "Choose a subject." })),
    title: requiredText("Title", 200),
    type: z.enum(TASK_TYPES, { error: "Choose a task type." }),
    deadline: requiredDate("Deadline"),
    est_hours: int("Hours", 0, 100),
    est_minutes: int("Minutes", 0, 59),
    difficulty: int("Difficulty", 1, 5),
    confidence: optionalInt("Confidence", 1, 5),
    priority_boost: int("Priority", -2, 2),
    notes: optionalText("Notes", 2000),
    status: z.enum(TASK_STATUSES).optional(),
  })
  .transform(({ est_hours, est_minutes, ...rest }) => ({
    ...rest,
    estimated_minutes: est_hours * 60 + est_minutes,
  }))
  .superRefine((v, ctx) => {
    if (v.estimated_minutes < 5 || v.estimated_minutes > 6000) {
      ctx.addIssue({
        code: "custom",
        path: ["est_hours"],
        message: "Estimated time must be between 5 minutes and 100 hours.",
      });
    }
  });

export const taskStatusSchema = z.enum(TASK_STATUSES);

// ---------------------------------------------------------------------------
// Availability
// ---------------------------------------------------------------------------

const endAfterStart = (v: { start_time: string; end_time: string }, ctx: z.RefinementCtx) => {
  if (minutesOfDay(v.end_time) <= minutesOfDay(v.start_time)) {
    ctx.addIssue({ code: "custom", path: ["end_time"], message: "End time must be after the start time." });
  }
};

export const availabilitySchema = z
  .object({
    weekdays: z.array(weekday).min(1, "Pick at least one day."),
    start_time: clockTime("Start time"),
    end_time: clockTime("End time", { isEnd: true }),
  })
  .transform((v) => ({ ...v, weekdays: [...new Set(v.weekdays)] }))
  .superRefine(endAfterStart);

// ---------------------------------------------------------------------------
// Blocked events
// ---------------------------------------------------------------------------

export const blockedEventSchema = z
  .object({
    title: requiredText("Title", 120),
    kind: z.enum(BLOCKED_KINDS, { error: "Choose a type." }),
    repeat: z.enum(["weekly", "once"], { error: "Choose weekly or one-off." }),
    weekday: z.preprocess(blankToUndefined, weekday.optional()),
    event_date: z.preprocess(blankToUndefined, z.string().optional()),
    all_day: checkbox,
    start_time: z.preprocess(blankToUndefined, z.string().optional()),
    end_time: z.preprocess(blankToUndefined, z.string().optional()),
  })
  .superRefine((v, ctx) => {
    if (v.repeat === "weekly" && v.weekday === undefined) {
      ctx.addIssue({ code: "custom", path: ["weekday"], message: "Choose a day of the week." });
    }
    if (v.repeat === "once" && !(v.event_date && isIsoDate(v.event_date))) {
      ctx.addIssue({ code: "custom", path: ["event_date"], message: "Choose a date." });
    }
    if (!v.all_day) {
      if (!v.start_time || !isClockTime(v.start_time)) {
        ctx.addIssue({ code: "custom", path: ["start_time"], message: "Start time is required." });
      }
      if (!v.end_time || !isClockTime(v.end_time)) {
        ctx.addIssue({ code: "custom", path: ["end_time"], message: "End time is required." });
      }
    }
  })
  .transform((v) => {
    const start_time = v.all_day ? "00:00" : v.start_time!.slice(0, 5);
    const rawEnd = v.all_day ? END_OF_DAY : v.end_time!.slice(0, 5);
    return {
      title: v.title,
      kind: v.kind,
      weekday: v.repeat === "weekly" ? v.weekday! : null,
      event_date: v.repeat === "once" ? v.event_date! : null,
      start_time,
      end_time: rawEnd === "00:00" ? END_OF_DAY : rawEnd,
    };
  })
  .superRefine(endAfterStart);

// ---------------------------------------------------------------------------
// Study sessions
// ---------------------------------------------------------------------------

/** Add/edit session form. The subject comes from the task, so it isn't posted. */
export const sessionSchema = z
  .object({
    task_id: z.preprocess(blankToUndefined, z.uuid({ error: "Choose a task." })),
    date: requiredDate("Date"),
    start_time: clockTime("Start time"),
    dur_hours: int("Hours", 0, 10),
    dur_minutes: int("Minutes", 0, 59),
    type: z.enum(TASK_TYPES, { error: "Choose a type." }),
    is_fixed: checkbox,
    notes: optionalText("Notes", 2000),
  })
  .transform(({ dur_hours, dur_minutes, ...rest }) => ({
    ...rest,
    duration_minutes: dur_hours * 60 + dur_minutes,
  }))
  .superRefine((v, ctx) => {
    if (v.duration_minutes < 5 || v.duration_minutes > 600) {
      ctx.addIssue({ code: "custom", path: ["dur_hours"], message: "Duration must be between 5 minutes and 10 hours." });
    } else if (minutesOfDay(v.start_time) + v.duration_minutes > 24 * 60) {
      ctx.addIssue({ code: "custom", path: ["dur_hours"], message: "A session must end by midnight." });
    }
  });

/** The sessions of a previewed plan, sent back when the student saves it. */
export const savePlanSchema = z.object({
  batchId: z.uuid(),
  sessions: z
    .array(
      z.object({
        taskId: z.uuid(),
        date: z.string().refine(isIsoDate),
        start: z.string().refine(isClockTime).transform((v) => v.slice(0, 5)),
        durationMinutes: z.number().int().min(5).max(600),
      }),
    )
    .max(1000),
});

// ---------------------------------------------------------------------------
// Tracking & rescheduling
// ---------------------------------------------------------------------------

export const markSessionSchema = z
  .object({
    id: z.uuid(),
    status: z.enum(["planned", "completed", "partial", "missed"]),
    actualMinutes: z.number().int().min(1, "Enter at least 1 minute.").max(600).nullable().default(null),
    note: z.string().trim().max(500, "Keep the note under 500 characters.").nullable().default(null),
  })
  .superRefine((v, ctx) => {
    if (v.status === "partial" && v.actualMinutes === null) {
      ctx.addIssue({ code: "custom", path: ["actualMinutes"], message: "How many minutes did you study?" });
    }
  });

const sessionTimes = {
  date: z.string().refine(isIsoDate),
  start: z.string().refine(isClockTime).transform((v) => v.slice(0, 5)),
  durationMinutes: z.number().int().min(5).max(600),
};

/** A previewed reschedule, sent back when the student applies it. */
export const applyRescheduleSchema = z.object({
  batchId: z.uuid(),
  add: z.array(z.object({ taskId: z.uuid(), ...sessionTimes })).max(500),
  move: z.array(z.object({ id: z.uuid(), ...sessionTimes })).max(500),
  remove: z.array(z.uuid()).max(500),
  handled: z.array(z.uuid()).max(500),
  blockToday: z.boolean(),
});

export const extraEstimateSchema = z.object({
  taskId: z.uuid(),
  minutes: z.number().int().min(5, "Add at least 5 minutes.").max(3000, "That's more than 50 hours."),
});

export const confidenceSchema = z.object({ taskId: z.uuid(), confidence: z.number().int().min(1).max(5) });
