import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const originalEnv = {
	SUPABASE_URL: process.env.SUPABASE_URL,
	SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY,
};

function jsonResponse(status: number, body: unknown) {
	return new Response(JSON.stringify(body), {
		status,
		headers: { "content-type": "application/json" },
	});
}

function sessionRow(defaultRole: string) {
	return {
		id: "session-1",
		board_id: "board-1",
		host_user_id: "host-1",
		code: "ABC234",
		allow_anonymous: true,
		default_role: defaultRole,
		expires_at: new Date(Date.now() + 60_000).toISOString(),
		ended_at: null,
		created_at: new Date().toISOString(),
	};
}

/** Starts a session against a fake Supabase and returns the row the app sent. */
async function startSession(guestRole?: "viewer" | "editor") {
	let sentRow: Record<string, unknown> | undefined;
	vi.stubGlobal(
		"fetch",
		vi.fn(async (url: string, init?: RequestInit) => {
			if (String(url).includes("/rpc/expire_board_sessions")) {
				return jsonResponse(200, 0);
			}
			sentRow = JSON.parse(String(init?.body))[0];
			return jsonResponse(201, [sessionRow(String(sentRow?.default_role))]);
		}),
	);
	vi.resetModules();
	const store = await import("./board-store");
	const session =
		guestRole === undefined
			? await store.createBoardSession("token", "board-1", "host-1", true, 60)
			: await store.createBoardSession(
					"token",
					"board-1",
					"host-1",
					true,
					60,
					guestRole,
				);
	return { sentRow, session };
}

describe("createBoardSession guest role", () => {
	beforeEach(() => {
		process.env.SUPABASE_URL = "https://example.supabase.co";
		process.env.SUPABASE_ANON_KEY = "anon-test-key";
	});

	afterEach(() => {
		vi.unstubAllGlobals();
		process.env.SUPABASE_URL = originalEnv.SUPABASE_URL;
		process.env.SUPABASE_ANON_KEY = originalEnv.SUPABASE_ANON_KEY;
	});

	it("lets guests edit when the host asks for it", async () => {
		const { sentRow, session } = await startSession("editor");
		expect(sentRow?.default_role).toBe("editor");
		expect(session.defaultRole).toBe("editor");
	});

	it("keeps guests read-only when the host asks for it", async () => {
		const { sentRow, session } = await startSession("viewer");
		expect(sentRow?.default_role).toBe("viewer");
		expect(session.defaultRole).toBe("viewer");
	});

	it("is read-only when no role is given", async () => {
		const { sentRow } = await startSession();
		expect(sentRow?.default_role).toBe("viewer");
	});
});
