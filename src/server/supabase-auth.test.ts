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

async function loadAuth() {
	vi.resetModules();
	return import("./supabase-auth");
}

describe("verifySupabaseAccessToken", () => {
	beforeEach(() => {
		process.env.SUPABASE_URL = "https://example.supabase.co";
		process.env.SUPABASE_ANON_KEY = "anon-key";
	});

	afterEach(() => {
		process.env.SUPABASE_URL = originalEnv.SUPABASE_URL;
		process.env.SUPABASE_ANON_KEY = originalEnv.SUPABASE_ANON_KEY;
		vi.unstubAllGlobals();
	});

	it("accepts a signed-in user with an email", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn(async () =>
				jsonResponse(200, { id: "user-1", email: "host@example.com" }),
			),
		);
		const auth = await loadAuth();
		await expect(auth.verifySupabaseAccessToken("token")).resolves.toEqual({
			id: "user-1",
			email: "host@example.com",
		});
	});

	it("accepts an anonymous guest, who has no email", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn(async () =>
				jsonResponse(200, { id: "guest-1", email: "", is_anonymous: true }),
			),
		);
		const auth = await loadAuth();
		await expect(auth.verifySupabaseAccessToken("token")).resolves.toEqual({
			id: "guest-1",
			email: "",
		});
	});

	it("rejects a token Supabase does not recognise", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn(async () => jsonResponse(401, { msg: "invalid JWT" })),
		);
		const auth = await loadAuth();
		await expect(auth.verifySupabaseAccessToken("bad")).resolves.toBeNull();
	});

	it("rejects a response with no user id", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn(async () => jsonResponse(200, { email: "x@example.com" })),
		);
		const auth = await loadAuth();
		await expect(auth.verifySupabaseAccessToken("token")).resolves.toBeNull();
	});
});
