// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import {
	type AuthSession,
	clearStoredSession,
	getStoredSession,
	isAnonymousSession,
	isSessionValid,
	setStoredSession,
} from "./auth-session";

function guestSession(overrides: Partial<AuthSession> = {}): AuthSession {
	return {
		accessToken: "access",
		refreshToken: "refresh",
		expiresAt: Date.now() + 60 * 60 * 1000,
		// What anonymous sign-in stores: an id, a display name, and no email.
		user: { id: "guest-1", email: "", name: "Table 4", isAnonymous: true },
		...overrides,
	};
}

afterEach(() => {
	clearStoredSession();
});

describe("stored sign-in for anonymous guests", () => {
	it("keeps a guest signed in even though they have no email", () => {
		setStoredSession(guestSession());
		const stored = getStoredSession();
		expect(stored?.user).toEqual({
			id: "guest-1",
			email: "",
			name: "Table 4",
			isAnonymous: true,
		});
		expect(isSessionValid(stored)).toBe(true);
	});

	it("can tell a guest from someone with an account", () => {
		expect(isAnonymousSession(guestSession())).toBe(true);
		expect(
			isAnonymousSession(
				guestSession({ user: { id: "user-1", email: "host@example.com" } }),
			),
		).toBe(false);
		expect(isAnonymousSession(null)).toBe(false);
	});

	it("treats a sign-in past its end time as no longer valid", () => {
		expect(isSessionValid(guestSession({ expiresAt: Date.now() - 1 }))).toBe(
			false,
		);
	});
});
