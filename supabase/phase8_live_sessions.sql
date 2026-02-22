-- Phase 8: Live Session Codes
-- Run in Supabase SQL Editor after all previous phase scripts.
-- IMPORTANT: Enable "Allow anonymous sign-ins" in Supabase Auth dashboard settings.

-- ============================================================
-- Table: board_sessions
-- ============================================================
create table if not exists public.board_sessions (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references public.boards(id) on delete cascade,
  host_user_id uuid not null references auth.users(id) on delete cascade,
  code text not null,
  allow_anonymous boolean not null default false,
  default_role text not null default 'viewer' check (default_role in ('viewer', 'editor')),
  expires_at timestamptz not null,
  ended_at timestamptz,
  created_at timestamptz not null default now()
);

-- Only one active session per board
create unique index if not exists idx_board_sessions_active_board
  on public.board_sessions (board_id) where ended_at is null;

-- Codes must be unique among active sessions
create unique index if not exists idx_board_sessions_active_code
  on public.board_sessions (code) where ended_at is null;

-- ============================================================
-- Table: session_participants
-- ============================================================
create table if not exists public.session_participants (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.board_sessions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  display_name text not null default '',
  role text not null default 'viewer' check (role in ('viewer', 'editor')),
  is_anonymous boolean not null default false,
  joined_at timestamptz not null default now(),
  constraint session_participants_unique unique (session_id, user_id)
);

-- ============================================================
-- RLS: board_sessions
-- ============================================================
alter table public.board_sessions enable row level security;

-- Board members can read sessions for their boards
create policy "board_members_can_read_sessions"
  on public.board_sessions for select
  using (
    exists (
      select 1 from public.board_members bm
      where bm.board_id = board_sessions.board_id
        and bm.user_id = auth.uid()
    )
  );

-- Editors/owners can create sessions
create policy "editors_can_create_sessions"
  on public.board_sessions for insert
  with check (
    host_user_id = auth.uid()
    and exists (
      select 1 from public.board_members bm
      where bm.board_id = board_sessions.board_id
        and bm.user_id = auth.uid()
        and bm.role in ('owner', 'editor')
    )
  );

-- Host can update (end) their sessions
create policy "host_can_update_sessions"
  on public.board_sessions for update
  using (host_user_id = auth.uid());

-- ============================================================
-- RLS: session_participants
-- ============================================================
alter table public.session_participants enable row level security;

-- Board members can read participants for sessions on their boards
create policy "board_members_can_read_participants"
  on public.session_participants for select
  using (
    exists (
      select 1 from public.board_sessions bs
      join public.board_members bm on bm.board_id = bs.board_id
      where bs.id = session_participants.session_id
        and bm.user_id = auth.uid()
    )
  );

-- ============================================================
-- RPC: join_board_session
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

  -- Check if user is anonymous
  select coalesce(raw_app_meta_data->>'provider', '') = 'anonymous'
  into caller_is_anonymous
  from auth.users
  where id = caller_id;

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
-- RPC: end_board_session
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

  -- Mark session as ended
  update public.board_sessions
  set ended_at = now()
  where id = target_session_id;

  -- Remove board_members that were added by this session
  -- (participants who are not the host and whose board membership was created
  -- at or after the session started)
  delete from public.board_members bm
  where bm.board_id = session_row.board_id
    and bm.user_id in (
      select sp.user_id
      from public.session_participants sp
      where sp.session_id = target_session_id
    )
    and bm.user_id <> session_row.host_user_id
    and bm.created_at >= session_row.created_at;
end;
$$;

revoke all on function public.end_board_session(uuid) from public;
grant execute on function public.end_board_session(uuid) to authenticated;

-- ============================================================
-- Enable realtime for new tables
-- ============================================================
alter publication supabase_realtime add table public.board_sessions;
alter publication supabase_realtime add table public.session_participants;
