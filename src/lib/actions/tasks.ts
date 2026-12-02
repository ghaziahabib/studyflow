"use server";

import { TASK_STATUS_LABELS } from "@/lib/labels";
import { formValues, idSchema, taskSchema, taskStatusSchema } from "@/lib/validation/schemas";
import type { ActionResult } from "./result";
import { NOT_FOUND, dbFailure, invalid, revalidateApp, withSession } from "./server";

const MISSING_SUBJECT = { missingParent: "That subject no longer exists. Pick another one." };

export async function createTask(formData: FormData): Promise<ActionResult<{ id: string }>> {
  const parsed = taskSchema.safeParse(formValues(formData));
  if (!parsed.success) return invalid(parsed.error);
  // New tasks always start as "to do".
  const task = { ...parsed.data };
  delete task.status;

  return withSession<{ id: string }>(async ({ supabase, userId }) => {
    const { data, error } = await supabase
      .from("tasks")
      .insert({ ...task, user_id: userId })
      .select("id")
      .single();
    // The (subject_id, user_id) foreign key also rejects other students' subjects.
    if (error) return dbFailure(error, MISSING_SUBJECT);
    revalidateApp();
    return { ok: true, message: "Task added.", data: { id: data.id } };
  });
}

export async function updateTask(id: string, formData: FormData): Promise<ActionResult> {
  const parsedId = idSchema.safeParse(id);
  const parsed = taskSchema.safeParse(formValues(formData));
  if (!parsedId.success) return NOT_FOUND;
  if (!parsed.success) return invalid(parsed.error);

  return withSession(async ({ supabase }) => {
    const { data, error } = await supabase
      .from("tasks")
      .update(parsed.data)
      .eq("id", parsedId.data)
      .select("id");
    if (error) return dbFailure(error, MISSING_SUBJECT);
    if (data.length !== 1) return NOT_FOUND;
    revalidateApp();
    return { ok: true, message: "Task updated." };
  });
}

export async function setTaskStatus(id: string, status: string): Promise<ActionResult> {
  const parsedId = idSchema.safeParse(id);
  const parsedStatus = taskStatusSchema.safeParse(status);
  if (!parsedId.success) return NOT_FOUND;
  if (!parsedStatus.success) return { ok: false, error: "Unknown status." };

  return withSession(async ({ supabase }) => {
    const { data, error } = await supabase
      .from("tasks")
      .update({ status: parsedStatus.data })
      .eq("id", parsedId.data)
      .select("title");
    if (error) return dbFailure(error);
    if (data.length !== 1) return NOT_FOUND;
    revalidateApp();
    return { ok: true, message: `“${data[0].title}” marked ${TASK_STATUS_LABELS[parsedStatus.data].toLowerCase()}.` };
  });
}

export async function deleteTask(id: string): Promise<ActionResult> {
  const parsedId = idSchema.safeParse(id);
  if (!parsedId.success) return NOT_FOUND;

  return withSession(async ({ supabase }) => {
    const { data, error } = await supabase.from("tasks").delete().eq("id", parsedId.data).select("id");
    if (error) return dbFailure(error);
    if (data.length !== 1) return NOT_FOUND;
    revalidateApp();
    return { ok: true, message: "Task deleted." };
  });
}
