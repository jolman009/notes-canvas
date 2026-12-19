import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Live session functions in board-store.ts, tested against a fake Supabase.
 * These check what the app sends and how it reads the answers and errors.
 * The database rules themselves are covered in live-sessions.sql.test.ts.
 */

const originalEnv = {
	SUPABASE_URL: process.env.SUPABASE_URL,
	SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY,
};

type FakeRequest = {
	method: string;
	path: string;
	body: unknown;
	authorization: string;
};

function jsonResponse(status: number, body: unknown) {
	return new Response(JSON.stringify(body), {
		status,
		headers: { "content-type": "application/json" },
	});
}

/** What Supabase answers when a database function raises an error. */
function rpcError(message: string) {
	return jsonResponse(400, { code: "P0001", message });
}

/** What Supabase answers when an insert breaks a "must be unique" rule. */
function duplicateError(indexName: string) {
	return jsonResponse(409, {
		code: "23505",
		message: `duplicate key value violates unique constraint "${indexName}"`,
	});
}

function sessionRow(overrides: Record<string, unknown> = {}) {
	return {
		id: "session-1",
		board_id: "board-1",
		host_user_id: "host-1",
		code: "ABC234",
		allow_anonymous: true,
		default_role: "editor",
		expires_at: "2026-12-19T21:00:00.000Z",
		ended_at: null,
		created_at: "2026-12-19T20:00:00.000Z",
		prompt: "",
		timer_ends_at: null,
		...overrides,
	};
}

/**
 * Loads a fresh copy of board-store (so rate limits start from zero) wired to
 * a fake Supabase. `respond` decides the answer for each request.
 */
async function loadStore(
	respond: (request: FakeRequest, callNumber: number) => Response,
) {
	const requests: FakeRequest[] = [];
	vi.stubGlobal(
		"fetch",
		vi.fn(async (url: string, init?: RequestInit) => {
			const headers = (init?.headers ?? {}) as Record<string, string>;
			const request: FakeRequest = {
				method: String(init?.method),
				path: String(url).replace("https://example.supabase.co", ""),
				body: init?.body ? JSON.parse(String(init.body)) : undefined,
				authorization: headers.Authorization,
			};
			requests.push(request);
			return respond(request, requests.length);
		}),
	);
	vi.resetModules();
	const store = await import("./board-store");
	return { store, requests };
}

const isExpireCall = (request: FakeRequest) =>
	request.path.includes("/rpc/expire_board_sessions");

beforeEach(() => {
	process.env.SUPABASE_URL = "https://example.supabase.co";
	process.env.SUPABASE_ANON_KEY = "anon-test-key";
});

afterEach(() => {
	vi.unstubAllGlobals();
	vi.useRealTimers();
	process.env.SUPABASE_URL = originalEnv.SUPABASE_URL;
	process.env.SUPABASE_ANON_KEY = originalEnv.SUPABASE_ANON_KEY;
});

describe("createBoardSession", () => {
	it("sends a 6-character code with no easily confused characters", async () => {
		const { store, requests } = await loadStore((request) =>
			isExpireCall(request)
				? jsonResponse(200, 0)
				: jsonResponse(201, [sessionRow()]),
		);
		for (let i = 0; i < 5; i++) {
			await store.createBoardSession("token", `board-${i}`, "host-1", true, 60);
		}
		const codes = requests
			.filter((request) => !isExpireCall(request))
			.map((request) => (request.body as Array<{ code: string }>)[0].code);
		expect(codes).toHaveLength(5);
		for (const code of codes) {
			// No 0/O, 1/I/L: they are hard to tell apart on a projector.
			expect(code).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/);
		}
	});

	it("sends the host, the guest switch and the end time", async () => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date("2026-12-19T20:00:00.000Z"));
		const { store, requests } = await loadStore((request) =>
			isExpireCall(request)
				? jsonResponse(200, 0)
				: jsonResponse(201, [sessionRow()]),
		);

		const session = await store.createBoardSession(
			"host-token",
			"board-1",
			"host-1",
			false,
			90,
			"editor",
		);

		const insert = requests.find((request) => !isExpireCall(request));
		expect(insert?.method).toBe("POST");
		expect(insert?.authorization).toBe("Bearer host-token");
		expect((insert?.body as unknown[])[0]).toMatchObject({
			board_id: "board-1",
			host_user_id: "host-1",
			allow_anonymous: false,
			default_role: "editor",
			expires_at: "2026-12-19T21:30:00.000Z",
		});
		expect(session).toMatchObject({
			id: "session-1",
			boardId: "board-1",
			code: "ABC234",
			defaultRole: "editor",
			prompt: "",
			timerEndsAt: null,
		});
	});

	it("clears out expired sessions before starting a new one", async () => {
		const { store, requests } = await loadStore((request) =>
			isExpireCall(request)
				? jsonResponse(200, 1)
				: jsonResponse(201, [sessionRow()]),
		);
		await store.createBoardSession("token", "board-1", "host-1", true, 60);
		expect(requests.map((request) => request.path)).toEqual([
			"/rest/v1/rpc/expire_board_sessions",
			"/rest/v1/board_sessions?select=*",
		]);
	});

	it("still starts a session if the clean-up function is not installed", async () => {
		const { store } = await loadStore((request) =>
			isExpireCall(request)
				? jsonResponse(404, { message: "Could not find the function" })
				: jsonResponse(201, [sessionRow()]),
		);
		await expect(
			store.createBoardSession("token", "board-1", "host-1", true, 60),
		).resolves.toMatchObject({ id: "session-1" });
	});

	it("picks a new code when the first one is already in use", async () => {
		let inserts = 0;
		const { store, requests } = await loadStore((request) => {
			if (isExpireCall(request)) return jsonResponse(200, 0);
			inserts += 1;
			return inserts === 1
				? duplicateError("idx_board_sessions_active_code")
				: jsonResponse(201, [sessionRow()]);
		});

		await expect(
			store.createBoardSession("token", "board-1", "host-1", true, 60),
		).resolves.toMatchObject({ id: "session-1" });
		expect(requests.filter((request) => !isExpireCall(request))).toHaveLength(
			2,
		);
	});

	it("says the board already has a session, without retrying", async () => {
		const { store, requests } = await loadStore((request) =>
			isExpireCall(request)
				? jsonResponse(200, 0)
				: duplicateError("idx_board_sessions_active_board"),
		);

		await expect(
			store.createBoardSession("token", "board-1", "host-1", true, 60),
		).rejects.toThrow("BOARD_ALREADY_HAS_ACTIVE_SESSION");
		expect(requests.filter((request) => !isExpireCall(request))).toHaveLength(
			1,
		);
	});

	it("gives up after five codes in a row are taken", async () => {
		const { store, requests } = await loadStore((request) =>
			isExpireCall(request)
				? jsonResponse(200, 0)
				: duplicateError("idx_board_sessions_active_code"),
		);
		await expect(
			store.createBoardSession("token", "board-1", "host-1", true, 60),
		).rejects.toThrow("Could not generate unique session code");
		expect(requests.filter((request) => !isExpireCall(request))).toHaveLength(
			5,
		);
	});

	it("limits one host to five new sessions a minute", async () => {
		const { store } = await loadStore((request) =>
			isExpireCall(request)
				? jsonResponse(200, 0)
				: jsonResponse(201, [sessionRow()]),
		);
		for (let i = 0; i < 5; i++) {
			await store.createBoardSession("token", "board-1", "host-1", true, 60);
		}
		await expect(
			store.createBoardSession("token", "board-1", "host-1", true, 60),
		).rejects.toThrow(/^RATE_LIMITED:\d+$/);
		// Another host is not affected.
		await expect(
			store.createBoardSession("token", "board-2", "host-2", true, 60),
		).resolves.toBeTruthy();
	});
});

describe("joinBoardSession", () => {
	it("tidies the code and name, then returns the board to open", async () => {
		const { store, requests } = await loadStore(() =>
			jsonResponse(200, [
				{ board_id: "board-1", session_id: "session-1", status: "joined" },
			]),
		);

		const result = await store.joinBoardSession(
			"guest-token",
			"  abc234 ",
			"  Maria  ",
		);

		expect(requests).toEqual([
			{
				method: "POST",
				path: "/rest/v1/rpc/join_board_session",
				body: { session_code: "ABC234", guest_display_name: "Maria" },
				authorization: "Bearer guest-token",
			},
		]);
		expect(result).toEqual({
			boardId: "board-1",
			sessionId: "session-1",
			status: "joined",
		});
	});

	it('uses "Guest" when no name is given', async () => {
		const { store, requests } = await loadStore(() =>
			jsonResponse(200, [
				{ board_id: "board-1", session_id: "session-1", status: "joined" },
			]),
		);
		await store.joinBoardSession("guest-token", "ABC234", "   ");
		expect(requests[0].body).toMatchObject({ guest_display_name: "Guest" });
	});

	it("passes on already_joined for someone coming back", async () => {
		const { store } = await loadStore(() =>
			jsonResponse(200, [
				{
					board_id: "board-1",
					session_id: "session-1",
					status: "already_joined",
				},
			]),
		);
		await expect(
			store.joinBoardSession("guest-token", "ABC234", "Maria"),
		).resolves.toMatchObject({ status: "already_joined" });
	});

	it("reports a wrong or finished code as SESSION_NOT_FOUND", async () => {
		const { store } = await loadStore(() => rpcError("SESSION_NOT_FOUND"));
		await expect(
			store.joinBoardSession("guest-token", "NOPE22", "Maria"),
		).rejects.toThrow(/^SESSION_NOT_FOUND$/);
	});

	it("reports SESSION_NOT_FOUND when Supabase returns nothing", async () => {
		const { store } = await loadStore(() => jsonResponse(200, []));
		await expect(
			store.joinBoardSession("guest-token", "ABC234", "Maria"),
		).rejects.toThrow(/^SESSION_NOT_FOUND$/);
	});

	it("reports a blocked anonymous guest as SESSION_NO_ANONYMOUS", async () => {
		const { store } = await loadStore(() => rpcError("SESSION_NO_ANONYMOUS"));
		await expect(
			store.joinBoardSession("guest-token", "ABC234", "Maria"),
		).rejects.toThrow(/^SESSION_NO_ANONYMOUS$/);
	});

	it("explains which script to run when live sessions are not installed", async () => {
		const { store } = await loadStore(() =>
			jsonResponse(404, {
				code: "PGRST202",
				message:
					"Could not find the function public.join_board_session(guest_display_name, session_code) in the schema cache",
			}),
		);
		await expect(
			store.joinBoardSession("guest-token", "ABC234", "Maria"),
		).rejects.toThrow("phase8_live_sessions.sql");
	});
});

describe("endBoardSession", () => {
	it("asks the database to end the session", async () => {
		const { store, requests } = await loadStore(() => jsonResponse(200, null));
		await store.endBoardSession("host-token", "session-1");
		expect(requests).toEqual([
			{
				method: "POST",
				path: "/rest/v1/rpc/end_board_session",
				body: { target_session_id: "session-1" },
				authorization: "Bearer host-token",
			},
		]);
	});

	it("reports NOT_SESSION_HOST when someone else tries", async () => {
		const { store } = await loadStore(() => rpcError("NOT_SESSION_HOST"));
		await expect(
			store.endBoardSession("guest-token", "session-1"),
		).rejects.toThrow(/^NOT_SESSION_HOST$/);
	});

	it("reports SESSION_NOT_FOUND when it has already ended", async () => {
		const { store } = await loadStore(() => rpcError("SESSION_NOT_FOUND"));
		await expect(
			store.endBoardSession("host-token", "session-1"),
		).rejects.toThrow(/^SESSION_NOT_FOUND$/);
	});
});

describe("getActiveSession", () => {
	it("only asks for a session that is not ended and not out of time", async () => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date("2026-12-19T20:00:00.000Z"));
		const { store, requests } = await loadStore(() => jsonResponse(200, []));

		await expect(
			store.getActiveSession("token", "board-1"),
		).resolves.toBeNull();

		const query = new URL(`https://x${requests[0].path}`).searchParams;
		expect(query.get("board_id")).toBe("eq.board-1");
		expect(query.get("ended_at")).toBe("is.null");
		expect(query.get("expires_at")).toBe("gt.2026-12-19T20:00:00.000Z");
	});

	it("returns the prompt and timer with the session", async () => {
		const { store } = await loadStore(() =>
			jsonResponse(200, [
				sessionRow({
					prompt: "What surprised you?",
					timer_ends_at: "2026-12-19T20:05:00.000Z",
				}),
			]),
		);
		await expect(
			store.getActiveSession("token", "board-1"),
		).resolves.toMatchObject({
			prompt: "What surprised you?",
			timerEndsAt: "2026-12-19T20:05:00.000Z",
			allowAnonymous: true,
		});
	});

	it("copes with a database that has no prompt or timer columns yet", async () => {
		const { prompt: _prompt, timer_ends_at: _timer, ...oldRow } = sessionRow();
		const { store } = await loadStore(() => jsonResponse(200, [oldRow]));
		await expect(
			store.getActiveSession("token", "board-1"),
		).resolves.toMatchObject({ prompt: "", timerEndsAt: null });
	});
});

describe("prompt and timer", () => {
	it("trims the prompt and cuts it to 280 characters", async () => {
		const { store, requests } = await loadStore(() => jsonResponse(200, null));
		await store.setSessionPrompt(
			"host-token",
			"session-1",
			`  ${"a".repeat(300)}`,
		);
		expect(requests[0].path).toBe("/rest/v1/rpc/set_session_prompt");
		expect(requests[0].body).toEqual({
			target_session_id: "session-1",
			new_prompt: "a".repeat(280),
		});
	});

	it("keeps the timer between 0 and one hour, in whole seconds", async () => {
		const { store, requests } = await loadStore(() => jsonResponse(200, null));
		await store.setSessionTimer("host-token", "session-1", 90.7);
		await store.setSessionTimer("host-token", "session-1", 99_999);
		await store.setSessionTimer("host-token", "session-1", -5);
		await store.setSessionTimer("host-token", "session-1", Number.NaN);
		expect(
			requests.map(
				(request) =>
					(request.body as { duration_seconds: number }).duration_seconds,
			),
		).toEqual([90, 3600, 0, 0]);
	});

	it("tells a guest that only the host can change them", async () => {
		const { store } = await loadStore(() => rpcError("NOT_SESSION_HOST"));
		await expect(
			store.setSessionPrompt("guest-token", "session-1", "hi"),
		).rejects.toThrow("Only the session host can change this.");
	});

	it("says the session has ended when it has", async () => {
		const { store } = await loadStore(() => rpcError("SESSION_NOT_FOUND"));
		await expect(
			store.setSessionTimer("host-token", "session-1", 60),
		).rejects.toThrow("This session has ended.");
	});
});

describe("listSessionParticipants", () => {
	it("marks anonymous guests and keeps join order", async () => {
		const { store, requests } = await loadStore(() =>
			jsonResponse(200, [
				{
					id: "p1",
					session_id: "session-1",
					user_id: "student-1",
					display_name: "Maria",
					role: "editor",
					is_anonymous: false,
					joined_at: "2026-12-19T20:01:00.000Z",
				},
				{
					id: "p2",
					session_id: "session-1",
					user_id: "guest-1",
					display_name: "Table 4",
					role: "viewer",
					is_anonymous: true,
					joined_at: "2026-12-19T20:02:00.000Z",
				},
			]),
		);

		const participants = await store.listSessionParticipants(
			"host-token",
			"session-1",
		);

		expect(requests[0].path).toContain("session_id=eq.session-1");
		expect(requests[0].path).toContain("order=joined_at.asc");
		expect(participants).toEqual([
			{
				id: "p1",
				sessionId: "session-1",
				userId: "student-1",
				displayName: "Maria",
				role: "editor",
				isAnonymous: false,
				joinedAt: "2026-12-19T20:01:00.000Z",
			},
			{
				id: "p2",
				sessionId: "session-1",
				userId: "guest-1",
				displayName: "Table 4",
				role: "viewer",
				isAnonymous: true,
				joinedAt: "2026-12-19T20:02:00.000Z",
			},
		]);
	});
});

describe("promoteSessionParticipant", () => {
	const promoteArgs = [
		"host-token",
		"session-1",
		"guest-1",
		"board-1",
		"editor",
	] as const;

	it("asks the database to change the role in one step", async () => {
		const { store, requests } = await loadStore(() => jsonResponse(200, null));

		await store.promoteSessionParticipant(...promoteArgs);

		expect(requests).toEqual([
			{
				method: "POST",
				path: "/rest/v1/rpc/set_session_participant_role",
				body: {
					target_session_id: "session-1",
					participant_user_id: "guest-1",
					new_role: "editor",
				},
				authorization: "Bearer host-token",
			},
		]);
	});

	it("can make a guest read-only again", async () => {
		const { store, requests } = await loadStore(() => jsonResponse(200, null));
		await store.promoteSessionParticipant(
			"host-token",
			"session-1",
			"guest-1",
			"board-1",
			"viewer",
		);
		expect(requests[0].body).toMatchObject({ new_role: "viewer" });
	});

	it("tells someone who is not the host that they cannot do this", async () => {
		const { store, requests } = await loadStore(() =>
			rpcError("NOT_SESSION_HOST"),
		);
		await expect(
			store.promoteSessionParticipant(...promoteArgs),
		).rejects.toThrow("Only the session host can change this.");
		// A refusal must not fall back to the old direct updates.
		expect(requests).toHaveLength(1);
	});

	it("explains a role that may not be changed", async () => {
		const { store, requests } = await loadStore(() =>
			rpcError("CANNOT_CHANGE_ROLE"),
		);
		await expect(
			store.promoteSessionParticipant(...promoteArgs),
		).rejects.toThrow("You cannot change this person's role.");
		expect(requests).toHaveLength(1);
	});

	it("says the session has ended when it has", async () => {
		const { store } = await loadStore(() => rpcError("SESSION_NOT_FOUND"));
		await expect(
			store.promoteSessionParticipant(...promoteArgs),
		).rejects.toThrow("This session has ended.");
	});

	it("falls back to the old two updates until the phase 13 script is run", async () => {
		const { store, requests } = await loadStore((request) =>
			request.path.includes("/rpc/")
				? jsonResponse(404, {
						code: "PGRST202",
						message:
							"Could not find the function public.set_session_participant_role(new_role, participant_user_id, target_session_id) in the schema cache",
					})
				: jsonResponse(200, []),
		);

		await store.promoteSessionParticipant(...promoteArgs);

		expect(requests.slice(1)).toEqual([
			{
				method: "PATCH",
				path: "/rest/v1/session_participants?session_id=eq.session-1&user_id=eq.guest-1&select=id",
				body: { role: "editor" },
				authorization: "Bearer host-token",
			},
			{
				method: "PATCH",
				path: "/rest/v1/board_members?board_id=eq.board-1&user_id=eq.guest-1&select=user_id",
				body: { role: "editor" },
				authorization: "Bearer host-token",
			},
		]);
	});
});
