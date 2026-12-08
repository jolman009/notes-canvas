export type OAuthCallbackResult =
	| {
			ok: true;
			accessToken: string;
			refreshToken: string;
			expiresInSeconds: number;
	  }
	| { ok: false; message: string };

/**
 * Reads what Supabase sends back after "Continue with Google".
 *
 * On success the address ends with
 *   #access_token=...&refresh_token=...&expires_in=3600
 * On failure it carries error and error_description, either after the # or
 * after the ?.
 */
export function parseOAuthCallback(
	hash: string,
	search: string,
): OAuthCallbackResult {
	const hashParams = new URLSearchParams(hash.replace(/^#/, ""));
	const searchParams = new URLSearchParams(search.replace(/^\?/, ""));
	const get = (key: string) =>
		hashParams.get(key) || searchParams.get(key) || "";

	const errorDescription = get("error_description");
	const errorCode = get("error");
	if (errorDescription || errorCode) {
		return {
			ok: false,
			message: errorDescription || `Sign-in failed (${errorCode}).`,
		};
	}

	const accessToken = hashParams.get("access_token") || "";
	const refreshToken = hashParams.get("refresh_token") || "";
	if (!accessToken || !refreshToken) {
		return {
			ok: false,
			message: "Sign-in did not finish. Please try again.",
		};
	}

	const expiresIn = Number(hashParams.get("expires_in"));
	return {
		ok: true,
		accessToken,
		refreshToken,
		expiresInSeconds:
			Number.isFinite(expiresIn) && expiresIn > 0 ? expiresIn : 3600,
	};
}
