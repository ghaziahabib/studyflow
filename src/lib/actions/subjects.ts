"use server";

import { formValues, idSchema, subjectSchema } from "@/lib/validation/schemas";
import type { ActionResult } from "./result";
import { NOT_FOUND, dbFailure, invalid, revalidateApp, withSession } from "./server";

const DUPLICATE = { duplicate: "You already have a subject with that name." };

export async function createSubject(formData: FormData): Promise<ActionResult<{ id: string }>> {
  const parsed = subjectSchema.safeParse(formValues(formData));
  if (!parsed.success) return invalid(parsed.error);

  return withSession<{ id: string }>(async ({ supabase, userId }) => {
    const { data, error } = await supabase
      .from("subjects")
      .insert({ ...parsed.data, user_id: userId })
      .select("id")
      .single();
    if (error) return dbFailure(error, DUPLICATE);
    revalidateApp();
    return { ok: true, message: `${parsed.data.name} added.`, data: { id: data.id } };
  });
}

export async function updateSubject(id: string, formData: FormData): Promise<ActionResult> {
  const parsedId = idSchema.safeParse(id);
  const parsed = subjectSchema.safeParse(formValues(formData));
  if (!parsedId.success) return NOT_FOUND;
  if (!parsed.success) return invalid(parsed.error);

  return withSession(async ({ supabase }) => {
    const { data, error } = await supabase
      .from("subjects")
      .update(parsed.data)
      .eq("id", parsedId.data)
      .select("id");
    if (error) return dbFailure(error, DUPLICATE);
    if (data.length !== 1) return NOT_FOUND;
    revalidateApp();
    return { ok: true, message: `${parsed.data.name} updated.` };
  });
}

/** Deletes the subject and (by cascade) its tasks, sessions and past papers. */
export async function deleteSubject(id: string): Promise<ActionResult> {
  const parsedId = idSchema.safeParse(id);
  if (!parsedId.success) return NOT_FOUND;

  return withSession(async ({ supabase }) => {
    const { data, error } = await supabase.from("subjects").delete().eq("id", parsedId.data).select("name");
    if (error) return dbFailure(error);
    if (data.length !== 1) return NOT_FOUND;
    revalidateApp();
    return { ok: true, message: `${data[0].name} deleted.` };
  });
}
