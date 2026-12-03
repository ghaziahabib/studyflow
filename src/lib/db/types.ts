/**
 * Database types, mirroring supabase/migrations/*.sql by hand, in the
 * shape Supabase's generator produces, so `createClient<Database>()` types
 * every query. Keep in sync with the migrations.
 *
 * Postgres -> TS: date = "YYYY-MM-DD", time = "HH:MM:SS" ("24:00:00" = end of
 * day), timestamptz = ISO string. Weekdays are 0-6 with 0 = Sunday.
 */

export const LEVELS = ["O", "AS", "A"] as const;
export type Level = (typeof LEVELS)[number];

export const TASK_TYPES = ["assignment", "exam_prep", "topic_revision", "past_paper", "other"] as const;
export type TaskType = (typeof TASK_TYPES)[number];

export const TASK_STATUSES = ["todo", "in_progress", "done"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const BLOCKED_KINDS = ["school", "tuition", "family", "sport", "other"] as const;
export type BlockedKind = (typeof BLOCKED_KINDS)[number];

export const SESSION_SOURCES = ["auto", "manual"] as const;
export type SessionSource = (typeof SESSION_SOURCES)[number];

export const SESSION_STATUSES = ["planned", "completed", "partial", "missed"] as const;
export type SessionStatus = (typeof SESSION_STATUSES)[number];

/** 0 = Sunday ... 6 = Saturday (JavaScript Date#getDay). */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

type Timestamps = { created_at: string; updated_at: string };

export type Profile = {
  id: string;
  user_id: string;
  name: string | null;
  level: Level | null;
  timezone: string | null;
  max_daily_minutes: number;
  session_minutes: number;
  break_minutes: number;
  buffer_percent: number;
  rest_days: number[];
  onboarded_at: string | null;
} & Timestamps;

export type Subject = {
  id: string;
  user_id: string;
  name: string;
  board: string;
  level: Level | null;
  syllabus_code: string | null;
  exam_date: string | null;
  target_grade: string | null;
  colour: string;
} & Timestamps;

export type Task = {
  id: string;
  user_id: string;
  subject_id: string;
  title: string;
  type: TaskType;
  deadline: string;
  estimated_minutes: number;
  difficulty: number;
  confidence: number | null;
  priority_boost: number;
  status: TaskStatus;
  minutes_completed: number;
  notes: string | null;
} & Timestamps;

export type AvailabilitySlot = {
  id: string;
  user_id: string;
  weekday: number;
  start_time: string;
  end_time: string;
} & Timestamps;

export type BlockedEvent = {
  id: string;
  user_id: string;
  title: string;
  kind: BlockedKind;
  /** Set for weekly recurring events (exactly one of weekday / event_date). */
  weekday: number | null;
  /** Set for one-off events. */
  event_date: string | null;
  start_time: string;
  end_time: string;
} & Timestamps;

export type StudySession = {
  id: string;
  user_id: string;
  task_id: string;
  subject_id: string;
  date: string;
  start_time: string;
  duration_minutes: number;
  source: SessionSource;
  is_fixed: boolean;
  status: SessionStatus;
  actual_minutes: number | null;
  notes: string | null;
  /** Kind of study; planned sessions copy their task's type. */
  type: TaskType;
  plan_batch_id: string | null;
  /** A missed/partial session whose unfinished work has been rescheduled. */
  replanned: boolean;
} & Timestamps;

/** One saved plan (append-only). Its id is generated with the preview. */
export type PlanBatch = {
  id: string;
  user_id: string;
  plan_start: string;
  sessions_added: number;
  sessions_removed: number;
  created_at: string;
};

/** What mark_session() returns: the task after the change, and the session's previous state (for undo). */
export type MarkSessionResult = {
  task_id: string;
  task_title: string;
  task_status: TaskStatus;
  minutes_completed: number;
  estimated_minutes: number;
  confidence: number | null;
  /** Minutes this session now counts (null for missed/planned). */
  actual_minutes: number | null;
  previous_status: SessionStatus;
  previous_actual: number | null;
};

export type ApplyRescheduleResult =
  | { status: "applied"; added: number; moved: number; removed: number }
  | { status: "duplicate" };

/** What save_plan() returns. */
export type SavePlanResult =
  | { status: "saved"; added: number; removed: number }
  | { status: "duplicate" };

export type PastPaper = {
  id: string;
  user_id: string;
  subject_id: string;
  paper_code: string;
  exam_session: string | null;
  attempted_on: string;
  marks: number | null;
  total_marks: number | null;
  minutes_taken: number | null;
  notes: string | null;
} & Timestamps;

export type AiUsage = {
  id: string;
  user_id: string;
  date: string;
  request_count: number;
} & Timestamps;

/** Columns the database fills in (id, timestamps) or that have defaults become optional. */
type Insertable<Row, Required extends keyof Row> = Pick<Row, Required> &
  Partial<Omit<Row, Required>>;

type Table<Row, Required extends keyof Row> = {
  Row: Row;
  Insert: Insertable<Row, Required>;
  Update: Partial<Row>;
  Relationships: [];
};

export type Database = {
  public: {
    Tables: {
      profiles: Table<Profile, "user_id">;
      subjects: Table<Subject, "user_id" | "name">;
      tasks: Table<Task, "user_id" | "subject_id" | "title" | "deadline" | "estimated_minutes">;
      availability_slots: Table<AvailabilitySlot, "user_id" | "weekday" | "start_time" | "end_time">;
      blocked_events: Table<BlockedEvent, "user_id" | "title" | "start_time" | "end_time">;
      study_sessions: Table<
        StudySession,
        "user_id" | "task_id" | "subject_id" | "date" | "start_time" | "duration_minutes"
      >;
      past_papers: Table<PastPaper, "user_id" | "subject_id" | "paper_code">;
      ai_usage: Table<AiUsage, "user_id">;
      plan_batches: Table<PlanBatch, "id" | "user_id" | "plan_start">;
    };
    Views: { [_ in never]: never };
    Functions: {
      save_plan: {
        Args: {
          p_batch_id: string;
          p_today: string;
          p_now: string;
          p_sessions: { task_id: string; date: string; start_time: string; duration_minutes: number }[];
        };
        Returns: SavePlanResult;
      };
      mark_session: {
        Args: {
          p_session_id: string;
          p_status: SessionStatus;
          p_actual: number | null;
          p_note: string | null;
          p_today: string;
          p_now: string;
        };
        Returns: MarkSessionResult;
      };
      apply_reschedule: {
        Args: {
          p_batch_id: string;
          p_today: string;
          p_now: string;
          p_add: { task_id: string; date: string; start_time: string; duration_minutes: number }[];
          p_move: { id: string; date: string; start_time: string; duration_minutes: number }[];
          p_remove: string[];
          p_handled: string[];
          p_block: { title: string; date: string; start_time: string } | null;
        };
        Returns: ApplyRescheduleResult;
      };
    };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};
