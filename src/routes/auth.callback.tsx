import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { setStoredSession } from "@/lib/auth-session";
import { parseOAuthCallback } from "@/lib/oauth-callback";
import { completeOAuthSignInServer } from "@/server/auth-fns";

export const Route = createFileRoute("/auth/callback")({
	component: AuthCallbackPage,
});

/**
 * Where Google sign-in lands. Supabase sends the browser here with the
 * session in the address bar; this page saves it and moves on to the boards.
 */
function AuthCallbackPage() {
	const navigate = useNavigate();
	const [error, setError] = useState("");
	const hasStartedRef = useRef(false);

	useEffect(() => {
		// React runs effects twice in development; the tokens are single-use
		// from the address bar, so only handle them once.
		if (hasStartedRef.current) {
			return;
		}
		hasStartedRef.current = true;

		const parsed = parseOAuthCallback(
			window.location.hash,
			window.location.search,
		);
		// Take the tokens out of the address bar and browser history right away.
		window.history.replaceState(null, "", window.location.pathname);

		if (!parsed.ok) {
			setError(parsed.message);
			return;
		}

		void (async () => {
			try {
				const result = await completeOAuthSignInServer({
					data: {
						accessToken: parsed.accessToken,
						refreshToken: parsed.refreshToken,
						expiresInSeconds: parsed.expiresInSeconds,
					},
				});
				if (!result.ok || !result.session) {
					setError(
						result.message || "Sign-in did not finish. Please try again.",
					);
					return;
				}
				setStoredSession(result.session);
				await navigate({ to: "/boards" });
			} catch {
				setError("Sign-in did not finish. Please try again.");
			}
		})();
	}, [navigate]);

	return (
		<main className="min-h-[calc(100vh-4rem)] bg-slate-950 text-slate-100 flex items-center justify-center p-4">
			<div className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-6 text-center">
				{error ? (
					<>
						<h1 className="text-2xl font-semibold">Sign-in did not work</h1>
						<p className="text-sm text-rose-300 mt-3" role="alert">
							{error}
						</p>
						<Link
							to="/login"
							className="mt-6 inline-flex h-11 items-center justify-center rounded-lg bg-amber-400 px-5 font-semibold text-slate-900"
						>
							Back to log in
						</Link>
					</>
				) : (
					<>
						<h1 className="text-2xl font-semibold">Signing you in...</h1>
						<p className="text-sm text-slate-400 mt-2">One moment.</p>
					</>
				)}
			</div>
		</main>
	);
}
