import "server-only";
import { revalidatePath } from "next/cache";
import type { PostgrestError } from "@supabase/supabase-js";
import type { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { fieldErrors } from "@/lib/validation/schemas";
import type { ActionResult } from "./result";

/**
 * Helpers shared by the Server Actions in this folder. Every action uses the
 * student's own session client (never the service role), so RLS applies.
 */

export type SessionContext = {
  supabase: Awaited<ReturnType<typeof createClient>>;
  userId: string;
};

const SESSION_EXPIRED: ActionResult<never> = {
  ok: false,
  error: "Your session has expired. Please log in again.",
};

/** Runs `fn` with a signed-in session client, or returns a session error. */
export async function withSession<T>(
  fn: (ctx: SessionContext) => Promise<ActionResult<T>>,
): Promise<ActionResult<T>> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return SESSION_EXPIRED;
  return fn({ supabase, userId: user.id });
}

export function invalid(error: z.ZodError): ActionResult<never> {
  return { ok: false, error: "Please fix the highlighted fields.", fieldErrors: fieldErrors(error) };
}

/** Turns a database error into a message a student can act on. */
export function dbFailure(
  error: PostgrestError,
  messages: { duplicate?: string; missingParent?: string } = {},
): ActionResult<never> {
  switch (error.code) {
    case "23505":
      return { ok: false, error: messages.duplicate ?? "That already exists." };
    case "23503":
      return { ok: false, error: messages.missingParent ?? "A linked item no longer exists. Refresh and try again." };
    case "23514":
      return { ok: false, error: "Some values are out of range. Check the form and try again." };
    case "42P01":
    case "PGRST205":
      return { ok: false, error: "The database isn't set up yet. Run the migration in Supabase first." };
    case "42501":
      return { ok: false, error: "You don't have permission to change that." };
    default:
      console.error("Database error", error);
      return { ok: false, error: "Couldn't save your changes. Please try again." };
  }
}

/**
 * Update/delete under RLS doesn't error on rows you can't see: it silently
 * matches nothing. So we select the affected ids and require exactly one.
 */
export const NOT_FOUND: ActionResult<never> = {
  ok: false,
  error: "That item no longer exists. It may have been deleted. Refresh the page.",
};

/** Data changed: refresh every /app page (and drop stale prefetches). */
export function revalidateApp() {
  revalidatePath("/app", "layout");
}
