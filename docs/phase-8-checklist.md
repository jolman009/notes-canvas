# Phase 8 Checklist: Live Session Codes

## Scope
Phase 8 covers:
- Kahoot/Mentimeter-style live sessions: a host starts a session on a board and shares a 6-digit code
- Guest join flow at `/join`, including anonymous (no-account) guests
- Session lifecycle: start, join, end, and expiry
- Realtime participant list for the host, with promote-to-editor and remove-guest actions
- Automatic access revocation when a session ends or expires
- Production database setup and live-site validation

## TODO
- [x] Database schema (`supabase/phase8_live_sessions.sql`):
  - [x] `board_sessions` table with one active session per board and unique active codes
  - [x] `session_participants` table (display name, role, anonymous flag)
  - [x] RLS policies for both tables (board members read, editors/owners create, host updates)
  - [x] `join_board_session(code, display_name)` RPC (checks code, expiry, anonymous permission; adds guest to `board_members`)
  - [x] `end_board_session(session_id)` RPC (host only; removes guests the session added)
  - [x] Add both tables to the `supabase_realtime` publication
- [x] Server and auth:
  - [x] `createBoardSession`, `joinBoardSession`, `endBoardSession`, `getActiveSession`, `listSessionParticipants`, `promoteSessionParticipant` in `src/server/board-store.ts`
  - [x] `signInAnonymouslyServer` in `src/server/auth-fns.ts`
  - [x] Rate limiting for creating and joining sessions (`src/server/invite-rate-limit.ts`)
- [x] UI:
  - [x] `/join` route for entering a code and display name (`src/routes/join.tsx`)
  - [x] Start/end session controls and participant list in `BoardSettingsDrawer`
  - [x] Live session indicator in `BoardHeaderActions` and `BoardCanvas`
  - [x] Session countdown and promote guest to editor
- [x] Session expiry (Phase 9 follow-up, PR #1):
  - [x] `supabase/phase9_session_expiry.sql`: `remove_session_guests`, updated `end_board_session`, new `expire_board_sessions()`
  - [x] App runs the cleanup on board load, before starting a session, and when the countdown reaches zero
  - [x] Expired sessions no longer block the host from starting a new one
  - [ ] Optional: turn on `pg_cron` in Supabase and re-run the phase 9 script so cleanup also runs every minute when nobody has the board open
- [x] Production setup:
  - [x] Run `phase8_live_sessions.sql` in production Supabase (verified: tables, RPCs and realtime publication all present)
  - [x] Turn on "Allow anonymous sign-ins" in Supabase Auth
  - [x] Run `phase9_session_expiry.sql` in production Supabase
  - [x] Fix deploy blockers: TanStack Start 1.168.61 and Linux-safe lock file (PR #2)
- [x] Live-site validation:
  - [x] Host starts a session and gets a 6-digit code
  - [x] Guest joins at `/join` from a private window using the code
  - [x] Guest sees the board and appears in the host's participant list
  - [x] Host ends the session and the guest loses access
  - [x] Host removes a guest during a session
  - [ ] Let a session expire on its own and confirm the guest loses access
- [x] Automated tests (`npm run test`):
  - [x] Create session (code format, one active session per board)
  - [x] Join session (valid code, wrong code, expired code, anonymous blocked when not allowed, already joined)
  - [x] End session (host only, guests removed, permanent members kept)
  - [x] Expire sessions (guests removed, host can start a new session)
  - [x] Promote participant (viewer to editor)
  - [x] Regressions from the first class session: guests with no email, the "Allow anonymous guests" switch, guests reading the live prompt and timer, "Guests can add and edit notes" ticked by default
  - [x] Promote fixes (`supabase/phase13_promote_participant.sql`): the participant list shows a promoted guest's new role, and a host who is an editor (not the owner) can promote
- [ ] Add implementation notes after Phase 8 validation.

## Exit Criteria
- [x] A host can start a session and share a 6-digit code.
- [x] Guests, including anonymous guests, can join with the code.
- [x] Ending a session removes guest access.
- [x] Expired sessions remove guest access without the host doing anything.
- [x] Phase 8 and Phase 9 SQL are applied in production, with anonymous sign-ins on.
- [x] The live-session flow works on the production site.
- [x] Automated tests cover create, join, end, expire and promote.

## Phase 8 Artifacts
- `docs/phase-8-checklist.md`
- `supabase/phase8_live_sessions.sql`
- `supabase/phase9_session_expiry.sql`
- `supabase/phase13_promote_participant.sql`
- `src/routes/join.tsx`
- `src/routes/board.$boardId.tsx` (session state, countdown, expiry cleanup)
- `src/components/BoardSettingsDrawer.tsx` (session controls, participant list)
- `src/components/BoardHeaderActions.tsx`
- `src/components/BoardCanvas.tsx`
- `src/server/board-store.ts` (session functions)
- `src/server/auth-fns.ts` (anonymous sign-in)
- `src/server/invite-rate-limit.ts`
- `src/server/live-sessions.sql.test.ts` (runs the real SQL scripts in an in-memory Postgres)
- `src/server/testing/supabase-test-db.ts` (test database helper)
- `src/server/board-store.live-sessions.test.ts`
- `src/components/BoardSettingsDrawer.session.test.tsx`
