"use server";

import { nowInTimeZone } from "@/lib/dates";
import type { MarkSessionResult, SessionStatus } from "@/lib/db/types";
import { formatMinutes } from "@/lib/duration";
import { getTimeZone } from "@/lib/time.server";
import { confidenceSchema, extraEstimateSchema, markSessionSchema } from "@/lib/validation/schemas";
import type { ActionResult } from "./result";
import { NOT_FOUND, dbFailure, revalidateApp, withSession } from "./server";

const NEEDS_MIGRATION = "The database needs an update: run supabase/migrations/0003_tracking.sql in the Supabase SQL Editor.";

export type MarkOutcome = MarkSessionResult & {
  /** The task has now had at least its estimated time: ask "Is this task done?". */
  reachedEstimate: boolean;
};

/**
 * Marks a session completed / partial / missed (or back to planned, for undo).
 * mark_session() updates the session and its task's minutes_completed in one
 * transaction, adding only the difference, so re-marking never double counts.
 */
export async function markSession(input: {
  id: string;
  status: SessionStatus;
  actualMinutes?: number | null;
  note?: string | null;
}): Promise<ActionResult<MarkOutcome>> {
  const parsed = markSessionSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Couldn't read that. Try again." };
  }
  const { id, status, actualMinutes, note } = parsed.data;

  return withSession<MarkOutcome>(async ({ supabase }) => {
    const now = nowInTimeZone(await getTimeZone());
    const { data, error } = await supabase.rpc("mark_session", {
      p_session_id: id,
      p_status: status,
      p_actual: status === "partial" ? actualMinutes : null,
      p_note: note || null,
      p_today: now.date,
      p_now: now.time,
    });
    if (error) {
      if (error.hint === "future_session") return { ok: false, error: "This session hasn't started yet." };
      if (error.hint === "bad_minutes") return { ok: false, error: "Minutes studied must be between 1 and the session length." };
      if (error.code === "P0002") return NOT_FOUND;
      if (error.code === "PGRST202" || error.code === "42883") return { ok: false, error: NEEDS_MIGRATION };
      return dbFailure(error);
    }
    revalidateApp();
    const outcome: MarkOutcome = {
      ...data,
      reachedEstimate: data.task_status !== "done" && data.minutes_completed >= data.estimated_minutes,
    };
    const messages: Record<SessionStatus, string> = {
      completed: `Nice work! ${formatMinutes(data.actual_minutes ?? 0)} added to “${data.task_title}”.`,
      partial: `Logged ${formatMinutes(data.actual_minutes ?? 0)} on “${data.task_title}”.`,
      missed: "Marked as missed. You can fit the work back into your plan.",
      planned: "Undone.",
    };
    return { ok: true, message: messages[status], data: outcome };
  });
}

/** "No, I need more time": raises the task's estimate. */
export async function addEstimatedTime(input: { taskId: string; minutes: number }): Promise<ActionResult> {
  const parsed = extraEstimateSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid time." };
  const { taskId, minutes } = parsed.data;

  return withSession(async ({ supabase }) => {
    const { data: task, error: readError } = await supabase
      .from("tasks")
      .select("estimated_minutes")
      .eq("id", taskId)
      .maybeSingle();
    if (readError) return dbFailure(readError);
    if (!task) return NOT_FOUND;
    const estimated = Math.min(6000, task.estimated_minutes + minutes);
    const { data, error } = await supabase
      .from("tasks")
      .update({ estimated_minutes: estimated, status: "in_progress" })
      .eq("id", taskId)
      .select("id");
    if (error) return dbFailure(error);
    if (data.length !== 1) return NOT_FOUND;
    revalidateApp();
    return { ok: true, message: `Added ${formatMinutes(minutes)}. StudyFlow will plan it in.` };
  });
}

export async function setTaskConfidence(input: { taskId: string; confidence: number }): Promise<ActionResult> {
  const parsed = confidenceSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Pick a number from 1 to 5." };

  return withSession(async ({ supabase }) => {
    const { data, error } = await supabase
      .from("tasks")
      .update({ confidence: parsed.data.confidence })
      .eq("id", parsed.data.taskId)
      .select("id");
    if (error) return dbFailure(error);
    if (data.length !== 1) return NOT_FOUND;
    revalidateApp();
    return { ok: true, message: "Confidence updated." };
  });
}
