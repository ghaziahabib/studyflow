"use server";

import { redirect } from "next/navigation";
import { formValues, profileSchema, studyLimitsSchema } from "@/lib/validation/schemas";
import type { ActionResult } from "./result";
import { dbFailure, invalid, revalidateApp, withSession } from "./server";

/*
 * Profiles are upserted on user_id: the sign-up trigger normally creates the
 * row, but an upsert also covers accounts made before the migration ran.
 */

export async function updateProfile(formData: FormData): Promise<ActionResult> {
  const parsed = profileSchema.safeParse(formValues(formData));
  if (!parsed.success) return invalid(parsed.error);

  return withSession(async ({ supabase, userId }) => {
    const { data, error } = await supabase
      .from("profiles")
      .upsert({ user_id: userId, ...parsed.data }, { onConflict: "user_id" })
      .select("id");
    if (error) return dbFailure(error);
    if (data.length !== 1) return { ok: false, error: "Couldn't save your profile. Please try again." };
    revalidateApp();
    return { ok: true, message: "Profile saved." };
  });
}

export async function updateStudyLimits(formData: FormData): Promise<ActionResult> {
  const parsed = studyLimitsSchema.safeParse(formValues(formData, ["rest_days"]));
  if (!parsed.success) return invalid(parsed.error);

  return withSession(async ({ supabase, userId }) => {
    const { data, error } = await supabase
      .from("profiles")
      .upsert({ user_id: userId, ...parsed.data }, { onConflict: "user_id" })
      .select("id");
    if (error) return dbFailure(error);
    if (data.length !== 1) return { ok: false, error: "Couldn't save your study limits. Please try again." };
    revalidateApp();
    return { ok: true, message: "Study limits saved." };
  });
}

/** Marks onboarding as done (finished or skipped) and goes to the dashboard. */
export async function completeOnboarding(): Promise<ActionResult> {
  const result = await withSession(async ({ supabase, userId }) => {
    const { data, error } = await supabase
      .from("profiles")
      .upsert({ user_id: userId, onboarded_at: new Date().toISOString() }, { onConflict: "user_id" })
      .select("id");
    if (error) return dbFailure(error);
    if (data.length !== 1) return { ok: false, error: "Couldn't finish setup. Please try again." };
    revalidateApp();
    return { ok: true, message: "You're all set." };
  });
  // redirect() throws, so only call it after a confirmed write.
  if (result.ok) redirect("/app");
  return result;
}
