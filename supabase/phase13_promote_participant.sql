-- Phase 13: Promoting a guest during a live session works properly
-- Run in Supabase SQL Editor after phase12_realtime_board_state.sql.
-- Safe to run more than once. It changes no existing data.
--
-- Problems this fixes:
--   When a host changed a guest's role in the participant list, the app sent
--   two separate updates, and the database rules got in the way of both:
--     1. Nothing allowed anyone to update session_participants, so that update
--        was quietly ignored. The guest could edit, but the list went back to
--        showing "viewer" on the next refresh.
--     2. Only the board owner may update board_members. A host who is an editor
--        on the board (not its owner) can start a session, but their promotion
--        did nothing at all.
--
-- What this script adds:
--   set_session_participant_role(session_id, user_id, role)
--     One function that does both updates together, after checking that the
--     caller is the host of a running session.
--
-- Rules it enforces:
--   - Only the session host can call it, and only while the session is running.
--   - The role can only be 'viewer' or 'editor'.
--   - The host cannot change their own role, and nobody can change the board
--     owner's role.
--   - Guests the session added can be changed by any host.
--   - People who were already on the board before the session started keep
--     their access unless the host is the board owner. (An editor host must not
--     be able to lower a colleague's permanent access.)

create or replace function public.set_session_participant_role(
  target_session_id uuid,
  participant_user_id uuid,
  new_role text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  session_row public.board_sessions%rowtype;
  board_owner_id uuid;
  member_created_at timestamptz;
begin
  if auth.uid() is null then
    raise exception 'AUTH_REQUIRED';
  end if;

  if new_role is null or new_role not in ('viewer', 'editor') then
    raise exception 'INVALID_ROLE';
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

  if not exists (
    select 1 from public.session_participants sp
    where sp.session_id = target_session_id
      and sp.user_id = participant_user_id
  ) then
    raise exception 'PARTICIPANT_NOT_FOUND';
  end if;

  select b.owner_user_id
  into board_owner_id
  from public.boards b
  where b.id = session_row.board_id;

  if participant_user_id = session_row.host_user_id
     or participant_user_id = board_owner_id then
    raise exception 'CANNOT_CHANGE_ROLE';
  end if;

  select bm.created_at
  into member_created_at
  from public.board_members bm
  where bm.board_id = session_row.board_id
    and bm.user_id = participant_user_id;

  -- Someone who was on the board before the session started is a permanent
  -- member. Only the board owner may change their access.
  if member_created_at is not null
     and member_created_at < session_row.created_at
     and auth.uid() <> board_owner_id then
    raise exception 'CANNOT_CHANGE_ROLE';
  end if;

  update public.session_participants
  set role = new_role
  where session_id = target_session_id
    and user_id = participant_user_id;

  update public.board_members
  set role = new_role
  where board_id = session_row.board_id
    and user_id = participant_user_id
    and role <> 'owner';
end;
$$;

revoke all on function public.set_session_participant_role(uuid, uuid, text) from public;
revoke all on function public.set_session_participant_role(uuid, uuid, text) from anon;
grant execute on function public.set_session_participant_role(uuid, uuid, text) to authenticated;

-- ============================================================
-- Check (optional): run this after the script. It should return one row.
-- ============================================================
-- select proname from pg_proc where proname = 'set_session_participant_role';
