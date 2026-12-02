"use server";

import { blockedEventSchema, formValues, idSchema } from "@/lib/validation/schemas";
import type { ActionResult } from "./result";
import { NOT_FOUND, dbFailure, invalid, revalidateApp, withSession } from "./server";

export async function createBlockedEvent(formData: FormData): Promise<ActionResult> {
  const parsed = blockedEventSchema.safeParse(formValues(formData));
  if (!parsed.success) return invalid(parsed.error);

  return withSession(async ({ supabase, userId }) => {
    const { error } = await supabase
      .from("blocked_events")
      .insert({ ...parsed.data, user_id: userId })
      .select("id")
      .single();
    if (error) return dbFailure(error);
    revalidateApp();
    return { ok: true, message: `“${parsed.data.title}” blocked out.` };
  });
}

export async function updateBlockedEvent(id: string, formData: FormData): Promise<ActionResult> {
  const parsedId = idSchema.safeParse(id);
  const parsed = blockedEventSchema.safeParse(formValues(formData));
  if (!parsedId.success) return NOT_FOUND;
  if (!parsed.success) return invalid(parsed.error);

  return withSession(async ({ supabase }) => {
    const { data, error } = await supabase
      .from("blocked_events")
      .update(parsed.data)
      .eq("id", parsedId.data)
      .select("id");
    if (error) return dbFailure(error);
    if (data.length !== 1) return NOT_FOUND;
    revalidateApp();
    return { ok: true, message: `“${parsed.data.title}” updated.` };
  });
}

export async function deleteBlockedEvent(id: string): Promise<ActionResult> {
  const parsedId = idSchema.safeParse(id);
  if (!parsedId.success) return NOT_FOUND;

  return withSession(async ({ supabase }) => {
    const { data, error } = await supabase.from("blocked_events").delete().eq("id", parsedId.data).select("title");
    if (error) return dbFailure(error);
    if (data.length !== 1) return NOT_FOUND;
    revalidateApp();
    return { ok: true, message: `“${data[0].title}” removed.` };
  });
}
