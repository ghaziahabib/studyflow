import "server-only";
import { cache } from "react";
import type { PostgrestError } from "@supabase/supabase-js";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
import type { AvailabilitySlot, BlockedEvent, PastPaper, Profile, StudySession, Subject, Task } from "@/lib/db/types";
import type { PlanData } from "@/lib/plan/engine-input";

/**
 * Read queries for Server Components. All use the student's session client,
 * so RLS limits results to their own rows. Deduplicated per request with
 * React `cache`. Render callers inside <Suspense> (they read cookies).
 */

/** Thrown when the tables don't exist yet, i.e. the migration hasn't been run. */
export class DatabaseNotReadyError extends Error {
  constructor() {
    super(
      "The database isn't fully set up. Run the files in supabase/migrations in order in the Supabase SQL Editor, then reload.",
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

/** Sessions on dates from `from` to `to` inclusive (`to` omitted: no end), in time order. */
export const getSessionsBetween = cache(async (from: string, to?: string): Promise<StudySession[]> => {
  const supabase = await createClient();
  let query = supabase.from("study_sessions").select("*").gte("date", from);
  if (to) query = query.lte("date", to);
  const { data, error } = await query.order("date").order("start_time").order("id");
  if (error) fail(error, "study sessions");
  return data;
});

export const getPastPaperScores = cache(
  async (): Promise<Pick<PastPaper, "subject_id" | "marks" | "total_marks">[]> => {
    const supabase = await createClient();
    const { data, error } = await supabase.from("past_papers").select("subject_id, marks, total_marks");
    if (error) fail(error, "past papers");
    return data;
  },
);

/** Everything the scheduler needs for a plan starting `today`. */
export async function getPlanData(today: string): Promise<PlanData> {
  const [profile, subjects, tasks, availability, blocked, sessions, pastPapers] = await Promise.all([
    getProfile(),
    getSubjects(),
    getTasks(),
    getAvailability(),
    getBlockedEvents(),
    getSessionsBetween(today),
    getPastPaperScores(),
  ]);
  return { profile, subjects, tasks, availability, blocked, sessions, pastPapers };
}

export { getCurrentUser };
