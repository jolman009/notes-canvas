import { useEffect, useState } from "react";
import { getGoogleSignInServer } from "@/server/auth-fns";

/**
 * "Continue with Google" button for the login and signup pages.
 * It only appears when Google sign-in is switched on in Supabase.
 */
export default function GoogleSignInButton() {
	const [url, setUrl] = useState("");
	const [isLeaving, setIsLeaving] = useState(false);

	useEffect(() => {
		let cancelled = false;
		void (async () => {
			try {
				const result = await getGoogleSignInServer({
					data: { origin: window.location.origin },
				});
				if (!cancelled && result.enabled) {
					setUrl(result.url);
				}
			} catch {
				// Leave the button hidden.
			}
		})();
		return () => {
			cancelled = true;
		};
	}, []);

	if (!url) {
		return null;
	}

	return (
		<div className="mt-4 flex flex-col gap-4">
			<button
				type="button"
				disabled={isLeaving}
				onClick={() => {
					setIsLeaving(true);
					window.location.assign(url);
				}}
				className="h-11 rounded-lg border border-slate-600 bg-white text-slate-900 font-semibold inline-flex items-center justify-center gap-3 hover:bg-slate-100 disabled:opacity-60"
			>
				<svg viewBox="0 0 48 48" className="w-5 h-5" aria-hidden="true">
					<path
						fill="#EA4335"
						d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.5 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.2C12.4 13.6 17.7 9.5 24 9.5z"
					/>
					<path
						fill="#4285F4"
						d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.2 5.5-4.7 7.2l7.6 5.9c4.4-4.1 6.9-10.1 6.9-17.6z"
					/>
					<path
						fill="#FBBC05"
						d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.2C.9 16.5 0 20.1 0 24s.9 7.5 2.6 10.8l7.9-6.2z"
					/>
					<path
						fill="#34A853"
						d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.6-5.9c-2.1 1.4-4.9 2.3-8.3 2.3-6.3 0-11.6-4.1-13.5-9.9l-7.9 6.2C6.5 42.6 14.6 48 24 48z"
					/>
				</svg>
				{isLeaving ? "Opening Google..." : "Continue with Google"}
			</button>
			<div className="flex items-center gap-3 text-xs text-slate-500">
				<span className="h-px flex-1 bg-slate-700" />
				or use email
				<span className="h-px flex-1 bg-slate-700" />
			</div>
		</div>
	);
}
