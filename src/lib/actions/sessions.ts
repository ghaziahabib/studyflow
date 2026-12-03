"use server";

import { describeConflicts, findConflicts } from "@/lib/plan/timetable";
import { formValues, idSchema, sessionSchema } from "@/lib/validation/schemas";
import type { ActionResult } from "./result";
import { NOT_FOUND, dbFailure, invalid, revalidateApp, withSession, type SessionContext } from "./server";

type Supabase = SessionContext["supabase"];
type SessionFields = ReturnType<typeof sessionSchema.parse>;

const MISSING_TASK_MESSAGE = "That task no longer exists. Pick another one.";
const MISSING_TASK: ActionResult<never> = {
  ok: false,
  error: MISSING_TASK_MESSAGE,
  fieldErrors: { task_id: "Choose a task." },
};

/** The task's subject: a session's subject always matches its task. */
async function subjectOfTask(supabase: Supabase, taskId: string): Promise<string | null> {
  const { data } = await supabase.from("tasks").select("subject_id").eq("id", taskId).maybeSingle();
  return data?.subject_id ?? null;
}

/**
 * Overlaps are allowed (the student knows best) but worth a warning, checked
 * against blocked events and other sessions on the same day.
 */
async function overlapWarning(supabase: Supabase, v: SessionFields, id?: string): Promise<string | undefined> {
  const [sessions, blocked, tasks] = await Promise.all([
    supabase.from("study_sessions").select("id, task_id, date, start_time, duration_minutes, status").eq("date", v.date),
    supabase.from("blocked_events").select("*"),
    supabase.from("tasks").select("id, title"),
  ]);
  if (sessions.error || blocked.error || tasks.error) return undefined; // the write succeeded; skip the extra check
  const taskTitles = new Map(tasks.data.map((t) => [t.id, t.title]));
  const titles = new Map(sessions.data.map((s) => [s.id, taskTitles.get(s.task_id) ?? "another session"]));
  const conflicts = findConflicts(
    { date: v.date, start: v.start_time, durationMinutes: v.duration_minutes, id },
    sessions.data,
    blocked.data,
    (s) => titles.get(s.id) ?? "another session",
  );
  return describeConflicts(conflicts);
}

/** A session the student adds by hand. StudyFlow never moves these. */
export async function createSession(formData: FormData): Promise<ActionResult<{ id: string }>> {
  const parsed = sessionSchema.safeParse(formValues(formData));
  if (!parsed.success) return invalid(parsed.error);
  const v = parsed.data;

  return withSession<{ id: string }>(async ({ supabase, userId }) => {
    const subjectId = await subjectOfTask(supabase, v.task_id);
    if (!subjectId) return MISSING_TASK;
    const { data, error } = await supabase
      .from("study_sessions")
      .insert({ ...v, user_id: userId, subject_id: subjectId, source: "manual", status: "planned" })
      .select("id")
      .single();
    if (error) return dbFailure(error, { missingParent: MISSING_TASK_MESSAGE });
    revalidateApp();
    return { ok: true, message: "Session added.", data: { id: data.id }, warning: await overlapWarning(supabase, v, data.id) };
  });
}

/**
 * Edits a session. The dialog pre-ticks "fixed" when editing a planned
 * (auto) session, so a later re-plan won't overwrite the student's change.
 */
export async function updateSession(id: string, formData: FormData): Promise<ActionResult> {
  const parsedId = idSchema.safeParse(id);
  const parsed = sessionSchema.safeParse(formValues(formData));
  if (!parsedId.success) return NOT_FOUND;
  if (!parsed.success) return invalid(parsed.error);
  const v = parsed.data;

  return withSession(async ({ supabase }) => {
    const subjectId = await subjectOfTask(supabase, v.task_id);
    if (!subjectId) return MISSING_TASK;
    const { data, error } = await supabase
      .from("study_sessions")
      .update({ ...v, subject_id: subjectId })
      .eq("id", parsedId.data)
      .select("id");
    if (error) return dbFailure(error, { missingParent: MISSING_TASK_MESSAGE });
    if (data.length !== 1) return NOT_FOUND;
    revalidateApp();
    return { ok: true, message: "Session updated.", warning: await overlapWarning(supabase, v, parsedId.data) };
  });
}

export async function deleteSession(id: string): Promise<ActionResult> {
  const parsedId = idSchema.safeParse(id);
  if (!parsedId.success) return NOT_FOUND;

  return withSession(async ({ supabase }) => {
    const { data, error } = await supabase.from("study_sessions").delete().eq("id", parsedId.data).select("id");
    if (error) return dbFailure(error);
    if (data.length !== 1) return NOT_FOUND;
    revalidateApp();
    return { ok: true, message: "Session deleted." };
  });
}
