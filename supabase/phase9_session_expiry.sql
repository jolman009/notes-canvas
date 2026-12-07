-- Phase 9: Expired live sessions stop granting guest access
-- Run in Supabase SQL Editor after phase8_live_sessions.sql.
-- Safe to run more than once.
--
-- Problem this fixes:
--   Guests who join with a session code are added to board_members. Before this
--   script, they were only removed when the host clicked "End session". If the
--   session simply ran out of time, guests kept access forever, and the expired
--   session also blocked the host from starting a new one on the same board.
--
-- What this script adds:
--   1. remove_session_guests(session_id)  - internal helper, shared by "end" and "expire"
--   2. end_board_session(...)             - same behaviour as before, now uses the helper
--   3. expire_board_sessions()            - ends every session past its expires_at and
--                                           removes its guests. The app calls this when
--                                           a board loads, when a session is started,
--                                           and when the countdown reaches zero.
--   4. An optional pg_cron job that runs expire_board_sessions() every minute, so
--      expired guests are removed even if nobody has the board open.

-- ============================================================
-- Index: find expired-but-not-ended sessions quickly
-- ============================================================
create index if not exists idx_board_sessions_open_expiry
  on public.board_sessions (expires_at) where ended_at is null;

-- ============================================================
-- Helper: remove the guests a session added to board_members
-- ============================================================
create or replace function public.remove_session_guests(target_session_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  session_row public.board_sessions%rowtype;
  removed_count integer;
begin
  select *
  into session_row
  from public.board_sessions
  where id = target_session_id;

  if session_row.id is null then
    return 0;
  end if;

  -- Same rule as phase 8: only remove memberships that the session created
  -- (participants who are not the host and whose membership started at or
  -- after the session was created). People who were already board members
  -- before joining the session keep their access.
  delete from public.board_members bm
  where bm.board_id = session_row.board_id
    and bm.user_id in (
      select sp.user_id
      from public.session_participants sp
      where sp.session_id = target_session_id
    )
    and bm.user_id <> session_row.host_user_id
    and bm.role <> 'owner'
    and bm.created_at >= session_row.created_at;

  get diagnostics removed_count = row_count;
  return removed_count;
end;
$$;

-- Internal only: nobody calls this directly from the app.
revoke all on function public.remove_session_guests(uuid) from public;
revoke all on function public.remove_session_guests(uuid) from anon;
revoke all on function public.remove_session_guests(uuid) from authenticated;

-- ============================================================
-- RPC: end_board_session (host clicks "End")
-- ============================================================
create or replace function public.end_board_session(target_session_id uuid)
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
  limit 1;

  if session_row.id is null then
    raise exception 'SESSION_NOT_FOUND';
  end if;

  if session_row.host_user_id <> auth.uid() then
    raise exception 'NOT_SESSION_HOST';
  end if;

  update public.board_sessions
  set ended_at = now()
  where id = target_session_id;

  perform public.remove_session_guests(target_session_id);
end;
$$;

revoke all on function public.end_board_session(uuid) from public;
grant execute on function public.end_board_session(uuid) to authenticated;

-- ============================================================
-- RPC: expire_board_sessions (time ran out)
-- ============================================================
-- Ends every session whose expires_at has passed and removes its guests.
-- It only ever touches sessions that are already expired, so it is safe to let
-- any signed-in user (including anonymous guests) trigger it.
-- Returns how many sessions were closed.
create or replace function public.expire_board_sessions()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  expired_row record;
  closed_count integer := 0;
begin
  for expired_row in
    select id, expires_at
    from public.board_sessions
    where ended_at is null
      and expires_at <= now()
    for update skip locked
  loop
    update public.board_sessions
    set ended_at = expired_row.expires_at
    where id = expired_row.id;

    perform public.remove_session_guests(expired_row.id);
    closed_count := closed_count + 1;
  end loop;

  return closed_count;
end;
$$;

revoke all on function public.expire_board_sessions() from public;
grant execute on function public.expire_board_sessions() to authenticated;

-- ============================================================
-- Clean up sessions that already expired before this script ran
-- ============================================================
select public.expire_board_sessions();

-- ============================================================
-- Optional: run the cleanup every minute with pg_cron
-- ============================================================
-- This only does something if the pg_cron extension is turned on
-- (Supabase dashboard > Database > Extensions > pg_cron). If it is off, this
-- block prints a notice and skips. The app still cleans up on its own; the
-- cron job just covers the case where nobody opens the board after it expires.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid)
    from cron.job
    where jobname = 'expire-board-sessions';

    perform cron.schedule(
      'expire-board-sessions',
      '* * * * *',
      'select public.expire_board_sessions();'
    );
    raise notice 'pg_cron job "expire-board-sessions" scheduled every minute.';
  else
    raise notice 'pg_cron is not enabled. Skipping the scheduled cleanup (optional).';
  end if;
end;
$$;
