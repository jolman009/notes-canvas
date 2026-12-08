import { describe, expect, it } from "vitest";
import { parseOAuthCallback } from "@/lib/oauth-callback";

describe("parseOAuthCallback", () => {
	it("reads tokens from the hash", () => {
		expect(
			parseOAuthCallback(
				"#access_token=abc&refresh_token=def&expires_in=1800&token_type=bearer",
				"",
			),
		).toEqual({
			ok: true,
			accessToken: "abc",
			refreshToken: "def",
			expiresInSeconds: 1800,
		});
	});

	it("defaults to one hour when expires_in is missing or wrong", () => {
		const result = parseOAuthCallback(
			"#access_token=abc&refresh_token=def&expires_in=soon",
			"",
		);
		expect(result).toMatchObject({ ok: true, expiresInSeconds: 3600 });
	});

	it("reports an error sent in the hash or the query", () => {
		expect(
			parseOAuthCallback(
				"#error=access_denied&error_description=User+cancelled",
				"",
			),
		).toEqual({ ok: false, message: "User cancelled" });
		expect(parseOAuthCallback("", "?error=server_error")).toEqual({
			ok: false,
			message: "Sign-in failed (server_error).",
		});
	});

	it("fails when a token is missing", () => {
		expect(parseOAuthCallback("#access_token=abc", "")).toMatchObject({
			ok: false,
		});
		expect(parseOAuthCallback("", "")).toMatchObject({ ok: false });
	});

	it("ignores tokens passed in the query string", () => {
		expect(
			parseOAuthCallback("", "?access_token=abc&refresh_token=def"),
		).toMatchObject({ ok: false });
	});
});
