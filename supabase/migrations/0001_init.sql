-- StudyFlow: initial schema.
-- Paste into the Supabase SQL Editor and run once. Runs in one transaction and
-- is safe to re-run (if not exists / or replace / drop ... if exists).
--
-- Conventions
--   * Every table: id uuid PK, user_id -> auth.users (on delete cascade),
--     created_at, updated_at (maintained by trigger).
--   * Weekdays are 0-6 with 0 = Sunday (same as JavaScript Date#getDay).
--   * Calendar dates are `date`, wall-clock times are `time` (in the student's
--     timezone, stored on profiles). '24:00' is a valid end_time ("end of day").
--   * Child rows reference their parent with (parent_id, user_id), so a row can
--     never point at another student's subject or task, even by guessing an id.
--   * RLS on every table: a student can only see and change their own rows.

begin;

-- ---------------------------------------------------------------------------
-- Shared helpers
-- ---------------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- profiles (one per user, created automatically on sign-up)
-- ---------------------------------------------------------------------------

create table if not exists public.profiles (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null unique references auth.users (id) on delete cascade,
  name              text check (char_length(name) between 1 and 80),
  level             text check (level in ('O', 'AS', 'A')),
  -- IANA zone, e.g. 'Asia/Karachi'. Null until known; the app then falls back
  -- to the zone detected in the browser.
  timezone          text check (char_length(timezone) between 1 and 64),
  max_daily_minutes integer not null default 180 check (max_daily_minutes between 30 and 720),
  session_minutes   integer not null default 45 check (session_minutes between 15 and 180),
  break_minutes     integer not null default 10 check (break_minutes between 0 and 60),
  -- Share of free time deliberately left empty for the unexpected.
  buffer_percent    integer not null default 15 check (buffer_percent between 0 and 50),
  rest_days         integer[] not null default '{}'
                    check (rest_days <@ array[0, 1, 2, 3, 4, 5, 6]),
  onboarded_at      timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- subjects
-- ---------------------------------------------------------------------------

create table if not exists public.subjects (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users (id) on delete cascade,
  name          text not null check (char_length(trim(name)) between 1 and 80),
  board         text not null default 'Cambridge International'
                check (char_length(board) between 1 and 80),
  level         text check (level in ('O', 'AS', 'A')),
  syllabus_code text check (char_length(syllabus_code) between 1 and 20),
  exam_date     date,
  target_grade  text check (char_length(target_grade) between 1 and 4),
  colour        text not null default '#4f46e5' check (colour ~ '^#[0-9a-fA-F]{6}$'),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (id, user_id) -- target for (subject_id, user_id) foreign keys
);

create unique index if not exists subjects_user_name_key
  on public.subjects (user_id, lower(trim(name)));

-- ---------------------------------------------------------------------------
-- tasks
-- ---------------------------------------------------------------------------

create table if not exists public.tasks (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references auth.users (id) on delete cascade,
  subject_id        uuid not null,
  title             text not null check (char_length(trim(title)) between 1 and 200),
  type              text not null default 'assignment'
                    check (type in ('assignment', 'exam_prep', 'topic_revision', 'past_paper', 'other')),
  deadline          date not null,
  estimated_minutes integer not null check (estimated_minutes between 5 and 6000),
  difficulty        smallint not null default 3 check (difficulty between 1 and 5),
  confidence        smallint check (confidence between 1 and 5),
  -- The student's own override on top of the computed priority.
  priority_boost    smallint not null default 0 check (priority_boost between -2 and 2),
  status            text not null default 'todo' check (status in ('todo', 'in_progress', 'done')),
  minutes_completed integer not null default 0 check (minutes_completed >= 0),
  notes             text check (char_length(notes) <= 2000),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (id, user_id),
  foreign key (subject_id, user_id) references public.subjects (id, user_id) on delete cascade
);

create index if not exists tasks_user_deadline_idx on public.tasks (user_id, deadline);
create index if not exists tasks_subject_idx on public.tasks (subject_id, user_id);
create index if not exists tasks_user_open_idx on public.tasks (user_id) where status <> 'done';

-- ---------------------------------------------------------------------------
-- availability_slots (when the student is free to study; several per day)
-- ---------------------------------------------------------------------------

create table if not exists public.availability_slots (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users (id) on delete cascade,
  weekday    smallint not null check (weekday between 0 and 6),
  start_time time not null,
  end_time   time not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_time > start_time)
);

create index if not exists availability_user_weekday_idx
  on public.availability_slots (user_id, weekday, start_time);

-- ---------------------------------------------------------------------------
-- blocked_events (never schedulable: school, tuition, family, ...)
-- Either weekly recurring (weekday set) or one-off (event_date set).
-- ---------------------------------------------------------------------------

create table if not exists public.blocked_events (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users (id) on delete cascade,
  title      text not null check (char_length(trim(title)) between 1 and 120),
  kind       text not null default 'other'
             check (kind in ('school', 'tuition', 'family', 'sport', 'other')),
  weekday    smallint check (weekday between 0 and 6),
  event_date date,
  start_time time not null,
  end_time   time not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_time > start_time),
  check ((weekday is null) <> (event_date is null)) -- exactly one of the two
);

create index if not exists blocked_events_user_weekday_idx
  on public.blocked_events (user_id, weekday) where weekday is not null;
create index if not exists blocked_events_user_date_idx
  on public.blocked_events (user_id, event_date) where event_date is not null;

-- ---------------------------------------------------------------------------
-- study_sessions (written by the scheduler in step 3+)
-- ---------------------------------------------------------------------------

create table if not exists public.study_sessions (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references auth.users (id) on delete cascade,
  task_id          uuid not null,
  subject_id       uuid not null,
  date             date not null,
  start_time       time not null,
  duration_minutes integer not null check (duration_minutes between 5 and 600),
  source           text not null default 'auto' check (source in ('auto', 'manual')),
  -- Fixed sessions are never moved by rescheduling.
  is_fixed         boolean not null default false,
  status           text not null default 'planned'
                   check (status in ('planned', 'completed', 'partial', 'missed')),
  actual_minutes   integer check (actual_minutes between 0 and 600),
  notes            text check (char_length(notes) <= 2000),
  -- Groups the sessions produced by one scheduler run.
  plan_batch_id    uuid,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  foreign key (task_id, user_id) references public.tasks (id, user_id) on delete cascade,
  foreign key (subject_id, user_id) references public.subjects (id, user_id) on delete cascade
);

create index if not exists study_sessions_user_date_idx on public.study_sessions (user_id, date, start_time);
create index if not exists study_sessions_task_idx on public.study_sessions (task_id, user_id);
create index if not exists study_sessions_subject_idx on public.study_sessions (subject_id, user_id);
create index if not exists study_sessions_batch_idx on public.study_sessions (plan_batch_id)
  where plan_batch_id is not null;

-- ---------------------------------------------------------------------------
-- past_papers
-- ---------------------------------------------------------------------------

create table if not exists public.past_papers (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users (id) on delete cascade,
  subject_id    uuid not null,
  paper_code    text not null check (char_length(trim(paper_code)) between 1 and 20), -- e.g. 9709/42
  exam_session  text check (char_length(exam_session) between 1 and 40),             -- e.g. May/June 2024
  attempted_on  date not null default current_date,
  marks         integer check (marks >= 0),
  total_marks   integer check (total_marks > 0),
  minutes_taken integer check (minutes_taken between 1 and 600),
  notes         text check (char_length(notes) <= 2000),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check (marks is null or total_marks is null or marks <= total_marks),
  foreign key (subject_id, user_id) references public.subjects (id, user_id) on delete cascade
);

create index if not exists past_papers_user_subject_idx
  on public.past_papers (user_id, subject_id, attempted_on desc);

-- ---------------------------------------------------------------------------
-- ai_usage (per-day request counter for rate limiting, step 7)
-- ---------------------------------------------------------------------------

create table if not exists public.ai_usage (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users (id) on delete cascade,
  date          date not null default current_date,
  request_count integer not null default 0 check (request_count >= 0),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (user_id, date)
);

-- ---------------------------------------------------------------------------
-- updated_at triggers
-- ---------------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array[
    'profiles', 'subjects', 'tasks', 'availability_slots', 'blocked_events',
    'study_sessions', 'past_papers', 'ai_usage'
  ] loop
    execute format('drop trigger if exists set_updated_at on public.%I', t);
    execute format(
      'create trigger set_updated_at before update on public.%I
         for each row execute function public.set_updated_at()', t);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Row Level Security: own rows only
-- ---------------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array[
    'profiles', 'subjects', 'tasks', 'availability_slots', 'blocked_events',
    'study_sessions', 'past_papers'
  ] loop
    execute format('alter table public.%I enable row level security', t);

    execute format('drop policy if exists "own rows: select" on public.%I', t);
    execute format('drop policy if exists "own rows: insert" on public.%I', t);
    execute format('drop policy if exists "own rows: update" on public.%I', t);
    execute format('drop policy if exists "own rows: delete" on public.%I', t);

    -- (select auth.uid()) is evaluated once per query, not once per row.
    execute format(
      'create policy "own rows: select" on public.%I for select to authenticated
         using (user_id = (select auth.uid()))', t);
    execute format(
      'create policy "own rows: insert" on public.%I for insert to authenticated
         with check (user_id = (select auth.uid()))', t);
    execute format(
      'create policy "own rows: update" on public.%I for update to authenticated
         using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
    execute format(
      'create policy "own rows: delete" on public.%I for delete to authenticated
         using (user_id = (select auth.uid()))', t);
  end loop;
end;
$$;

-- ai_usage is read-only for students: if they could write it they could reset
-- their own rate limit. The server increments it with the service role (step 7).
alter table public.ai_usage enable row level security;
drop policy if exists "own rows: select" on public.ai_usage;
create policy "own rows: select" on public.ai_usage for select to authenticated
  using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Auto-create a profile on sign-up
-- ---------------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  tz text := new.raw_user_meta_data ->> 'timezone';
begin
  -- Keep the browser-detected timezone sent at sign-up, if it is a real zone.
  if tz is not null and not exists (select 1 from pg_catalog.pg_timezone_names where name = tz) then
    tz := null;
  end if;

  insert into public.profiles (user_id, timezone)
  values (new.id, tz)
  on conflict (user_id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- The trigger function is only for the trigger, not for API callers.
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- Accounts created before this migration (e.g. while testing step 1).
insert into public.profiles (user_id)
select id from auth.users
on conflict (user_id) do nothing;

commit;
