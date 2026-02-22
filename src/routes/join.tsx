import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState } from "react";
import {
	getStoredSession,
	isSessionValid,
	setStoredSession,
} from "@/lib/auth-session";

const joinSessionServer = createServerFn({ method: "POST" })
	.inputValidator(
		(input: { accessToken: string; code: string; displayName: string }) => ({
			accessToken: String(input.accessToken || ""),
			code: String(input.code || "")
				.trim()
				.toUpperCase(),
			displayName: String(input.displayName || "Guest").trim(),
		}),
	)
	.handler(async ({ data }) => {
		try {
			const store = await import("@/server/board-store");
			const { enforceJoinSessionRateLimit } = await import(
				"@/server/invite-rate-limit"
			);

			// Rate limit by code to prevent brute-force
			enforceJoinSessionRateLimit(data.code);

			const result = await store.joinBoardSession(
				data.accessToken,
				data.code,
				data.displayName,
			);
			return {
				ok: true as const,
				boardId: result.boardId,
				status: result.status,
				message: "",
			};
		} catch (error) {
			const message = error instanceof Error ? error.message : "";
			if (message.includes("SESSION_NOT_FOUND")) {
				return {
					ok: false as const,
					boardId: "",
					status: "",
					message: "Session not found. Check the code and try again.",
				};
			}
			if (message.includes("SESSION_NO_ANONYMOUS")) {
				return {
					ok: false as const,
					boardId: "",
					status: "",
					message:
						"This session does not allow anonymous guests. Please log in first.",
				};
			}
			if (message.includes("RATE_LIMITED")) {
				return {
					ok: false as const,
					boardId: "",
					status: "",
					message: "Too many attempts. Please wait a moment and try again.",
				};
			}
			return {
				ok: false as const,
				boardId: "",
				status: "",
				message: message || "Failed to join session.",
			};
		}
	});

const signInAnonymouslyAction = createServerFn({ method: "POST" })
	.inputValidator((input: { displayName: string }) => ({
		displayName: String(input.displayName || "Guest").trim(),
	}))
	.handler(async ({ data }) => {
		const { signInAnonymouslyServer } = await import("@/server/auth-fns");
		return signInAnonymouslyServer({
			data: { displayName: data.displayName },
		});
	});

export const Route = createFileRoute("/join")({
	component: JoinPage,
});

const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

function JoinPage() {
	const navigate = useNavigate();
	const [code, setCode] = useState("");
	const [displayName, setDisplayName] = useState("");
	const [error, setError] = useState("");
	const [isJoining, setIsJoining] = useState(false);
	const [joinedBoardId, setJoinedBoardId] = useState("");
	const codeInputRef = useRef<HTMLInputElement>(null);

	// Pre-fill code from query param
	useEffect(() => {
		if (typeof window === "undefined") return;
		const params = new URLSearchParams(window.location.search);
		const preCode = params.get("code");
		if (preCode) {
			setCode(
				preCode
					.toUpperCase()
					.replace(/[^A-Z0-9]/g, "")
					.slice(0, 6),
			);
		}
	}, []);

	// Auto-redirect after join
	useEffect(() => {
		if (!joinedBoardId) return;
		const timer = setTimeout(() => {
			void navigate({
				to: "/board/$boardId",
				params: { boardId: joinedBoardId },
			});
		}, 800);
		return () => clearTimeout(timer);
	}, [joinedBoardId, navigate]);

	const handleCodeChange = (value: string) => {
		const cleaned = value
			.toUpperCase()
			.split("")
			.filter((ch) => CODE_ALPHABET.includes(ch))
			.join("")
			.slice(0, 6);
		setCode(cleaned);
	};

	const handleJoin = async () => {
		if (code.length !== 6) {
			setError("Enter a 6-character session code.");
			return;
		}

		setError("");
		setIsJoining(true);

		try {
			let session = getStoredSession();
			const isLoggedIn = isSessionValid(session);

			// If not logged in, sign in anonymously
			if (!isLoggedIn) {
				if (!displayName.trim()) {
					setError("Enter a display name to join as a guest.");
					setIsJoining(false);
					return;
				}

				const anonResult = await signInAnonymouslyAction({
					data: { displayName: displayName.trim() },
				});

				if (!anonResult.ok || !anonResult.session) {
					setError(anonResult.message || "Could not create anonymous session.");
					setIsJoining(false);
					return;
				}

				setStoredSession(anonResult.session);
				session = anonResult.session;
			}

			if (!session) {
				setError("No active session. Please try again.");
				setIsJoining(false);
				return;
			}

			const result = await joinSessionServer({
				data: {
					accessToken: session.accessToken,
					code,
					displayName: displayName.trim() || session.user.name || "Guest",
				},
			});

			if (!result.ok) {
				setError(result.message);
				setIsJoining(false);
				return;
			}

			setJoinedBoardId(result.boardId);
		} catch (err) {
			setError(
				err instanceof Error ? err.message : "An unexpected error occurred.",
			);
			setIsJoining(false);
		}
	};

	const isLoggedIn = isSessionValid(getStoredSession());

	if (joinedBoardId) {
		return (
			<main className="min-h-[calc(100vh-4rem)] bg-slate-950 text-slate-100 flex items-center justify-center p-4">
				<div className="w-full max-w-md rounded-2xl border border-emerald-700/70 bg-emerald-950/20 p-6 text-center">
					<p className="text-lg font-semibold text-emerald-300">
						Joined successfully!
					</p>
					<p className="text-sm text-slate-400 mt-2">
						Redirecting to the board...
					</p>
				</div>
			</main>
		);
	}

	return (
		<main className="min-h-[calc(100vh-4rem)] bg-slate-950 text-slate-100 flex items-center justify-center p-4">
			<div className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-6">
				<h1 className="text-2xl font-semibold">Join a Live Session</h1>
				<p className="text-sm text-slate-400 mt-1">
					Enter the 6-character code shared by the session host.
				</p>

				<div className="mt-6 flex flex-col gap-3">
					<input
						ref={codeInputRef}
						type="text"
						value={code}
						onChange={(e) => handleCodeChange(e.target.value)}
						placeholder="ABC123"
						maxLength={6}
						aria-label="Session code"
						autoComplete="off"
						className="h-14 rounded-lg bg-slate-950 border border-slate-700 px-4 text-center text-2xl font-mono tracking-[0.3em] uppercase outline-none focus:border-amber-500/60"
					/>

					{!isLoggedIn ? (
						<input
							type="text"
							value={displayName}
							onChange={(e) => setDisplayName(e.target.value)}
							placeholder="Your display name"
							maxLength={40}
							aria-label="Display name"
							className="h-11 rounded-lg bg-slate-950 border border-slate-700 px-3 outline-none focus:border-slate-500"
						/>
					) : null}

					{error ? (
						<p className="text-sm text-rose-300" role="alert">
							{error}
						</p>
					) : null}

					<button
						type="button"
						onClick={() => void handleJoin()}
						disabled={isJoining || code.length !== 6}
						className="h-11 rounded-lg bg-amber-400 text-slate-900 font-semibold disabled:opacity-60"
					>
						{isJoining ? "Joining..." : isLoggedIn ? "Join" : "Join as Guest"}
					</button>
				</div>

				<div className="mt-4 flex items-center justify-between text-sm text-slate-400">
					<Link to="/login" className="text-amber-300 underline">
						Log in instead
					</Link>
					<Link to="/boards" className="text-slate-400 hover:text-slate-200">
						My boards
					</Link>
				</div>
			</div>
		</main>
	);
}
