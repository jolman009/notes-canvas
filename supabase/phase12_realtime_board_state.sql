-- Phase 12: Turn on live updates for notes (board_state)
-- Run in Supabase SQL Editor after phase11_guest_detection.sql.
-- Safe to run more than once. It changes no data.
--
-- Problem this fixes:
--   The app listens for live changes on three tables: board_state (the notes),
--   board_sessions and session_participants. Phase 8 turned on live updates for
--   the two session tables, but no script ever did it for board_state. Supabase
--   rejects a group of listeners if any one table is not turned on, so nothing
--   arrived live: a guest already on the board did not see a new prompt or
--   timer, and nobody saw other people's notes until they reloaded.
--
-- What this script does:
--   Adds each of the three tables to the supabase_realtime publication, unless
--   it is already there.

do $$
declare
  table_name text;
begin
  foreach table_name in array array['board_state', 'board_sessions', 'session_participants']
  loop
    if exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = table_name
    ) then
      raise notice 'Live updates already on for %', table_name;
    else
      execute format('alter publication supabase_realtime add table public.%I', table_name);
      raise notice 'Live updates turned on for %', table_name;
    end if;
  end loop;
end;
$$;

-- ============================================================
-- Check: this should list all three tables.
-- ============================================================
select tablename
from pg_publication_tables
where pubname = 'supabase_realtime'
  and schemaname = 'public'
  and tablename in ('board_state', 'board_sessions', 'session_participants')
order by tablename;
