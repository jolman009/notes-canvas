-- Phase 11: Make "Allow anonymous guests" actually block guests when it is off
-- Run in Supabase SQL Editor after phase10_session_prompt_timer.sql.
-- Safe to run more than once.
--
-- Problem this fixes:
--   join_board_session (phase 8) decided whether the caller was an anonymous
--   guest by looking for provider = 'anonymous' in the user's app metadata.
--   Supabase does not set that. It marks guests with the is_anonymous column
--   on auth.users instead. So the check never matched, which meant:
--     1. Guests could join a session even when "Allow anonymous guests" was off.
--     2. Guests were never tagged as "guest" in the participant list.
--
-- What this script does:
--   1. Replaces join_board_session with the same function, reading is_anonymous.
--      Nothing else about joining changes.
--   2. Corrects the "guest" tag on people who already joined past sessions.

-- ============================================================
-- RPC: join_board_session (same as phase 8, with the guest check fixed)
-- ============================================================
create or replace function public.join_board_session(
  session_code text,
  guest_display_name text default ''
)
returns table(board_id uuid, session_id uuid, status text)
language plpgsql
security definer
set search_path = public
as $$
declare
  session_row public.board_sessions%rowtype;
  caller_id uuid;
  caller_is_anonymous boolean;
  membership_exists boolean;
begin
  caller_id := auth.uid();
  if caller_id is null then
    raise exception 'AUTH_REQUIRED';
  end if;

  -- Check if user is an anonymous guest.
  -- is_anonymous is how Supabase marks them. The old provider check is kept
  -- as a fallback so nothing that matched before stops matching.
  select coalesce(u.is_anonymous, false)
      or coalesce(u.raw_app_meta_data->>'provider', '') = 'anonymous'
  into caller_is_anonymous
  from auth.users u
  where u.id = caller_id;

  caller_is_anonymous := coalesce(caller_is_anonymous, false);

  -- Find active session by code
  select *
  into session_row
  from public.board_sessions bs
  where bs.code = upper(trim(session_code))
    and bs.ended_at is null
    and bs.expires_at > now()
  limit 1;

  if session_row.id is null then
    raise exception 'SESSION_NOT_FOUND';
  end if;

  -- Check anonymous permission
  if caller_is_anonymous and not session_row.allow_anonymous then
    raise exception 'SESSION_NO_ANONYMOUS';
  end if;

  -- Check if already a participant
  if exists (
    select 1 from public.session_participants sp
    where sp.session_id = session_row.id
      and sp.user_id = caller_id
  ) then
    return query
    select session_row.board_id, session_row.id, 'already_joined'::text;
    return;
  end if;

  -- Check if already a permanent board member
  select exists (
    select 1 from public.board_members bm
    where bm.board_id = session_row.board_id
      and bm.user_id = caller_id
  ) into membership_exists;

  -- Add as session participant
  insert into public.session_participants (session_id, user_id, display_name, role, is_anonymous)
  values (
    session_row.id,
    caller_id,
    coalesce(nullif(trim(guest_display_name), ''), 'Guest'),
    session_row.default_role,
    caller_is_anonymous
  )
  on conflict on constraint session_participants_unique do nothing;

  -- Add as board member if not already one
  if not membership_exists then
    insert into public.board_members (board_id, user_id, role)
    values (session_row.board_id, caller_id, session_row.default_role)
    on conflict on constraint board_members_pkey do nothing;
  end if;

  return query
  select session_row.board_id, session_row.id, 'joined'::text;
end;
$$;

revoke all on function public.join_board_session(text, text) from public;
grant execute on function public.join_board_session(text, text) to authenticated;
grant execute on function public.join_board_session(text, text) to anon;

-- ============================================================
-- Correct the "guest" tag on people who already joined
-- ============================================================
update public.session_participants sp
set is_anonymous = true
from auth.users u
where u.id = sp.user_id
  and coalesce(u.is_anonymous, false)
  and sp.is_anonymous = false;

-- ============================================================
-- Check (optional): how many of your users are anonymous guests.
-- Before this script, none of them were being recognised as guests.
-- ============================================================
-- select coalesce(is_anonymous, false) as is_guest, count(*)
-- from auth.users
-- group by 1;
