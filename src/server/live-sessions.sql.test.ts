import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "./testing/supabase-test-db";

/**
 * Live sessions, tested against the real SQL in /supabase.
 *
 * Most of the live-session rules live in the database (who may join, who gets
 * removed when a session ends, what a guest may read). These tests load the
 * actual phase scripts into a throwaway Postgres and call them the way the app
 * does, as a signed-in host or guest. See testing/supabase-test-db.ts.
 */

let db: TestDb;
let nextCode = 0;

beforeAll(async () => {
	db = await createTestDb();
});

afterAll(async () => {
	await db.close();
});

type SessionRow = {
	id: string;
	board_id: string;
	host_user_id: string;
	code: string;
	allow_anonymous: boolean;
	default_role: string;
	expires_at: string;
	ended_at: string | null;
	prompt: string;
	timer_ends_at: string | null;
};

/** A code nobody else in this file is using, in the app's 6-character shape. */
function freshCode() {
	nextCode += 1;
	// Letters only, so codes from different tests can never collide.
	const letters = "ABCDEFGHJKMNPQRSTUVWXYZ";
	let n = nextCode;
	let code = "";
	for (let i = 0; i < 6; i++) {
		code = letters[n % letters.length] + code;
		n = Math.floor(n / letters.length);
	}
	return code;
}

/** Inserts the same row createBoardSession sends, as the host. */
async function startSession(
	hostId: string,
	boardId: string,
	options: {
		code?: string;
		allowAnonymous?: boolean;
		guestRole?: "viewer" | "editor";
	} = {},
) {
	const rows = await db.as<SessionRow>(
		hostId,
		`insert into public.board_sessions
		   (board_id, host_user_id, code, allow_anonymous, default_role, expires_at)
		 values ($1, $2, $3, $4, $5, now() + interval '1 hour')
		 returning *`,
		[
			boardId,
			hostId,
			options.code ?? freshCode(),
			options.allowAnonymous ?? true,
			options.guestRole ?? "viewer",
		],
	);
	return rows[0];
}

async function join(userId: string, code: string, name = "Sam") {
	const rows = await db.as<{
		board_id: string;
		session_id: string;
		status: string;
	}>(userId, "select * from public.join_board_session($1, $2)", [code, name]);
	return rows[0];
}

async function memberRole(boardId: string, userId: string) {
	const rows = await db.admin<{ role: string }>(
		"select role from public.board_members where board_id = $1 and user_id = $2",
		[boardId, userId],
	);
	return rows[0]?.role ?? null;
}

/** Tries to save notes as this user. True if the database accepted the write. */
async function canSaveNotes(userId: string, boardId: string) {
	const rows = await db.as(
		userId,
		`update public.board_state
		 set notes = '[{"id":"n1"}]'::jsonb, revision = revision + 1
		 where board_id = $1
		 returning board_id`,
		[boardId],
	);
	return rows.length === 1;
}

async function canSeeBoard(userId: string, boardId: string) {
	const rows = await db.as(
		userId,
		"select id from public.boards where id = $1",
		[boardId],
	);
	return rows.length === 1;
}

/** Moves a session's end time into the past, as if the clock had run out. */
async function letSessionRunOut(sessionId: string) {
	await db.admin(
		"update public.board_sessions set expires_at = now() - interval '1 minute' where id = $1",
		[sessionId],
	);
}

/** A host with a board, ready to start a session. */
async function hostWithBoard() {
	const hostId = await db.addUser("host@example.com");
	const boardId = await db.addBoard(hostId);
	return { hostId, boardId };
}

describe("starting a live session", () => {
	it("lets the board owner start one", async () => {
		const { hostId, boardId } = await hostWithBoard();
		const session = await startSession(hostId, boardId);
		expect(session.board_id).toBe(boardId);
		expect(session.ended_at).toBeNull();
	});

	it("lets a board editor start one", async () => {
		const { hostId: ownerId, boardId } = await hostWithBoard();
		const editorId = await db.addUser("editor@example.com");
		await db.admin(
			"insert into public.board_members (board_id, user_id, role) values ($1, $2, 'editor')",
			[boardId, editorId],
		);
		const session = await startSession(editorId, boardId);
		expect(session.host_user_id).toBe(editorId);
		expect(session.host_user_id).not.toBe(ownerId);
	});

	it("stops a read-only member from starting one", async () => {
		const { boardId } = await hostWithBoard();
		const viewerId = await db.addUser("viewer@example.com");
		await db.admin(
			"insert into public.board_members (board_id, user_id, role) values ($1, $2, 'viewer')",
			[boardId, viewerId],
		);
		await expect(startSession(viewerId, boardId)).rejects.toThrow(
			/row-level security/,
		);
	});

	it("stops someone who is not on the board from starting one", async () => {
		const { boardId } = await hostWithBoard();
		const strangerId = await db.addUser("stranger@example.com");
		await expect(startSession(strangerId, boardId)).rejects.toThrow(
			/row-level security/,
		);
	});

	it("allows only one running session per board", async () => {
		const { hostId, boardId } = await hostWithBoard();
		await startSession(hostId, boardId);
		// The app looks for this index name to show "already has an active session".
		await expect(startSession(hostId, boardId)).rejects.toThrow(
			/idx_board_sessions_active_board/,
		);
	});

	it("does not let two running sessions share a code", async () => {
		const first = await hostWithBoard();
		const second = await hostWithBoard();
		const code = freshCode();
		await startSession(first.hostId, first.boardId, { code });
		await expect(
			startSession(second.hostId, second.boardId, { code }),
		).rejects.toThrow(/idx_board_sessions_active_code/);
	});

	it("lets the host start again once the last session has ended", async () => {
		const { hostId, boardId } = await hostWithBoard();
		const code = freshCode();
		const first = await startSession(hostId, boardId, { code });
		await db.as(hostId, "select public.end_board_session($1)", [first.id]);
		// Even the same code is free again.
		const second = await startSession(hostId, boardId, { code });
		expect(second.id).not.toBe(first.id);
	});
});

describe("joining with a code", () => {
	it("adds a signed-in person to the session and the board", async () => {
		const { hostId, boardId } = await hostWithBoard();
		const session = await startSession(hostId, boardId);
		const studentId = await db.addUser("student@example.com");

		const result = await join(studentId, session.code, "Maria");

		expect(result).toEqual({
			board_id: boardId,
			session_id: session.id,
			status: "joined",
		});
		expect(await memberRole(boardId, studentId)).toBe("viewer");
		expect(await canSeeBoard(studentId, boardId)).toBe(true);
		const participants = await db.as(
			hostId,
			"select user_id, display_name, role, is_anonymous from public.session_participants where session_id = $1",
			[session.id],
		);
		expect(participants).toEqual([
			{
				user_id: studentId,
				display_name: "Maria",
				role: "viewer",
				is_anonymous: false,
			},
		]);
	});

	it("accepts the code in lower case with spaces around it", async () => {
		const { hostId, boardId } = await hostWithBoard();
		const session = await startSession(hostId, boardId);
		const studentId = await db.addUser("student@example.com");
		const result = await join(studentId, `  ${session.code.toLowerCase()} `);
		expect(result.status).toBe("joined");
	});

	it('calls someone "Guest" when they leave the name empty', async () => {
		const { hostId, boardId } = await hostWithBoard();
		const session = await startSession(hostId, boardId);
		const studentId = await db.addUser("student@example.com");
		await join(studentId, session.code, "   ");
		const rows = await db.admin(
			"select display_name from public.session_participants where user_id = $1",
			[studentId],
		);
		expect(rows).toEqual([{ display_name: "Guest" }]);
	});

	it("rejects a code that does not exist", async () => {
		const studentId = await db.addUser("student@example.com");
		await expect(join(studentId, "ZZZZZ9")).rejects.toThrow(
			"SESSION_NOT_FOUND",
		);
	});

	it("rejects the code of a session that has run out of time", async () => {
		const { hostId, boardId } = await hostWithBoard();
		const session = await startSession(hostId, boardId);
		await letSessionRunOut(session.id);
		const studentId = await db.addUser("student@example.com");
		await expect(join(studentId, session.code)).rejects.toThrow(
			"SESSION_NOT_FOUND",
		);
		expect(await memberRole(boardId, studentId)).toBeNull();
	});

	it("rejects the code of a session the host has ended", async () => {
		const { hostId, boardId } = await hostWithBoard();
		const session = await startSession(hostId, boardId);
		await db.as(hostId, "select public.end_board_session($1)", [session.id]);
		const studentId = await db.addUser("student@example.com");
		await expect(join(studentId, session.code)).rejects.toThrow(
			"SESSION_NOT_FOUND",
		);
	});

	it("rejects a caller who is not signed in at all", async () => {
		const { hostId, boardId } = await hostWithBoard();
		const session = await startSession(hostId, boardId);
		await expect(
			db.admin("select * from public.join_board_session($1, 'x')", [
				session.code,
			]),
		).rejects.toThrow("AUTH_REQUIRED");
	});

	it("says already_joined the second time and does not add them twice", async () => {
		const { hostId, boardId } = await hostWithBoard();
		const session = await startSession(hostId, boardId);
		const studentId = await db.addUser("student@example.com");
		await join(studentId, session.code);

		const again = await join(studentId, session.code);

		expect(again.status).toBe("already_joined");
		const rows = await db.admin(
			"select id from public.session_participants where session_id = $1",
			[session.id],
		);
		expect(rows).toHaveLength(1);
	});

	it("does not lower the access of someone who was already on the board", async () => {
		const { hostId, boardId } = await hostWithBoard();
		const colleagueId = await db.addUser("colleague@example.com");
		await db.admin(
			"insert into public.board_members (board_id, user_id, role) values ($1, $2, 'editor')",
			[boardId, colleagueId],
		);
		// Guests are read-only in this session, but the colleague is an editor.
		const session = await startSession(hostId, boardId, {
			guestRole: "viewer",
		});
		await join(colleagueId, session.code);
		expect(await memberRole(boardId, colleagueId)).toBe("editor");
	});
});

describe("anonymous guests (no account, no email)", () => {
	it("lets a guest in when the host allowed anonymous guests", async () => {
		const { hostId, boardId } = await hostWithBoard();
		const session = await startSession(hostId, boardId, {
			allowAnonymous: true,
		});
		const guestId = await db.addAnonymousGuest();

		const result = await join(guestId, session.code, "Table 4");

		expect(result.status).toBe("joined");
		expect(await canSeeBoard(guestId, boardId)).toBe(true);
	});

	it('tags them as "guest" in the participant list', async () => {
		const { hostId, boardId } = await hostWithBoard();
		const session = await startSession(hostId, boardId, {
			allowAnonymous: true,
		});
		const guestId = await db.addAnonymousGuest();
		await join(guestId, session.code);
		const rows = await db.as(
			hostId,
			"select is_anonymous from public.session_participants where user_id = $1",
			[guestId],
		);
		expect(rows).toEqual([{ is_anonymous: true }]);
	});

	it('blocks a guest when "Allow anonymous guests" is off', async () => {
		const { hostId, boardId } = await hostWithBoard();
		const session = await startSession(hostId, boardId, {
			allowAnonymous: false,
		});
		const guestId = await db.addAnonymousGuest();

		await expect(join(guestId, session.code)).rejects.toThrow(
			"SESSION_NO_ANONYMOUS",
		);
		expect(await memberRole(boardId, guestId)).toBeNull();
		expect(await canSeeBoard(guestId, boardId)).toBe(false);
	});

	it('still lets people with an account in when "Allow anonymous guests" is off', async () => {
		const { hostId, boardId } = await hostWithBoard();
		const session = await startSession(hostId, boardId, {
			allowAnonymous: false,
		});
		const studentId = await db.addUser("student@example.com");
		const result = await join(studentId, session.code);
		expect(result.status).toBe("joined");
	});

	it("needs the phase 11 script: before it, the switch did not block guests", async () => {
		// This is the bug from the day of the class. Phase 8 on its own looks for
		// a marker Supabase never sets, so every guest looked like an account.
		const before = await createTestDb([
			"phase1_collaboration_schema",
			"phase4_governance_policies",
			"phase8_live_sessions",
		]);
		try {
			const hostId = await before.addUser("host@example.com");
			const boardId = await before.addBoard(hostId);
			await before.as(
				hostId,
				`insert into public.board_sessions
				   (board_id, host_user_id, code, allow_anonymous, expires_at)
				 values ($1, $2, 'ABC234', false, now() + interval '1 hour')`,
				[boardId, hostId],
			);
			const guestId = await before.addAnonymousGuest();
			const rows = await before.as(
				guestId,
				"select status from public.join_board_session('ABC234', 'x')",
			);
			expect(rows).toEqual([{ status: "joined" }]);
		} finally {
			await before.close();
		}
	});
});

describe("what guests can do on the board", () => {
	it("lets guests add and edit notes when the session was started that way", async () => {
		const { hostId, boardId } = await hostWithBoard();
		const session = await startSession(hostId, boardId, {
			guestRole: "editor",
		});
		const guestId = await db.addAnonymousGuest();
		await join(guestId, session.code);

		expect(await memberRole(boardId, guestId)).toBe("editor");
		expect(await canSaveNotes(guestId, boardId)).toBe(true);
	});

	it("keeps guests read-only when the session was started that way", async () => {
		const { hostId, boardId } = await hostWithBoard();
		const session = await startSession(hostId, boardId, {
			guestRole: "viewer",
		});
		const guestId = await db.addAnonymousGuest();
		await join(guestId, session.code);

		expect(await memberRole(boardId, guestId)).toBe("viewer");
		expect(await canSaveNotes(guestId, boardId)).toBe(false);
	});

	it("lets a guest read the notes that are already there", async () => {
		const { hostId, boardId } = await hostWithBoard();
		await canSaveNotes(hostId, boardId);
		const session = await startSession(hostId, boardId);
		const guestId = await db.addAnonymousGuest();
		await join(guestId, session.code);
		const rows = await db.as(
			guestId,
			"select notes from public.board_state where board_id = $1",
			[boardId],
		);
		expect(rows).toEqual([{ notes: [{ id: "n1" }] }]);
	});
});

describe("prompt and timer reach guests live", () => {
	it("has live updates switched on for notes, sessions and participants", async () => {
		// Supabase drops every live listener on a channel if one of its tables is
		// missing here. board_state was missing until phase 12.
		const rows = await db.admin<{ tablename: string }>(
			`select tablename from pg_publication_tables
			 where pubname = 'supabase_realtime' and schemaname = 'public'
			 order by tablename`,
		);
		expect(rows.map((row) => row.tablename)).toEqual([
			"board_sessions",
			"board_state",
			"session_participants",
		]);
	});

	it("lets an anonymous guest read the prompt and timer the host sets", async () => {
		// Supabase only sends a live change to people who are allowed to read the
		// row, so this is what decides whether a guest sees the update.
		const { hostId, boardId } = await hostWithBoard();
		const session = await startSession(hostId, boardId);
		const guestId = await db.addAnonymousGuest();
		await join(guestId, session.code);

		await db.as(hostId, "select public.set_session_prompt($1, $2)", [
			session.id,
			"  What surprised you today?  ",
		]);
		await db.as(hostId, "select public.set_session_timer($1, 120)", [
			session.id,
		]);

		const rows = await db.as<{ prompt: string; seconds_left: number }>(
			guestId,
			`select prompt,
			        round(extract(epoch from (timer_ends_at - now())))::int as seconds_left
			 from public.board_sessions where id = $1`,
			[session.id],
		);
		expect(rows).toEqual([
			{ prompt: "What surprised you today?", seconds_left: 120 },
		]);
	});

	it("clears the prompt and stops the timer", async () => {
		const { hostId, boardId } = await hostWithBoard();
		const session = await startSession(hostId, boardId);
		await db.as(hostId, "select public.set_session_prompt($1, 'Q1')", [
			session.id,
		]);
		await db.as(hostId, "select public.set_session_timer($1, 60)", [
			session.id,
		]);

		await db.as(hostId, "select public.set_session_prompt($1, '')", [
			session.id,
		]);
		await db.as(hostId, "select public.set_session_timer($1, 0)", [session.id]);

		const rows = await db.as(
			hostId,
			"select prompt, timer_ends_at from public.board_sessions where id = $1",
			[session.id],
		);
		expect(rows).toEqual([{ prompt: "", timer_ends_at: null }]);
	});

	it("only lets the host change the prompt and timer", async () => {
		const { hostId, boardId } = await hostWithBoard();
		const session = await startSession(hostId, boardId, {
			guestRole: "editor",
		});
		const guestId = await db.addAnonymousGuest();
		await join(guestId, session.code);

		await expect(
			db.as(guestId, "select public.set_session_prompt($1, 'hi')", [
				session.id,
			]),
		).rejects.toThrow("NOT_SESSION_HOST");
		await expect(
			db.as(guestId, "select public.set_session_timer($1, 60)", [session.id]),
		).rejects.toThrow("NOT_SESSION_HOST");
	});

	it("does not show the session to people who are not on the board", async () => {
		const { hostId, boardId } = await hostWithBoard();
		const session = await startSession(hostId, boardId);
		const strangerId = await db.addUser("stranger@example.com");
		const rows = await db.as(
			strangerId,
			"select id from public.board_sessions where id = $1",
			[session.id],
		);
		expect(rows).toEqual([]);
	});
});

describe("ending a session", () => {
	it("removes guests and keeps the people who were already on the board", async () => {
		const { hostId, boardId } = await hostWithBoard();
		const colleagueId = await db.addUser("colleague@example.com");
		await db.admin(
			"insert into public.board_members (board_id, user_id, role, created_at) values ($1, $2, 'editor', now() - interval '1 day')",
			[boardId, colleagueId],
		);
		const session = await startSession(hostId, boardId);
		const guestId = await db.addAnonymousGuest();
		const studentId = await db.addUser("student@example.com");
		await join(guestId, session.code);
		await join(studentId, session.code);
		await join(colleagueId, session.code);

		await db.as(hostId, "select public.end_board_session($1)", [session.id]);

		expect(await memberRole(boardId, guestId)).toBeNull();
		expect(await memberRole(boardId, studentId)).toBeNull();
		expect(await canSeeBoard(guestId, boardId)).toBe(false);
		expect(await memberRole(boardId, colleagueId)).toBe("editor");
		expect(await memberRole(boardId, hostId)).toBe("owner");
		const rows = await db.admin<{ ended: boolean }>(
			"select ended_at is not null as ended from public.board_sessions where id = $1",
			[session.id],
		);
		expect(rows).toEqual([{ ended: true }]);
	});

	it("only lets the host end it", async () => {
		const { hostId, boardId } = await hostWithBoard();
		const session = await startSession(hostId, boardId, {
			guestRole: "editor",
		});
		const guestId = await db.addAnonymousGuest();
		await join(guestId, session.code);

		await expect(
			db.as(guestId, "select public.end_board_session($1)", [session.id]),
		).rejects.toThrow("NOT_SESSION_HOST");
		expect(await memberRole(boardId, guestId)).toBe("editor");
	});

	it("reports SESSION_NOT_FOUND when it has already ended", async () => {
		const { hostId, boardId } = await hostWithBoard();
		const session = await startSession(hostId, boardId);
		await db.as(hostId, "select public.end_board_session($1)", [session.id]);
		await expect(
			db.as(hostId, "select public.end_board_session($1)", [session.id]),
		).rejects.toThrow("SESSION_NOT_FOUND");
	});

	it("lets the owner remove one guest while the session keeps running", async () => {
		const { hostId, boardId } = await hostWithBoard();
		const session = await startSession(hostId, boardId);
		const guestId = await db.addAnonymousGuest();
		const otherGuestId = await db.addAnonymousGuest();
		await join(guestId, session.code);
		await join(otherGuestId, session.code);

		await db.as(
			hostId,
			"delete from public.board_members where board_id = $1 and user_id = $2",
			[boardId, guestId],
		);

		expect(await canSeeBoard(guestId, boardId)).toBe(false);
		expect(await canSeeBoard(otherGuestId, boardId)).toBe(true);
	});
});

describe("sessions that run out of time", () => {
	it("closes them, removes their guests, and frees the board for a new session", async () => {
		const { hostId, boardId } = await hostWithBoard();
		const session = await startSession(hostId, boardId);
		const guestId = await db.addAnonymousGuest();
		await join(guestId, session.code);
		await letSessionRunOut(session.id);

		// Any signed-in user can trigger the cleanup, guests included.
		const rows = await db.as<{ closed: number }>(
			guestId,
			"select public.expire_board_sessions() as closed",
		);

		expect(rows[0].closed).toBeGreaterThanOrEqual(1);
		expect(await memberRole(boardId, guestId)).toBeNull();
		expect(await canSeeBoard(guestId, boardId)).toBe(false);
		const next = await startSession(hostId, boardId);
		expect(next.id).not.toBe(session.id);
	});

	it("leaves running sessions and their guests alone", async () => {
		const { hostId, boardId } = await hostWithBoard();
		const session = await startSession(hostId, boardId);
		const guestId = await db.addAnonymousGuest();
		await join(guestId, session.code);

		await db.as(hostId, "select public.expire_board_sessions()");

		expect(await memberRole(boardId, guestId)).toBe("viewer");
		const rows = await db.admin(
			"select ended_at from public.board_sessions where id = $1",
			[session.id],
		);
		expect(rows).toEqual([{ ended_at: null }]);
	});

	it("stops the host changing the prompt once time is up", async () => {
		const { hostId, boardId } = await hostWithBoard();
		const session = await startSession(hostId, boardId);
		await letSessionRunOut(session.id);
		await expect(
			db.as(hostId, "select public.set_session_prompt($1, 'late')", [
				session.id,
			]),
		).rejects.toThrow("SESSION_NOT_FOUND");
	});
});

describe("promoting a guest", () => {
	// promoteSessionParticipant calls this database function, as the host.
	async function promote(
		callerId: string,
		sessionId: string,
		guestId: string,
		role: string,
	) {
		await db.as(
			callerId,
			"select public.set_session_participant_role($1, $2, $3)",
			[sessionId, guestId, role],
		);
	}

	async function listedRole(hostId: string, guestId: string) {
		const rows = await db.as<{ role: string }>(
			hostId,
			"select role from public.session_participants where user_id = $1",
			[guestId],
		);
		return rows[0]?.role;
	}

	/** A board with a second person on it as a permanent editor. */
	async function boardWithEditor() {
		const { hostId: ownerId, boardId } = await hostWithBoard();
		const editorId = await db.addUser("editor@example.com");
		await db.admin(
			"insert into public.board_members (board_id, user_id, role, created_at) values ($1, $2, 'editor', now() - interval '1 day')",
			[boardId, editorId],
		);
		return { ownerId, editorId, boardId };
	}

	it("lets a read-only guest edit notes after the host promotes them", async () => {
		const { hostId, boardId } = await hostWithBoard();
		const session = await startSession(hostId, boardId, {
			guestRole: "viewer",
		});
		const guestId = await db.addAnonymousGuest();
		await join(guestId, session.code);
		expect(await canSaveNotes(guestId, boardId)).toBe(false);

		await promote(hostId, session.id, guestId, "editor");

		expect(await canSaveNotes(guestId, boardId)).toBe(true);
	});

	it("shows the new role in the host's participant list", async () => {
		const { hostId, boardId } = await hostWithBoard();
		const session = await startSession(hostId, boardId, {
			guestRole: "viewer",
		});
		const guestId = await db.addAnonymousGuest();
		await join(guestId, session.code);

		await promote(hostId, session.id, guestId, "editor");

		expect(await listedRole(hostId, guestId)).toBe("editor");
	});

	it("makes a guest read-only again when the host demotes them", async () => {
		const { hostId, boardId } = await hostWithBoard();
		const session = await startSession(hostId, boardId, {
			guestRole: "editor",
		});
		const guestId = await db.addAnonymousGuest();
		await join(guestId, session.code);

		await promote(hostId, session.id, guestId, "viewer");

		expect(await canSaveNotes(guestId, boardId)).toBe(false);
		expect(await listedRole(hostId, guestId)).toBe("viewer");
	});

	it("lets a host who is an editor, not the owner, promote a guest", async () => {
		const { editorId, boardId } = await boardWithEditor();
		const session = await startSession(editorId, boardId, {
			guestRole: "viewer",
		});
		const guestId = await db.addAnonymousGuest();
		await join(guestId, session.code);

		await promote(editorId, session.id, guestId, "editor");

		expect(await canSaveNotes(guestId, boardId)).toBe(true);
		expect(await listedRole(editorId, guestId)).toBe("editor");
	});

	it("still removes a promoted guest when the session ends", async () => {
		const { hostId, boardId } = await hostWithBoard();
		const session = await startSession(hostId, boardId);
		const guestId = await db.addAnonymousGuest();
		await join(guestId, session.code);
		await promote(hostId, session.id, guestId, "editor");

		await db.as(hostId, "select public.end_board_session($1)", [session.id]);

		expect(await memberRole(boardId, guestId)).toBeNull();
	});

	it("does not let a guest promote themselves or anyone else", async () => {
		const { hostId, boardId } = await hostWithBoard();
		const session = await startSession(hostId, boardId, {
			guestRole: "viewer",
		});
		const guestId = await db.addAnonymousGuest();
		const otherGuestId = await db.addAnonymousGuest();
		await join(guestId, session.code);
		await join(otherGuestId, session.code);

		await expect(
			promote(guestId, session.id, guestId, "editor"),
		).rejects.toThrow("NOT_SESSION_HOST");
		await expect(
			promote(guestId, session.id, otherGuestId, "editor"),
		).rejects.toThrow("NOT_SESSION_HOST");
		expect(await canSaveNotes(guestId, boardId)).toBe(false);
	});

	it("does not let a guest change their role by updating the tables directly", async () => {
		const { hostId, boardId } = await hostWithBoard();
		const session = await startSession(hostId, boardId, {
			guestRole: "viewer",
		});
		const guestId = await db.addAnonymousGuest();
		await join(guestId, session.code);

		await db.as(
			guestId,
			"update public.session_participants set role = 'editor' where user_id = $1",
			[guestId],
		);
		await db.as(
			guestId,
			"update public.board_members set role = 'editor' where user_id = $1",
			[guestId],
		);

		expect(await memberRole(boardId, guestId)).toBe("viewer");
		expect(await listedRole(hostId, guestId)).toBe("viewer");
	});

	it("only accepts viewer or editor as the new role", async () => {
		const { hostId, boardId } = await hostWithBoard();
		const session = await startSession(hostId, boardId);
		const guestId = await db.addAnonymousGuest();
		await join(guestId, session.code);

		await expect(promote(hostId, session.id, guestId, "owner")).rejects.toThrow(
			"INVALID_ROLE",
		);
		expect(await memberRole(boardId, guestId)).toBe("viewer");
	});

	it("rejects someone who has not joined the session", async () => {
		const { hostId, boardId } = await hostWithBoard();
		const session = await startSession(hostId, boardId);
		const strangerId = await db.addUser("stranger@example.com");

		await expect(
			promote(hostId, session.id, strangerId, "editor"),
		).rejects.toThrow("PARTICIPANT_NOT_FOUND");
		expect(await memberRole(boardId, strangerId)).toBeNull();
	});

	it("stops working once the session has ended or run out of time", async () => {
		const { hostId, boardId } = await hostWithBoard();
		const session = await startSession(hostId, boardId);
		const guestId = await db.addAnonymousGuest();
		await join(guestId, session.code);
		await letSessionRunOut(session.id);

		await expect(
			promote(hostId, session.id, guestId, "editor"),
		).rejects.toThrow("SESSION_NOT_FOUND");
	});

	it("never lets an editor host change the board owner's role", async () => {
		const { ownerId, editorId, boardId } = await boardWithEditor();
		const session = await startSession(editorId, boardId);
		await join(ownerId, session.code);

		await expect(
			promote(editorId, session.id, ownerId, "viewer"),
		).rejects.toThrow("CANNOT_CHANGE_ROLE");
		expect(await memberRole(boardId, ownerId)).toBe("owner");
	});

	it("does not let an editor host lower a colleague who was already on the board", async () => {
		const { editorId, boardId } = await boardWithEditor();
		const colleagueId = await db.addUser("colleague@example.com");
		await db.admin(
			"insert into public.board_members (board_id, user_id, role, created_at) values ($1, $2, 'editor', now() - interval '1 day')",
			[boardId, colleagueId],
		);
		const session = await startSession(editorId, boardId);
		await join(colleagueId, session.code);

		await expect(
			promote(editorId, session.id, colleagueId, "viewer"),
		).rejects.toThrow("CANNOT_CHANGE_ROLE");
		expect(await memberRole(boardId, colleagueId)).toBe("editor");
	});

	it("lets the board owner change a colleague's role from the list", async () => {
		const { ownerId, editorId, boardId } = await boardWithEditor();
		const session = await startSession(ownerId, boardId);
		await join(editorId, session.code);

		await promote(ownerId, session.id, editorId, "viewer");

		expect(await memberRole(boardId, editorId)).toBe("viewer");
		expect(await listedRole(ownerId, editorId)).toBe("viewer");
	});

	it("is closed to callers who are not signed in", async () => {
		const { hostId, boardId } = await hostWithBoard();
		const session = await startSession(hostId, boardId);
		const guestId = await db.addAnonymousGuest();
		await join(guestId, session.code);

		await expect(
			db.admin("select public.set_session_participant_role($1, $2, 'editor')", [
				session.id,
				guestId,
			]),
		).rejects.toThrow("AUTH_REQUIRED");
	});
});
