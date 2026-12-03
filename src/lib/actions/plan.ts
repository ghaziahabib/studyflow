"use server";

import { nowInTimeZone } from "@/lib/dates";
import { DatabaseNotReadyError, getPlanData } from "@/lib/db/queries";
import { previewFromData, type PlanPreview } from "@/lib/plan/preview";
import { getTimeZone } from "@/lib/time.server";
import { savePlanSchema } from "@/lib/validation/schemas";
import type { ActionResult } from "./result";
import { dbFailure, revalidateApp, withSession } from "./server";

const NEEDS_MIGRATION = "The database needs an update: run supabase/migrations/0002_plans.sql in the Supabase SQL Editor.";

/**
 * Runs the scheduler on the student's current data and returns a preview.
 * Saves nothing: the student reviews it and then calls savePlan().
 */
export async function previewPlan(): Promise<ActionResult<PlanPreview>> {
  return withSession<PlanPreview>(async () => {
    try {
      const now = nowInTimeZone(await getTimeZone());
      const data = await getPlanData(now.date);
      // The batch id travels with the preview so saving it twice is harmless.
      const preview = previewFromData(data, now.date, now.time, crypto.randomUUID());
      return { ok: true, message: "Plan ready to review.", data: preview };
    } catch (error) {
      if (error instanceof DatabaseNotReadyError) return { ok: false, error: error.message };
      console.error("previewPlan failed", error);
      return { ok: false, error: "Couldn't build your plan. Please try again." };
    }
  });
}

/**
 * Saves a previewed plan: replaces future flexible auto sessions with these,
 * in one database transaction (save_plan()). Manual, fixed, completed and past
 * sessions are never touched.
 */
export async function savePlan(payload: unknown): Promise<ActionResult> {
  const parsed = savePlanSchema.safeParse(payload);
  if (!parsed.success) return { ok: false, error: "This plan couldn't be read. Generate it again." };
  const { batchId, sessions } = parsed.data;

  return withSession(async ({ supabase }) => {
    const now = nowInTimeZone(await getTimeZone());
    const { data, error } = await supabase.rpc("save_plan", {
      p_batch_id: batchId,
      p_today: now.date,
      p_now: now.time,
      p_sessions: sessions.map((s) => ({
        task_id: s.taskId,
        date: s.date,
        start_time: s.start,
        duration_minutes: s.durationMinutes,
      })),
    });
    if (error) {
      if (error.hint === "stale_plan") {
        return { ok: false, error: "This plan is out of date: time has moved on or a task changed. Generate it again." };
      }
      // Function or new column missing: 0002 hasn't been run.
      if (error.code === "PGRST202" || error.code === "42883" || error.code === "42703") {
        return { ok: false, error: NEEDS_MIGRATION };
      }
      return dbFailure(error);
    }

    revalidateApp();
    if (data.status === "duplicate") return { ok: true, message: "This plan is already saved." };
    const replaced = data.removed > 0 ? ` (replacing ${data.removed} earlier planned session${data.removed === 1 ? "" : "s"})` : "";
    return {
      ok: true,
      message: `Plan saved: ${data.added} session${data.added === 1 ? "" : "s"} added${replaced}.`,
    };
  });
}
