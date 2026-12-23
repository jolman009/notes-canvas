# Roomful

Roomful (formerly Canvas Notes) is a shared sticky-note board for classrooms and workshops. A host opens a board, starts a live session, and puts a six-letter code on the projector. Everyone else types the code on their own device and starts adding notes. Guests do not need an account.

Live app: https://notes-canvas-beta.vercel.app

## What it does

**Boards and notes**

- Create as many boards as you like. Each board is a canvas you can zoom and pan.
- Notes have a title, text, a tag, a color, a link, an optional image and a reaction (👍 ❤️ 👏).
- Drag notes to move them and pull the corner grip to resize them.
- Search notes, or filter them by color or tag.
- Keyboard support: arrow keys move the selected note, Tab steps through notes, Delete removes one, Escape deselects.

**Live sessions (the classroom flow)**

- The board owner starts a session that lasts 30 minutes, 1 hour, 2 hours or 4 hours. The app makes a six-character join code.
- The presenter view fills the screen with the join address, the code in large type and a QR code.
- Guests go to `/join`, enter the code and a display name, and land on the board. The host chooses whether guests without an account are allowed.
- Guests join as viewers. The host can promote anyone to editor from the participant list.
- The host can show a prompt (a question for the room, up to 280 characters) and start a countdown timer of 1, 2, 5 or 10 minutes. Everyone sees both.
- When the session ends or runs out of time, guests lose access to the board.

**Working together**

- Changes show up for everyone within a moment, and you can see who else is on the board.
- If two people edit the same note at the same time, the app offers "Keep mine" or "Keep latest" instead of silently overwriting.
- Three roles: owner, editor and viewer.
- Invite links can be one-time or reusable, and can be revoked. Owners can change roles, remove members and transfer ownership.

**Tidy and export**

- Tidy arranges notes into a grid, or groups them by color or by tag. It can be undone.
- Export downloads the notes as a CSV file that opens in Excel or Google Sheets, one row per note.

**Accounts**

- Sign up with email and password, or use "Continue with Google". The Google button only appears once Google is switched on in Supabase.

## Built with

| Part | Tool |
| --- | --- |
| Framework | [TanStack Start](https://tanstack.com/start) (React 19, file-based routes, server functions) |
| Database, sign-in and live updates | [Supabase](https://supabase.com) (Postgres with row level security, Auth, Realtime) |
| Styling | [Tailwind CSS 4](https://tailwindcss.com) |
| Build | [Vite 7](https://vite.dev) |
| Tests | [Vitest](https://vitest.dev) |
| Lint and format | [Biome](https://biomejs.dev) |
| Hosting | [Vercel](https://vercel.com) |
| Error tracking (optional) | [Sentry](https://sentry.io) |

## Run it on your computer

You need [Node.js](https://nodejs.org) 22.12 or newer and a free [Supabase](https://supabase.com) project.

### 1. Install

```bash
git clone https://github.com/jolman009/notes-canvas.git
cd notes-canvas
npm install
```

### 2. Add your Supabase keys

```bash
cp .env.example .env
```

Open `.env` and fill it in. You will find the values in the Supabase dashboard under **Project Settings**, then **API**.

| Variable | Needed? | What it is |
| --- | --- | --- |
| `SUPABASE_URL` | Yes | Your project address, like `https://abc123.supabase.co` |
| `SUPABASE_ANON_KEY` | Yes | The public "anon" key. It is safe in the browser because the database rules decide what each person can see. |
| `VITE_SENTRY_DSN` | No | Turns on Sentry error tracking. Leave it empty to keep Sentry off. |

`.env.example` also lists Supabase's admin key (the "service role" key). The app code does not read it today, so you can leave it empty. If you ever do fill it in, treat it like a password: it skips every database rule. Never use it in anything under `src/components`, `src/routes` or `src/lib`. The `npm run check:service-role` script fails the build if its name shows up there, or in this README.

`.env` is ignored by git. Keep it that way.

### 3. Set up the database

The database is built by running SQL scripts from the `supabase/` folder. For each one, open the Supabase dashboard, go to **SQL Editor**, press **New query**, paste the whole file and press **Run**.

Run these in this order:

| # | File | What it adds |
| --- | --- | --- |
| 1 | `phase1_collaboration_schema.sql` | Boards, members, board contents and the access rules |
| 2 | `phase2_invites.sql` | Invite links |
| 3 | `phase3_accept_invite_rpc.sql` | Accepting an invite |
| 4 | `phase4_invite_lifecycle.sql` | Reusable and revocable invites |
| 5 | `phase4_governance_policies.sql` | Protection for the owner role |
| 6 | `phase4_ownership_transfer.sql` | Transferring a board to a new owner |
| 7 | `phase5_user_profiles.sql` | Display names |
| 8 | `phase8_live_sessions.sql` | Live sessions and join codes |
| 9 | `phase9_session_expiry.sql` | Guests lose access when a session expires |
| 10 | `phase10_session_prompt_timer.sql` | Session prompt and countdown timer |
| 11 | `phase11_guest_detection.sql` | "Allow anonymous guests" switch blocks guests when off |
| 12 | `phase12_realtime_board_state.sql` | Live updates for notes, prompt and timer |
| 13 | `phase13_promote_participant.sql` | Promoting a guest updates the participant list, and works for hosts who are editors |

Then, in **Authentication**, then **Sign In / Providers**, turn on **Allow anonymous sign-ins**. Guests who join with a code depend on it.

The other files in `supabase/` are not part of setup:

- `*_policy_tests.sql`, `phase4_monitoring_queries.sql` and `phase4_backup_restore_checks.sql` are checks you can run by hand.
- `app_state.sql` and `phase2_backfill_from_app_state.sql` belong to the old single-user version and are only needed to move old data across.

Optional extras:

- **Google sign-in.** Follow [docs/phase-10-setup.md](docs/phase-10-setup.md).
- **Automatic session cleanup.** Turn on the `pg_cron` extension in Supabase before running script 9 and it schedules a cleanup every minute. Without it the app still cleans up expired sessions whenever someone opens a board or starts a session.

### 4. Start the app

```bash
npm run dev
```

Open http://localhost:3000, sign up, and create your first board.

To try the classroom flow by yourself, start a live session from the board's settings drawer (the gear icon), then open http://localhost:3000/join in a private window and enter the code.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Starts the app at http://localhost:3000 and reloads as you edit |
| `npm run build` | Builds the production version |
| `npm run preview` | Serves the production build locally |
| `npm run test` | Runs all tests once |
| `npm run test:release-gates` | Runs only the tests that must pass before a release |
| `npm run check` | Lint and format check with Biome |
| `npm run lint` | Lint only |
| `npm run format` | Format check only |
| `npm run check:service-role` | Makes sure the admin key is never named in browser code |

## Deploying

The app is hosted on Vercel, and `vercel.json` already holds the build settings.

1. Import the GitHub repository into Vercel.
2. In **Project Settings**, then **Environment Variables**, add the same variables you put in `.env`. `.env.production.example` lists them.
3. Every push to `main` deploys to production. Every pull request gets its own preview address.

In Supabase, under **Authentication**, then **URL Configuration**, set **Site URL** to your Vercel address so sign-in emails and Google sign-in send people back to the right place.

GitHub Actions (`.github/workflows/ci.yml`) runs the admin key check, the tests and a build on every pull request. After a push to `main` it also calls `/api/health` on the live site, if you have set a `PRODUCTION_URL` repository variable.

When a change needs a new SQL script, run the script in Supabase first. The scripts only add things, so the old code keeps working until the new code is live.

## Where things live

```
src/
  routes/        One file per page
    login.tsx, signup.tsx     Sign in and sign up
    auth.callback.tsx         Where Google sends people back to
    boards.tsx                Your list of boards
    board.$boardId.tsx        The board itself (the biggest file)
    join.tsx                  Join a live session with a code
    invite.$token.tsx         Accept an invite link
    api.health.ts             Health check used after deploys
  components/    The canvas, note cards, toolbar, inspector, settings drawer, presenter view
  lib/           Small helpers that run in the browser (tidy layout, CSV export, timer, merging edits)
  server/        Code that only runs on the server and talks to Supabase
supabase/        SQL scripts that build the database
docs/            Checklists, runbooks and setup guides from each phase
scripts/         The admin key check
```

## Good to know

- A board's notes are saved together as one JSON value, with images stored inside it. Very large images make a board slower to save and load.
- Limits on creating sessions, joining sessions and invites are counted in the server's memory, so they reset when the server restarts.
- There is no migration tool. The numbered scripts above are the source of truth for the database, and most say at the top which script they follow.

## More docs

- [docs/phase-10-setup.md](docs/phase-10-setup.md): prompt, timer and Google sign-in setup
- [docs/phase-6-deploy-runbook.md](docs/phase-6-deploy-runbook.md): deploy steps and rollback
- [docs/phase-6-production-readiness.md](docs/phase-6-production-readiness.md): production checklist
- [docs/Project_Assessment_v1.md](docs/Project_Assessment_v1.md): an earlier review of the whole project
