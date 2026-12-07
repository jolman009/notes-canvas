-- Phase 10: Prompt and countdown timer for live sessions
-- Run in Supabase SQL Editor after phase9_session_expiry.sql.
-- Safe to run more than once. It only adds things; it changes no existing data.
--
-- What this adds:
--   1. Two new columns on board_sessions:
--        prompt         - the question the host shows to the room (up to 280 characters)
--        timer_ends_at  - when the countdown reaches zero (empty = no timer running)
--   2. set_session_prompt(session_id, prompt)   - host sets or clears the prompt
--   3. set_session_timer(session_id, seconds)   - host starts a countdown, or stops it with 0
--
-- Everyone on the board already receives live updates for board_sessions
-- (set up in phase 8), so guests see the prompt and timer change right away.
-- Guests can read these columns through the existing "board members can read
-- sessions" rule. Only the host can change them, through the two functions.

-- ============================================================
-- Columns
-- ============================================================
alter table public.board_sessions
  add column if not exists prompt text not null default '';

alter table public.board_sessions
  add column if not exists timer_ends_at timestamptz;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'board_sessions_prompt_length'
      and conrelid = 'public.board_sessions'::regclass
  ) then
    alter table public.board_sessions
      add constraint board_sessions_prompt_length
      check (char_length(prompt) <= 280);
  end if;
end;
$$;

-- ============================================================
-- Helper: find a running session and check the caller is its host
-- ============================================================
create or replace function public.require_session_host(target_session_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  session_row public.board_sessions%rowtype;
begin
  if auth.uid() is null then
    raise exception 'AUTH_REQUIRED';
  end if;

  select *
  into session_row
  from public.board_sessions
  where id = target_session_id
    and ended_at is null
    and expires_at > now()
  limit 1;

  if session_row.id is null then
    raise exception 'SESSION_NOT_FOUND';
  end if;

  if session_row.host_user_id <> auth.uid() then
    raise exception 'NOT_SESSION_HOST';
  end if;
end;
$$;

revoke all on function public.require_session_host(uuid) from public;
revoke all on function public.require_session_host(uuid) from anon;
grant execute on function public.require_session_host(uuid) to authenticated;

-- ============================================================
-- RPC: set_session_prompt
-- An empty prompt clears it. Longer text is cut to 280 characters.
-- ============================================================
create or replace function public.set_session_prompt(
  target_session_id uuid,
  new_prompt text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.require_session_host(target_session_id);

  update public.board_sessions
  set prompt = left(trim(coalesce(new_prompt, '')), 280)
  where id = target_session_id;
end;
$$;

revoke all on function public.set_session_prompt(uuid, text) from public;
revoke all on function public.set_session_prompt(uuid, text) from anon;
grant execute on function public.set_session_prompt(uuid, text) to authenticated;

-- ============================================================
-- RPC: set_session_timer
-- duration_seconds > 0 starts a countdown from now (at most 1 hour).
-- 0 or empty stops the timer.
-- The end time is worked out on the database clock, so every device counts
-- down to the same moment.
-- ============================================================
create or replace function public.set_session_timer(
  target_session_id uuid,
  duration_seconds integer
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.require_session_host(target_session_id);

  update public.board_sessions
  set timer_ends_at = case
    when duration_seconds is null or duration_seconds <= 0 then null
    else now() + make_interval(secs => least(duration_seconds, 3600))
  end
  where id = target_session_id;
end;
$$;

revoke all on function public.set_session_timer(uuid, integer) from public;
revoke all on function public.set_session_timer(uuid, integer) from anon;
grant execute on function public.set_session_timer(uuid, integer) to authenticated;

-- ============================================================
-- Check (optional): run this after the script. It should return two rows.
-- ============================================================
-- select column_name, data_type
-- from information_schema.columns
-- where table_schema = 'public'
--   and table_name = 'board_sessions'
--   and column_name in ('prompt', 'timer_ends_at');
