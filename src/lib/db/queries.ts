import "server-only";
import { cache } from "react";
import type { PostgrestError } from "@supabase/supabase-js";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
import type { AvailabilitySlot, BlockedEvent, Profile, Subject, Task } from "@/lib/db/types";

/**
 * Read queries for Server Components. All use the student's session client,
 * so RLS limits results to their own rows. Deduplicated per request with
 * React `cache`. Render callers inside <Suspense> (they read cookies).
 */

/** Thrown when the tables don't exist yet, i.e. the migration hasn't been run. */
export class DatabaseNotReadyError extends Error {
  constructor() {
    super(
      "The database tables don't exist yet. Run supabase/migrations/0001_init.sql in the Supabase SQL Editor, then reload.",
    );
    this.name = "DatabaseNotReadyError";
  }
}

function fail(error: PostgrestError, what: string): never {
  // 42P01: undefined table (Postgres). PGRST205: table not in PostgREST schema cache.
  if (error.code === "42P01" || error.code === "PGRST205") throw new DatabaseNotReadyError();
  throw new Error(`Could not load ${what}: ${error.message}`);
}

export const getProfile = cache(async (): Promise<Profile | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase.from("profiles").select("*").maybeSingle();
  if (error) fail(error, "your profile");
  return data;
});

export const getSubjects = cache(async (): Promise<Subject[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("subjects")
    .select("*")
    .order("exam_date", { ascending: true, nullsFirst: false })
    .order("name");
  if (error) fail(error, "subjects");
  return data;
});

export const getTasks = cache(async (): Promise<Task[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("tasks")
    .select("*")
    .order("deadline")
    .order("created_at");
  if (error) fail(error, "tasks");
  return data;
});

export const getAvailability = cache(async (): Promise<AvailabilitySlot[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("availability_slots")
    .select("*")
    .order("weekday")
    .order("start_time");
  if (error) fail(error, "availability");
  return data;
});

export const getBlockedEvents = cache(async (): Promise<BlockedEvent[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("blocked_events")
    .select("*")
    .order("event_date", { ascending: true, nullsFirst: true })
    .order("weekday")
    .order("start_time");
  if (error) fail(error, "blocked events");
  return data;
});

export { getCurrentUser };
