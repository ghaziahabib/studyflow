-- StudyFlow 0002: saving generated plans (step 4).
-- Paste into the Supabase SQL Editor and run once, after 0001_init.sql.
-- Runs in one transaction and is safe to re-run.
--
--   * study_sessions.type: what kind of study a session is (same values as
--     tasks.type). Planned sessions copy their task's type.
--   * plan_batches: one row per saved plan. Its id comes from the preview, so
--     pressing "Save plan" twice (or a retried request) can't save twice.
--   * save_plan(): replaces the student's future flexible auto sessions with a
--     new plan in a single transaction.

begin;

-- ---------------------------------------------------------------------------
-- study_sessions.type
-- ---------------------------------------------------------------------------

alter table public.study_sessions
  add column if not exists type text not null default 'other'
  check (type in ('assignment', 'exam_prep', 'topic_revision', 'past_paper', 'other'));

-- Sessions created before this column existed take their task's type.
update public.study_sessions s
set type = t.type
from public.tasks t
where t.id = s.task_id and t.user_id = s.user_id and s.type = 'other' and t.type <> 'other';

-- ---------------------------------------------------------------------------
-- plan_batches (append-only log of saved plans)
-- ---------------------------------------------------------------------------

create table if not exists public.plan_batches (
  id               uuid primary key, -- generated with the preview, not here
  user_id          uuid not null references auth.users (id) on delete cascade,
  plan_start       date not null,
  sessions_added   integer not null default 0 check (sessions_added >= 0),
  sessions_removed integer not null default 0 check (sessions_removed >= 0),
  created_at       timestamptz not null default now()
);

create index if not exists plan_batches_user_idx on public.plan_batches (user_id, created_at desc);

alter table public.plan_batches enable row level security;

drop policy if exists "own rows: select" on public.plan_batches;
drop policy if exists "own rows: insert" on public.plan_batches;
drop policy if exists "own rows: update" on public.plan_batches;
create policy "own rows: select" on public.plan_batches for select to authenticated
  using (user_id = (select auth.uid()));
create policy "own rows: insert" on public.plan_batches for insert to authenticated
  with check (user_id = (select auth.uid()));
-- save_plan() fills in the counts after inserting the row.
create policy "own rows: update" on public.plan_batches for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- save_plan(batch, today, now, sessions)
--
-- p_sessions: [{ "task_id": uuid, "date": "YYYY-MM-DD", "start_time": "HH:MM",
--                "duration_minutes": int }, ...]
-- p_today / p_now: the student's local date and time, computed by the server.
--
-- Returns { "status": "saved", "added": n, "removed": m }, or
--         { "status": "duplicate" } if this batch was already saved.
-- Raises with hint 'stale_plan' if the preview is out of date (a session now
-- starts in the past, or one of its tasks was deleted). Nothing is changed then.
--
-- SECURITY INVOKER: runs as the signed-in student, so RLS applies to every
-- statement and a student can only ever touch their own rows.
-- ---------------------------------------------------------------------------

create or replace function public.save_plan(
  p_batch_id uuid,
  p_today    date,
  p_now      time,
  p_sessions jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid       uuid := auth.uid();
  v_count   integer;
  v_removed integer;
  v_added   integer;
begin
  if uid is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  if p_batch_id is null or p_today is null or p_now is null
     or jsonb_typeof(p_sessions) is distinct from 'array' then
    raise exception 'Invalid plan' using errcode = '22023';
  end if;
  v_count := jsonb_array_length(p_sessions);
  if v_count > 1000 then
    raise exception 'Plan too large' using errcode = '22023';
  end if;

  -- One save at a time per student (double clicks, two open tabs). The lock is
  -- released when the transaction ends.
  perform pg_advisory_xact_lock(hashtextextended('save_plan:' || uid::text, 0));

  -- Same preview saved before? Then this is a repeat submit: change nothing.
  insert into public.plan_batches (id, user_id, plan_start)
  values (p_batch_id, uid, p_today)
  on conflict (id) do nothing;
  if not found then
    return jsonb_build_object('status', 'duplicate');
  end if;

  -- Time has moved on since the preview: a proposed session now starts in the past.
  if exists (
    select 1
    from jsonb_to_recordset(p_sessions) as x (date date, start_time time)
    where x.date < p_today or (x.date = p_today and x.start_time < p_now)
  ) then
    raise exception 'This plan is out of date' using errcode = 'P0001', hint = 'stale_plan';
  end if;

  -- Replace only future flexible auto sessions. Manual, fixed, completed,
  -- partial, missed and past sessions are never touched. (Same rule as
  -- isFlexibleFutureSession() in src/lib/scheduler/reschedule.ts.)
  delete from public.study_sessions s
  where s.user_id = uid
    and s.source = 'auto'
    and not s.is_fixed
    and s.status = 'planned'
    and (s.date > p_today or (s.date = p_today and s.start_time >= p_now));
  get diagnostics v_removed = row_count;

  -- Subject and type come from the task itself, so a session can't be
  -- attached to the wrong subject. The join (plus RLS) drops other students'
  -- tasks and deleted ones, which the count check below turns into an error.
  insert into public.study_sessions
    (user_id, task_id, subject_id, date, start_time, duration_minutes, type, source, is_fixed, status, plan_batch_id)
  select uid, t.id, t.subject_id, x.date, x.start_time, x.duration_minutes, t.type, 'auto', false, 'planned', p_batch_id
  from jsonb_to_recordset(p_sessions) as x (task_id uuid, date date, start_time time, duration_minutes integer)
  join public.tasks t on t.id = x.task_id and t.user_id = uid;
  get diagnostics v_added = row_count;

  if v_added <> v_count then
    raise exception 'A task in this plan no longer exists' using errcode = 'P0001', hint = 'stale_plan';
  end if;

  update public.plan_batches
  set sessions_added = v_added, sessions_removed = v_removed
  where id = p_batch_id;

  return jsonb_build_object('status', 'saved', 'added', v_added, 'removed', v_removed);
end;
$$;

revoke execute on function public.save_plan(uuid, date, time, jsonb) from public, anon;
grant execute on function public.save_plan(uuid, date, time, jsonb) to authenticated;

commit;
