import { createServerFn } from "@tanstack/react-start";

type AuthResult =
	| {
			ok: true;
			session?: {
				accessToken: string;
				refreshToken: string;
				expiresAt: number;
				user: {
					id: string;
					email: string;
					name?: string;
					isAnonymous?: boolean;
				};
			};
			message?: string;
	  }
	| {
			ok: false;
			message: string;
	  };

const SUPABASE_PROJECT_ID = process.env.SUPABASE_PROJECT_ID;
const SUPABASE_URL =
	process.env.SUPABASE_URL ||
	(SUPABASE_PROJECT_ID ? `https://${SUPABASE_PROJECT_ID}.supabase.co` : "");
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || "";

export const signInWithEmailServer = createServerFn({ method: "POST" })
	.inputValidator((input: { email: string; password: string }) => ({
		email: String(input.email || "")
			.trim()
			.toLowerCase(),
		password: String(input.password || ""),
	}))
	.handler(async ({ data }) => {
		const result = await runSupabaseAuth(
			"/auth/v1/token?grant_type=password",
			data,
			true,
		);
		if (result.ok && result.session) {
			await upsertUserProfile(
				result.session.accessToken,
				result.session.user.id,
				result.session.user.name || "",
			);
		}
		return result;
	});

export const signUpWithEmailServer = createServerFn({ method: "POST" })
	.inputValidator(
		(input: { email: string; password: string; name?: string }) => ({
			email: String(input.email || "")
				.trim()
				.toLowerCase(),
			password: String(input.password || ""),
			name: String(input.name || "").trim(),
		}),
	)
	.handler(async ({ data }) => {
		const result = await runSupabaseAuth(
			"/auth/v1/signup",
			{
				email: data.email,
				password: data.password,
				data: data.name ? { full_name: data.name, name: data.name } : undefined,
			},
			false,
		);
		if (result.ok && result.session) {
			await upsertUserProfile(
				result.session.accessToken,
				result.session.user.id,
				result.session.user.name || "",
			);
		}
		return result;
	});

async function runSupabaseAuth(
	path: string,
	payload: { email: string; password: string; data?: Record<string, string> },
	requireSession: boolean,
): Promise<AuthResult> {
	if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
		return {
			ok: false,
			message: "Supabase auth is not configured on the server.",
		};
	}
	if (!payload.email || !payload.password) {
		return { ok: false, message: "Email and password are required." };
	}

	const response = await fetch(`${SUPABASE_URL}${path}`, {
		method: "POST",
		headers: {
			apikey: SUPABASE_ANON_KEY,
			Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
			"Content-Type": "application/json",
		},
		body: JSON.stringify(payload),
	});

	const body = (await response.json().catch(() => ({}))) as {
		access_token?: string;
		refresh_token?: string;
		expires_in?: number;
		user?: {
			id?: string;
			email?: string;
			user_metadata?: {
				full_name?: string;
				name?: string;
			};
		};
		msg?: string;
		error_description?: string;
		error?: string;
	};

	if (!response.ok) {
		return {
			ok: false,
			message:
				body.msg ||
				body.error_description ||
				body.error ||
				`Auth failed with status ${response.status}.`,
		};
	}

	if (
		!body.access_token ||
		!body.refresh_token ||
		!body.user?.id ||
		!body.user?.email
	) {
		if (!requireSession) {
			return {
				ok: true,
				message:
					"Account created. Check your email to confirm your account, then log in.",
			};
		}
		return {
			ok: false,
			message:
				"Signup created an account but no session was returned. Check your email confirmation settings.",
		};
	}

	return {
		ok: true,
		session: {
			accessToken: body.access_token,
			refreshToken: body.refresh_token,
			expiresAt: Date.now() + (body.expires_in || 3600) * 1000,
			user: {
				id: body.user.id,
				email: body.user.email,
				name: extractUserName(body.user.user_metadata),
			},
		},
	};
}

function extractUserName(metadata?: { full_name?: string; name?: string }) {
	if (!metadata) {
		return undefined;
	}
	return metadata.full_name || metadata.name || undefined;
}

export const signInAnonymouslyServer = createServerFn({ method: "POST" })
	.inputValidator((input: { displayName?: string }) => ({
		displayName: String(input.displayName || "Guest").trim(),
	}))
	.handler(async ({ data }) => {
		if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
			return {
				ok: false as const,
				message: "Supabase auth is not configured on the server.",
			} as AuthResult;
		}

		const response = await fetch(`${SUPABASE_URL}/auth/v1/signup`, {
			method: "POST",
			headers: {
				apikey: SUPABASE_ANON_KEY,
				Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
				"Content-Type": "application/json",
			},
			body: JSON.stringify({}),
		});

		const body = (await response.json().catch(() => ({}))) as {
			access_token?: string;
			refresh_token?: string;
			expires_in?: number;
			user?: {
				id?: string;
				email?: string;
				is_anonymous?: boolean;
			};
			msg?: string;
			error_description?: string;
			error?: string;
		};

		if (!response.ok) {
			return {
				ok: false,
				message:
					body.msg ||
					body.error_description ||
					body.error ||
					`Anonymous auth failed with status ${response.status}.`,
			} as AuthResult;
		}

		if (!body.access_token || !body.refresh_token || !body.user?.id) {
			return {
				ok: false,
				message: "Anonymous sign-in did not return a session.",
			} as AuthResult;
		}

		await upsertUserProfile(body.access_token, body.user.id, data.displayName);

		return {
			ok: true,
			session: {
				accessToken: body.access_token,
				refreshToken: body.refresh_token,
				expiresAt: Date.now() + (body.expires_in || 3600) * 1000,
				user: {
					id: body.user.id,
					email: body.user.email || "",
					name: data.displayName,
					isAnonymous: true,
				},
			},
		} as AuthResult;
	});

async function upsertUserProfile(
	accessToken: string,
	userId: string,
	displayName: string,
) {
	if (!SUPABASE_URL || !SUPABASE_ANON_KEY) return;
	try {
		await fetch(`${SUPABASE_URL}/rest/v1/user_profiles`, {
			method: "POST",
			headers: {
				apikey: SUPABASE_ANON_KEY,
				Authorization: `Bearer ${accessToken}`,
				"Content-Type": "application/json",
				Prefer: "resolution=merge-duplicates",
			},
			body: JSON.stringify({
				user_id: userId,
				display_name: displayName,
			}),
		});
	} catch {
		// Non-critical: database trigger should handle profile creation
	}
}

/**
 * Tells the login page whether Google sign-in is switched on in Supabase,
 * and if so, the address to send the browser to. When it is off the button
 * stays hidden, so the app is safe to deploy before the dashboard setup.
 */
export const getGoogleSignInServer = createServerFn({ method: "POST" })
	.inputValidator((input: { origin: string }) => ({
		origin: String(input.origin || "").trim(),
	}))
	.handler(async ({ data }) => {
		const disabled = { enabled: false as const, url: "" };
		if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
			return disabled;
		}
		let origin: string;
		try {
			const parsed = new URL(data.origin);
			if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
				return disabled;
			}
			origin = parsed.origin;
		} catch {
			return disabled;
		}

		try {
			const response = await fetch(`${SUPABASE_URL}/auth/v1/settings`, {
				headers: { apikey: SUPABASE_ANON_KEY },
			});
			if (!response.ok) {
				return disabled;
			}
			const settings = (await response.json()) as {
				external?: { google?: boolean };
			};
			if (!settings.external?.google) {
				return disabled;
			}
		} catch {
			return disabled;
		}

		const redirectTo = `${origin}/auth/callback`;
		return {
			enabled: true as const,
			url: `${SUPABASE_URL}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(redirectTo)}`,
		};
	});

/**
 * Finishes a Google sign-in. The browser hands over the tokens Supabase put
 * in the address bar; this checks them with Supabase and returns the same
 * session shape the email login uses.
 */
export const completeOAuthSignInServer = createServerFn({ method: "POST" })
	.inputValidator(
		(input: {
			accessToken: string;
			refreshToken: string;
			expiresInSeconds: number;
		}) => ({
			accessToken: String(input.accessToken || ""),
			refreshToken: String(input.refreshToken || ""),
			expiresInSeconds: Math.max(
				60,
				Math.min(86_400, Math.floor(Number(input.expiresInSeconds) || 3600)),
			),
		}),
	)
	.handler(async ({ data }): Promise<AuthResult> => {
		if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
			return {
				ok: false,
				message: "Supabase auth is not configured on the server.",
			};
		}
		if (!data.accessToken || !data.refreshToken) {
			return {
				ok: false,
				message: "Sign-in did not finish. Please try again.",
			};
		}

		const response = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
			headers: {
				apikey: SUPABASE_ANON_KEY,
				Authorization: `Bearer ${data.accessToken}`,
			},
		});
		if (!response.ok) {
			return {
				ok: false,
				message: "Google sign-in could not be verified. Please try again.",
			};
		}
		const user = (await response.json().catch(() => ({}))) as {
			id?: string;
			email?: string;
			user_metadata?: { full_name?: string; name?: string };
		};
		if (!user.id || !user.email) {
			return {
				ok: false,
				message: "Google did not share an email address for this account.",
			};
		}

		const name = extractUserName(user.user_metadata);
		// Only set the display name when Google gave one, so a name the person
		// already has is not replaced with a blank.
		if (name) {
			await upsertUserProfile(data.accessToken, user.id, name);
		}

		return {
			ok: true,
			session: {
				accessToken: data.accessToken,
				refreshToken: data.refreshToken,
				expiresAt: Date.now() + data.expiresInSeconds * 1000,
				user: { id: user.id, email: user.email, name },
			},
		};
	});
