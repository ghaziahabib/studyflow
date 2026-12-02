"use server";

import { findOverlap, formatTimeRange } from "@/lib/clock";
import { weekdayName } from "@/lib/labels";
import { availabilitySchema, formValues, idSchema } from "@/lib/validation/schemas";
import type { ActionResult } from "./result";
import { NOT_FOUND, dbFailure, invalid, revalidateApp, withSession } from "./server";

function overlapError(weekday: number, start: string, end: string): ActionResult<never> {
  return {
    ok: false,
    error: `That overlaps your ${weekdayName(weekday)} slot ${formatTimeRange(start, end)}. Edit that slot instead.`,
    fieldErrors: { start_time: "Overlaps an existing slot." },
  };
}

/** Adds the same time slot to one or more weekdays. */
export async function createAvailabilitySlots(formData: FormData): Promise<ActionResult> {
  const parsed = availabilitySchema.safeParse(formValues(formData, ["weekdays"]));
  if (!parsed.success) return invalid(parsed.error);
  const { weekdays, start_time, end_time } = parsed.data;

  return withSession(async ({ supabase, userId }) => {
    const { data: existing, error: readError } = await supabase
      .from("availability_slots")
      .select("id, weekday, start_time, end_time")
      .in("weekday", weekdays);
    if (readError) return dbFailure(readError);

    for (const weekday of weekdays) {
      const clash = findOverlap({ weekday, start_time, end_time }, existing);
      if (clash) return overlapError(clash.weekday, clash.start_time, clash.end_time);
    }

    const rows = weekdays.map((weekday) => ({ user_id: userId, weekday, start_time, end_time }));
    const { data, error } = await supabase.from("availability_slots").insert(rows).select("id");
    if (error) return dbFailure(error);
    if (data.length !== rows.length) return { ok: false, error: "Couldn't save every slot. Refresh and check." };
    revalidateApp();
    return { ok: true, message: rows.length === 1 ? "Time slot added." : `Time slot added to ${rows.length} days.` };
  });
}

export async function updateAvailabilitySlot(id: string, formData: FormData): Promise<ActionResult> {
  const parsedId = idSchema.safeParse(id);
  const parsed = availabilitySchema.safeParse(formValues(formData, ["weekdays"]));
  if (!parsedId.success) return NOT_FOUND;
  if (!parsed.success) return invalid(parsed.error);
  if (parsed.data.weekdays.length !== 1) {
    return { ok: false, error: "Choose exactly one day.", fieldErrors: { weekdays: "Choose exactly one day." } };
  }
  const slot = { id: parsedId.data, weekday: parsed.data.weekdays[0], ...parsed.data };

  return withSession(async ({ supabase }) => {
    const { data: existing, error: readError } = await supabase
      .from("availability_slots")
      .select("id, weekday, start_time, end_time")
      .eq("weekday", slot.weekday);
    if (readError) return dbFailure(readError);
    const clash = findOverlap(slot, existing);
    if (clash) return overlapError(clash.weekday, clash.start_time, clash.end_time);

    const { data, error } = await supabase
      .from("availability_slots")
      .update({ weekday: slot.weekday, start_time: slot.start_time, end_time: slot.end_time })
      .eq("id", slot.id)
      .select("id");
    if (error) return dbFailure(error);
    if (data.length !== 1) return NOT_FOUND;
    revalidateApp();
    return { ok: true, message: "Time slot updated." };
  });
}

export async function deleteAvailabilitySlot(id: string): Promise<ActionResult> {
  const parsedId = idSchema.safeParse(id);
  if (!parsedId.success) return NOT_FOUND;

  return withSession(async ({ supabase }) => {
    const { data, error } = await supabase.from("availability_slots").delete().eq("id", parsedId.data).select("id");
    if (error) return dbFailure(error);
    if (data.length !== 1) return NOT_FOUND;
    revalidateApp();
    return { ok: true, message: "Time slot removed." };
  });
}
