"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { APP_HOME, safeNextPath } from "@/lib/auth/paths";
import { isValidTimeZone } from "@/lib/time";

export type AuthFormState = {
  error?: string;
  /** Shown instead of the form, e.g. "check your email". */
  notice?: string;
  email?: string;
};

const credentialsSchema = z.object({
  email: z.email("Enter a valid email address.").trim().toLowerCase(),
  password: z.string().min(8, "Password must be at least 8 characters.").max(72),
});

function readCredentials(formData: FormData) {
  return credentialsSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
}

export async function login(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const email = String(formData.get("email") ?? "");
  const parsed = readCredentials(formData);
  if (!parsed.success) return { error: parsed.error.issues[0].message, email };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);

  if (error) {
    const message =
      error.code === "email_not_confirmed"
        ? "Please confirm your email first. Check your inbox for the link."
        : error.code === "invalid_credentials"
          ? "Incorrect email or password."
          : "Could not log in. Please try again.";
    return { error: message, email };
  }

  redirect(safeNextPath(formData.get("next")));
}

export async function signup(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const email = String(formData.get("email") ?? "");
  const parsed = readCredentials(formData);
  if (!parsed.success) return { error: parsed.error.issues[0].message, email };

  const origin = (await headers()).get("origin") ?? "";
  const supabase = await createClient();
  // Browser-detected timezone; the sign-up trigger copies it onto the profile.
  const timezone = formData.get("timezone");
  const { data, error } = await supabase.auth.signUp({
    ...parsed.data,
    options: {
      emailRedirectTo: `${origin}/auth/callback`,
      data: isValidTimeZone(timezone) ? { timezone } : {},
    },
  });

  if (error) {
    const message =
      error.code === "user_already_exists"
        ? "An account with this email already exists. Try logging in."
        : error.code === "weak_password"
          ? "That password is too weak. Try a longer one."
          : "Could not create your account. Please try again.";
    return { error: message, email };
  }

  // Email confirmation disabled in Supabase: the user is signed in right away.
  if (data.session) redirect(APP_HOME);

  // Confirmation enabled (the Supabase default). Same message whether or not
  // the address was already registered, so accounts can't be enumerated.
  return {
    notice: `We sent a confirmation link to ${parsed.data.email}. Open it to finish creating your account.`,
  };
}

export async function logout() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
