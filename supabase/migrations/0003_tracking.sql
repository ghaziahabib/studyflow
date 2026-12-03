-- StudyFlow 0003: session tracking and adaptive rescheduling (step 5).
-- Paste into the Supabase SQL Editor and run once, after 0002_plans.sql.
-- Runs in one transaction and is safe to re-run.
--
--   * study_sessions.replanned: true once a missed/partial session's unfinished
--     work has been rescheduled, so the "Your plan needs adjusting" banner goes away.
--   * mark_session(): marks a session completed / partial / missed (or back to
--     planned) and keeps the task's minutes_completed in step, atomically.
--   * apply_reschedule(): applies a previewed reschedule (add / move / remove)
--     in one transaction. Only flexible future auto sessions can be moved or
--     removed; fixed, manual, completed and past sessions never change.

begin;

alter table public.study_sessions
  add column if not exists replanned boolean not null default false;

create index if not exists study_sessions_needs_replan_idx
  on public.study_sessions (user_id)
  where status in ('missed', 'partial') and not replanned;

-- ---------------------------------------------------------------------------
-- mark_session(session, status, actual minutes, note, today, now)
--
-- Completed counts the whole session; partial counts p_actual minutes (1 to the
-- session length); missed and planned count nothing. The task's
-- minutes_completed changes by the difference from what the session counted
-- before, so re-marking or undoing never double counts.
-- Raises hint 'future_session' when marking a session that hasn't started.
-- ---------------------------------------------------------------------------

create or replace function public.mark_session(
  p_session_id uuid,
  p_status     text,
  p_actual     integer,
  p_note       text,
  p_today      date,
  p_now        time
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid       uuid := auth.uid();
  s         public.study_sessions;
  t         public.tasks;
  v_actual  integer;
  v_delta   integer;
  v_note    text := nullif(trim(coalesce(p_note, '')), '');
begin
  if uid is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  if p_status is null or p_status not in ('planned', 'completed', 'partial', 'missed') then
    raise exception 'Unknown status' using errcode = '22023';
  end if;

  select * into s from public.study_sessions
  where id = p_session_id and user_id = uid
  for update;
  if not found then
    raise exception 'Session not found' using errcode = 'P0002';
  end if;

  if p_status <> 'planned' and (s.date > p_today or (s.date = p_today and s.start_time > p_now)) then
    raise exception 'This session hasn''t started yet' using errcode = 'P0001', hint = 'future_session';
  end if;

  if p_status = 'partial' and (p_actual is null or p_actual < 1 or p_actual > s.duration_minutes) then
    raise exception 'Minutes studied must be between 1 and the session length' using errcode = '22023', hint = 'bad_minutes';
  end if;

  v_actual := case p_status
    when 'completed' then s.duration_minutes
    when 'partial' then p_actual
    else null
  end;
  v_delta := coalesce(v_actual, 0)
           - case when s.status in ('completed', 'partial') then coalesce(s.actual_minutes, 0) else 0 end;

  update public.study_sessions
  set status = p_status,
      actual_minutes = v_actual,
      notes = case
        when v_note is null then notes
        else left(case when notes is null then v_note else notes || E'\n' || v_note end, 2000)
      end,
      -- A new miss or partial needs rescheduling again.
      replanned = case when p_status in ('missed', 'partial') and p_status <> s.status then false else replanned end
  where id = s.id;

  update public.tasks
  set minutes_completed = greatest(0, minutes_completed + v_delta),
      status = case when status = 'todo' and minutes_completed + v_delta > 0 then 'in_progress' else status end
  where id = s.task_id and user_id = uid
  returning * into t;

  return jsonb_build_object(
    'task_id', t.id,
    'task_title', t.title,
    'task_status', t.status,
    'minutes_completed', t.minutes_completed,
    'estimated_minutes', t.estimated_minutes,
    'confidence', t.confidence,
    'actual_minutes', v_actual,
    'previous_status', s.status,
    'previous_actual', s.actual_minutes
  );
end;
$$;

revoke execute on function public.mark_session(uuid, text, integer, text, date, time) from public, anon;
grant execute on function public.mark_session(uuid, text, integer, text, date, time) to authenticated;

-- ---------------------------------------------------------------------------
-- apply_reschedule(batch, today, now, add, move, remove, handled, block)
--
-- p_add:    [{ task_id, date, start_time, duration_minutes }]   new auto sessions
-- p_move:   [{ id, date, start_time, duration_minutes }]        existing sessions
-- p_remove: session ids to delete
-- p_handled: missed/partial session ids whose work this plan covers
-- p_block:  optional { title, date, start_time } blocked until end of day
--           ("I can't study today"), created in the same transaction
--
-- Returns { status: 'applied', added, moved, removed } or { status: 'duplicate' }.
-- Raises hint 'stale_plan' (changing nothing) if anything no longer matches
-- the preview: a target time is in the past, or a session to move/remove is no
-- longer a flexible future auto session (edited, fixed, deleted, marked...).
-- ---------------------------------------------------------------------------

create or replace function public.apply_reschedule(
  p_batch_id uuid,
  p_today    date,
  p_now      time,
  p_add      jsonb,
  p_move     jsonb,
  p_remove   uuid[],
  p_handled  uuid[],
  p_block    jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid       uuid := auth.uid();
  v_added   integer;
  v_moved   integer;
  v_removed integer;
begin
  if uid is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  if p_batch_id is null or p_today is null or p_now is null
     or jsonb_typeof(p_add) is distinct from 'array' or jsonb_typeof(p_move) is distinct from 'array'
     or jsonb_array_length(p_add) + jsonb_array_length(p_move) + coalesce(cardinality(p_remove), 0) > 1000 then
    raise exception 'Invalid reschedule' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('save_plan:' || uid::text, 0));

  insert into public.plan_batches (id, user_id, plan_start)
  values (p_batch_id, uid, p_today)
  on conflict (id) do nothing;
  if not found then
    return jsonb_build_object('status', 'duplicate');
  end if;

  if exists (
    select 1 from jsonb_to_recordset(p_add || p_move) as x (date date, start_time time)
    where x.date < p_today or (x.date = p_today and x.start_time < p_now)
  ) then
    raise exception 'This plan is out of date' using errcode = 'P0001', hint = 'stale_plan';
  end if;

  if p_block is not null then
    insert into public.blocked_events (user_id, title, kind, event_date, start_time, end_time)
    values (uid, left(coalesce(p_block ->> 'title', 'Busy'), 120), 'other',
            (p_block ->> 'date')::date, (p_block ->> 'start_time')::time, '24:00');
  end if;

  -- Only flexible future auto sessions may be removed or moved (same rule as
  -- isFlexibleFutureSession() in src/lib/scheduler/reschedule.ts).
  delete from public.study_sessions s
  where s.user_id = uid and s.id = any (coalesce(p_remove, '{}'))
    and s.source = 'auto' and not s.is_fixed and s.status = 'planned'
    and (s.date > p_today or (s.date = p_today and s.start_time >= p_now));
  get diagnostics v_removed = row_count;
  if v_removed <> coalesce(cardinality(p_remove), 0) then
    raise exception 'A session changed since the preview' using errcode = 'P0001', hint = 'stale_plan';
  end if;

  update public.study_sessions s
  set date = x.date, start_time = x.start_time, duration_minutes = x.duration_minutes, plan_batch_id = p_batch_id
  from jsonb_to_recordset(p_move) as x (id uuid, date date, start_time time, duration_minutes integer)
  where s.id = x.id and s.user_id = uid
    and s.source = 'auto' and not s.is_fixed and s.status = 'planned'
    and (s.date > p_today or (s.date = p_today and s.start_time >= p_now));
  get diagnostics v_moved = row_count;
  if v_moved <> jsonb_array_length(p_move) then
    raise exception 'A session changed since the preview' using errcode = 'P0001', hint = 'stale_plan';
  end if;

  insert into public.study_sessions
    (user_id, task_id, subject_id, date, start_time, duration_minutes, type, source, is_fixed, status, plan_batch_id)
  select uid, t.id, t.subject_id, x.date, x.start_time, x.duration_minutes, t.type, 'auto', false, 'planned', p_batch_id
  from jsonb_to_recordset(p_add) as x (task_id uuid, date date, start_time time, duration_minutes integer)
  join public.tasks t on t.id = x.task_id and t.user_id = uid;
  get diagnostics v_added = row_count;
  if v_added <> jsonb_array_length(p_add) then
    raise exception 'A task in this plan no longer exists' using errcode = 'P0001', hint = 'stale_plan';
  end if;

  update public.study_sessions
  set replanned = true
  where user_id = uid and id = any (coalesce(p_handled, '{}')) and status in ('missed', 'partial');

  update public.plan_batches
  set sessions_added = v_added, sessions_removed = v_removed
  where id = p_batch_id;

  return jsonb_build_object('status', 'applied', 'added', v_added, 'moved', v_moved, 'removed', v_removed);
end;
$$;

revoke execute on function public.apply_reschedule(uuid, date, time, jsonb, jsonb, uuid[], uuid[], jsonb) from public, anon;
grant execute on function public.apply_reschedule(uuid, date, time, jsonb, jsonb, uuid[], uuid[], jsonb) to authenticated;

commit;
