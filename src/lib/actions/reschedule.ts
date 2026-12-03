"use server";

import { nowInTimeZone } from "@/lib/dates";
import { DatabaseNotReadyError, getPlanData } from "@/lib/db/queries";
import { buildRescheduleView, cantStudyTodayBlock, CANT_STUDY_TITLE, type RescheduleView } from "@/lib/plan/reschedule-view";
import { getTimeZone } from "@/lib/time.server";
import { applyRescheduleSchema } from "@/lib/validation/schemas";
import type { ActionResult } from "./result";
import { dbFailure, revalidateApp, withSession } from "./server";

const NEEDS_MIGRATION = "The database needs an update: run supabase/migrations/0003_tracking.sql in the Supabase SQL Editor.";

/**
 * Runs the engine's rescheduleMissed() on the current data and returns the
 * diff to preview. With cantStudyToday, the rest of today is treated as
 * blocked (nothing is saved until the student applies it).
 */
export async function previewReschedule(options: { cantStudyToday?: boolean } = {}): Promise<ActionResult<RescheduleView>> {
  return withSession<RescheduleView>(async () => {
    try {
      const now = nowInTimeZone(await getTimeZone());
      const data = await getPlanData(now.date);
      const view = buildRescheduleView({
        data,
        today: now.date,
        nowTime: now.time,
        batchId: crypto.randomUUID(),
        cantStudyToday: options.cantStudyToday === true,
      });
      return { ok: true, message: "Changes ready to review.", data: view };
    } catch (error) {
      if (error instanceof DatabaseNotReadyError) return { ok: false, error: error.message };
      console.error("previewReschedule failed", error);
      return { ok: false, error: "Couldn't work out the changes. Please try again." };
    }
  });
}

/** Applies a previewed reschedule in one transaction (apply_reschedule()). */
export async function applyReschedule(payload: unknown): Promise<ActionResult> {
  const parsed = applyRescheduleSchema.safeParse(payload);
  if (!parsed.success) return { ok: false, error: "These changes couldn't be read. Review them again." };
  const v = parsed.data;

  return withSession(async ({ supabase }) => {
    const now = nowInTimeZone(await getTimeZone());
    // The blocked time starts now (server time), not when the preview was made.
    const block = v.blockToday ? cantStudyTodayBlock(now.date, now.time) : null;
    const { data, error } = await supabase.rpc("apply_reschedule", {
      p_batch_id: v.batchId,
      p_today: now.date,
      p_now: now.time,
      p_add: v.add.map((s) => ({ task_id: s.taskId, date: s.date, start_time: s.start, duration_minutes: s.durationMinutes })),
      p_move: v.move.map((s) => ({ id: s.id, date: s.date, start_time: s.start, duration_minutes: s.durationMinutes })),
      p_remove: v.remove,
      p_handled: v.handled,
      p_block: block ? { title: CANT_STUDY_TITLE, date: block.date, start_time: block.start } : null,
    });
    if (error) {
      if (error.hint === "stale_plan") {
        return { ok: false, error: "Your plan changed since this preview (or time moved on). Review the changes again." };
      }
      if (error.code === "PGRST202" || error.code === "42883") return { ok: false, error: NEEDS_MIGRATION };
      return dbFailure(error);
    }
    revalidateApp();
    if (data.status === "duplicate") return { ok: true, message: "These changes were already applied." };
    const parts = [
      data.added && `${data.added} added`,
      data.moved && `${data.moved} moved`,
      data.removed && `${data.removed} removed`,
    ].filter(Boolean);
    const what = parts.length ? `Plan updated: ${parts.join(", ")}.` : "Plan checked: no changes needed.";
    return { ok: true, message: block ? `Rest of today blocked. ${what}` : what };
  });
}
