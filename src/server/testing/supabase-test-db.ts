import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";

/**
 * A throwaway Postgres that runs inside the test process (PGlite), loaded with
 * the real scripts from /supabase. Tests then call the same database functions
 * and hit the same row-level security rules that production does, without
 * needing a Supabase project.
 *
 * Supabase provides a few things the scripts rely on. They are stubbed here:
 *   - auth.users, with the is_anonymous column Supabase uses to mark guests
 *   - auth.uid(), which reads the "signed-in user" set by `as()`
 *   - the `authenticated` and `anon` roles, with Supabase's default table access
 *   - the `supabase_realtime` publication (the list of tables with live updates)
 */

const SUPABASE_STUBS = `
create schema auth;

create table auth.users (
  id uuid primary key default gen_random_uuid(),
  email text,
  is_anonymous boolean not null default false,
  raw_app_meta_data jsonb not null default '{}'::jsonb
);

create function auth.uid() returns uuid
language sql stable
as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;

create role anon nologin;
create role authenticated nologin;
grant usage on schema public, auth to anon, authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated;

create publication supabase_realtime;
`;

/** Everything a fresh project needs for live sessions, in the order Joel ran them. */
export const LIVE_SESSION_SCRIPTS = [
	"phase1_collaboration_schema",
	"phase4_governance_policies",
	"phase8_live_sessions",
	"phase9_session_expiry",
	"phase10_session_prompt_timer",
	"phase11_guest_detection",
	"phase12_realtime_board_state",
	"phase13_promote_participant",
] as const;

export type SqlScript = (typeof LIVE_SESSION_SCRIPTS)[number];

function readScript(name: SqlScript) {
	const path = fileURLToPath(
		new URL(`../../../supabase/${name}.sql`, import.meta.url),
	);
	return readFileSync(path, "utf8");
}

type Row = Record<string, unknown>;

export type TestDb = Awaited<ReturnType<typeof createTestDb>>;

export async function createTestDb(
	scripts: readonly SqlScript[] = LIVE_SESSION_SCRIPTS,
) {
	const db = new PGlite({ extensions: { pgcrypto } });
	await db.exec(SUPABASE_STUBS);
	for (const script of scripts) {
		await db.exec(readScript(script));
	}

	/** Runs a query with no row-level security, like the Supabase SQL Editor. */
	async function admin<T extends Row = Row>(
		sql: string,
		params: unknown[] = [],
	) {
		const result = await db.query<T>(sql, params);
		return result.rows;
	}

	/**
	 * Runs a query the way the app does for a signed-in user: as the
	 * `authenticated` role, with auth.uid() returning that user's id, so
	 * row-level security applies.
	 */
	async function as<T extends Row = Row>(
		userId: string,
		sql: string,
		params: unknown[] = [],
	) {
		await db.query("select set_config('request.jwt.claim.sub', $1, false)", [
			userId,
		]);
		await db.exec("set role authenticated");
		try {
			const result = await db.query<T>(sql, params);
			return result.rows;
		} finally {
			await db.exec("reset role");
			await db.query("select set_config('request.jwt.claim.sub', '', false)");
		}
	}

	/** Adds a person with an account. */
	async function addUser(email: string) {
		const rows = await admin<{ id: string }>(
			"insert into auth.users (email) values ($1) returning id",
			[email],
		);
		return rows[0].id;
	}

	/**
	 * Adds a guest the way Supabase anonymous sign-in does: no email, and
	 * is_anonymous = true. Supabase does NOT put provider = 'anonymous' in the
	 * app metadata, which is what phase 8 wrongly looked for.
	 */
	async function addAnonymousGuest() {
		const rows = await admin<{ id: string }>(
			"insert into auth.users (email, is_anonymous) values (null, true) returning id",
		);
		return rows[0].id;
	}

	/** Creates a board as its owner. The database adds the owner as a member. */
	async function addBoard(ownerId: string) {
		const rows = await as<{ id: string }>(
			ownerId,
			"insert into public.boards (owner_user_id) values ($1) returning id",
			[ownerId],
		);
		return rows[0].id;
	}

	return {
		admin,
		as,
		addUser,
		addAnonymousGuest,
		addBoard,
		close: () => db.close(),
	};
}
