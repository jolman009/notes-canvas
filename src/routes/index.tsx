import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useId, useState } from "react";
import { getStoredSession, isSessionValid } from "@/lib/auth-session";
import { NOTE_COLORS } from "@/lib/notes";

export const Route = createFileRoute("/")({
	head: () => ({
		meta: [
			{ title: "Canvas Notes - live sticky notes for your classroom" },
			{
				name: "description",
				content:
					"Put a six-letter code on the projector. Students type it on any device and post sticky notes to one shared board. No student accounts.",
			},
		],
		links: [
			{ rel: "preconnect", href: "https://fonts.googleapis.com" },
			{
				rel: "preconnect",
				href: "https://fonts.gstatic.com",
				crossOrigin: "anonymous",
			},
			{
				rel: "stylesheet",
				href: "https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,500..800&display=swap",
			},
		],
	}),
	component: LandingPage,
});

const DEMO_CODE = "K7PQ4X";

const DEMO_NOTES = [
	{
		name: "Maya",
		text: "More time for group projects",
		color: NOTE_COLORS[0],
		className: "left-[4%] top-[44%] -rotate-3",
	},
	{
		name: "Leo",
		text: "Fractions finally clicked today!",
		color: NOTE_COLORS[1],
		className: "left-[36%] top-[52%] rotate-2",
	},
	{
		name: "Priya",
		text: "Can we do the quiz review again?",
		color: NOTE_COLORS[3],
		className: "right-[4%] top-[42%] rotate-3",
	},
	{
		name: "Sam",
		text: "Still confused about step 3",
		color: NOTE_COLORS[2],
		className: "left-[14%] top-[72%] rotate-1",
	},
	{
		name: "Noor",
		text: "Loved the experiment",
		color: NOTE_COLORS[4],
		className: "right-[10%] top-[70%] -rotate-2",
	},
];

const STEPS = [
	{
		title: "Start a session",
		body: "Open a board and pick how long it runs, from 30 minutes to 4 hours. The presenter view puts the code and a QR code on the big screen.",
	},
	{
		title: "Students join in seconds",
		body: "They scan the QR code or type the code and their name. No accounts, no app to install. Any phone, tablet or laptop works.",
	},
	{
		title: "Ask, collect, sort",
		body: "Post a question, start a countdown, and watch the notes arrive. Tidy them into groups, then export everything when class is over.",
	},
];

const FEATURES = [
	{
		title: "No student accounts",
		body: "A code and a first name is all it takes. Nothing to set up before class.",
	},
	{
		title: "You decide who can write",
		body: "Let everyone post right away, or have guests watch until you promote them to editor.",
	},
	{
		title: "A prompt and a timer everyone sees",
		body: "Put a question at the top of every screen and run a 1, 2, 5 or 10 minute countdown.",
	},
	{
		title: "Tidy up with one click",
		body: "Line notes up in a grid, or group them by color or tag. Undo if you change your mind.",
	},
	{
		title: "Take the answers with you",
		body: "Download every note as a spreadsheet that opens in Excel or Google Sheets.",
	},
	{
		title: "Access ends with the session",
		body: "When time runs out or you end it, guests lose access to the board.",
	},
];

function LandingPage() {
	const [signedIn, setSignedIn] = useState(false);
	const howHeadingId = useId();
	const featuresHeadingId = useId();
	const joinHeadingId = useId();

	useEffect(() => {
		setSignedIn(isSessionValid(getStoredSession()));
	}, []);

	return (
		<div className="min-h-screen bg-slate-950 text-slate-100">
			<LandingNav signedIn={signedIn} />

			<main>
				<section className="mx-auto grid max-w-6xl grid-cols-1 gap-12 px-5 pt-10 pb-20 sm:px-8 lg:grid-cols-[1fr_1.05fr] lg:items-center lg:gap-10 lg:pt-16 lg:pb-28">
					<div className="min-w-0">
						<h1 className="font-display text-[2.6rem] leading-[1.02] font-extrabold tracking-[-0.03em] text-balance sm:text-6xl lg:text-[4.25rem]">
							Put a code on the board. Watch the class answer.
						</h1>
						<p className="mt-6 max-w-xl text-lg leading-relaxed text-slate-300">
							Canvas Notes is a shared sticky-note wall for your classroom.
							Students join from any device with a six-letter code, post their
							ideas, and you see every answer at once on the projector.
						</p>
						<div className="mt-8 flex flex-wrap items-center gap-3">
							{signedIn ? (
								<Link
									to="/boards"
									className="inline-flex h-12 items-center rounded-xl bg-amber-400 px-6 font-semibold text-slate-950 transition-colors hover:bg-amber-300"
								>
									Open your boards
								</Link>
							) : (
								<Link
									to="/signup"
									className="inline-flex h-12 items-center rounded-xl bg-amber-400 px-6 font-semibold text-slate-950 transition-colors hover:bg-amber-300"
								>
									Create a free teacher account
								</Link>
							)}
							<Link
								to="/join"
								className="inline-flex h-12 items-center rounded-xl border border-slate-700 px-6 font-medium text-slate-200 transition-colors hover:border-slate-500 hover:bg-slate-900"
							>
								I have a code
							</Link>
						</div>
					</div>

					<ProjectorDemo />
				</section>

				<section
					aria-labelledby={howHeadingId}
					className="border-y border-slate-800 bg-slate-900/40"
				>
					<div className="mx-auto max-w-6xl px-5 py-20 sm:px-8">
						<h2
							id={howHeadingId}
							className="font-display max-w-2xl text-3xl font-bold tracking-tight sm:text-4xl"
						>
							From blank board to thirty answers in under a minute
						</h2>
						<ol className="mt-12 grid gap-10 md:grid-cols-3 md:gap-8">
							{STEPS.map((step, index) => (
								<li key={step.title} className="relative">
									<span
										aria-hidden="true"
										className="font-display block text-6xl leading-none font-extrabold text-amber-300/90"
									>
										{index + 1}
									</span>
									<h3 className="mt-4 text-xl font-semibold">{step.title}</h3>
									<p className="mt-2 max-w-sm leading-relaxed text-slate-400">
										{step.body}
									</p>
								</li>
							))}
						</ol>
					</div>
				</section>

				<section
					aria-labelledby={featuresHeadingId}
					className="mx-auto grid max-w-6xl gap-12 px-5 py-20 sm:px-8 lg:grid-cols-[0.8fr_1.2fr]"
				>
					<div className="lg:sticky lg:top-10 lg:self-start">
						<h2
							id={featuresHeadingId}
							className="font-display text-3xl font-bold tracking-tight sm:text-4xl"
						>
							Made for a room of thirty, not a meeting of five
						</h2>
						<p className="mt-4 max-w-md leading-relaxed text-slate-400">
							Exit tickets, brainstorms, warm-up questions, peer feedback. Every
							student gets a voice, including the ones who never raise a hand.
						</p>
					</div>
					<dl className="grid gap-x-10 gap-y-8 sm:grid-cols-2">
						{FEATURES.map((feature, index) => (
							<div key={feature.title} className="flex gap-4">
								<span
									aria-hidden="true"
									className="mt-1.5 h-4 w-4 shrink-0 rounded-[3px] shadow-sm"
									style={{
										backgroundColor: NOTE_COLORS[index % NOTE_COLORS.length],
									}}
								/>
								<div>
									<dt className="font-semibold text-slate-100">
										{feature.title}
									</dt>
									<dd className="mt-1 leading-relaxed text-slate-400">
										{feature.body}
									</dd>
								</div>
							</div>
						))}
					</dl>
				</section>

				<section
					aria-labelledby={joinHeadingId}
					className="mx-auto max-w-6xl px-5 pb-20 sm:px-8"
				>
					<div className="grid gap-10 rounded-3xl bg-amber-300 px-6 py-12 text-slate-950 sm:px-12 lg:grid-cols-2 lg:items-center">
						<div>
							<h2
								id={joinHeadingId}
								className="font-display text-3xl font-bold tracking-tight sm:text-4xl"
							>
								Got a code from your teacher?
							</h2>
							<p className="mt-3 max-w-md leading-relaxed text-slate-800">
								Type it here to join the board. You don't need an account.
							</p>
						</div>
						<CodeEntry />
					</div>
				</section>
			</main>

			<footer className="border-t border-slate-800">
				<div className="mx-auto flex max-w-6xl flex-col gap-4 px-5 py-8 text-sm text-slate-400 sm:flex-row sm:items-center sm:justify-between sm:px-8">
					<p>Canvas Notes, a shared sticky-note board for classrooms.</p>
					<nav aria-label="Footer" className="flex gap-5">
						<Link to="/join" className="hover:text-slate-200">
							Join a session
						</Link>
						<Link to="/login" className="hover:text-slate-200">
							Log in
						</Link>
						<Link to="/signup" className="hover:text-slate-200">
							Sign up
						</Link>
					</nav>
				</div>
			</footer>
		</div>
	);
}

function LandingNav({ signedIn }: { signedIn: boolean }) {
	return (
		<header className="mx-auto flex h-20 max-w-6xl items-center justify-between px-5 sm:px-8">
			<Link
				to="/"
				className="flex items-center gap-2.5"
				aria-label="Canvas Notes home"
			>
				<span
					aria-hidden="true"
					className="h-6 w-6 -rotate-6 rounded-[4px] bg-amber-300 shadow-[2px_2px_0_0_rgba(251,191,36,0.35)]"
				/>
				<span className="font-display text-xl font-bold tracking-tight">
					Canvas Notes
				</span>
			</Link>
			<nav aria-label="Main" className="flex items-center gap-1 sm:gap-2">
				<Link
					to="/join"
					className="hidden rounded-lg px-3 py-2 text-sm text-slate-300 hover:text-white sm:inline-flex"
				>
					Join a session
				</Link>
				{signedIn ? (
					<Link
						to="/boards"
						className="inline-flex rounded-lg bg-slate-800 px-4 py-2 text-sm font-medium text-slate-100 hover:bg-slate-700"
					>
						Your boards
					</Link>
				) : (
					<>
						<Link
							to="/login"
							className="rounded-lg px-3 py-2 text-sm text-slate-300 hover:text-white"
						>
							Log in
						</Link>
						<Link
							to="/signup"
							className="inline-flex rounded-lg bg-slate-800 px-4 py-2 text-sm font-medium text-slate-100 hover:bg-slate-700"
						>
							Sign up
						</Link>
					</>
				)}
			</nav>
		</header>
	);
}

function ProjectorDemo() {
	return (
		<figure
			aria-label="Example of a live session on the projector: a question, a countdown, the join code and student notes"
			className="relative min-w-0"
		>
			<div className="relative aspect-[4/3.9] w-full overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900 shadow-2xl shadow-black/40 sm:aspect-[4/3]">
				<div className="flex items-center justify-between gap-3 border-b border-slate-800 bg-slate-900/90 px-4 py-3">
					<p className="truncate text-sm text-slate-200 sm:text-base">
						What's one thing you'd change about this unit?
					</p>
					<span className="shrink-0 rounded-md bg-slate-800 px-2 py-1 font-semibold text-amber-300 tabular-nums">
						1:42
					</span>
				</div>

				<div className="px-4 pt-4 text-center sm:pt-6">
					<p className="text-xs text-slate-400 sm:text-sm">Join with code</p>
					<p className="font-display mt-1 text-4xl font-extrabold tracking-[0.18em] text-white sm:text-6xl">
						{DEMO_CODE}
					</p>
				</div>

				{DEMO_NOTES.map((note, index) => (
					<div key={note.name} className={`absolute w-[31%] ${note.className}`}>
						<div
							className="animate-note-drop rounded-[4px] p-2 text-slate-900 shadow-lg shadow-black/30 sm:p-3"
							style={{
								backgroundColor: note.color,
								animationDelay: `${600 + index * 450}ms`,
							}}
						>
							<p className="text-[11px] leading-snug font-medium sm:text-sm">
								{note.text}
							</p>
							<p className="mt-1 text-[10px] text-slate-600 sm:text-xs">
								{note.name}
							</p>
						</div>
					</div>
				))}
			</div>
			<figcaption className="mt-3 text-center text-sm text-slate-500">
				What the class sees on the projector while answers come in.
			</figcaption>
		</figure>
	);
}

function CodeEntry() {
	const navigate = useNavigate();
	const inputId = useId();
	const [code, setCode] = useState("");
	const isComplete = code.length === 6;

	const onSubmit = (event: React.FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (!isComplete) return;
		void navigate({ href: `/join?code=${encodeURIComponent(code)}` });
	};

	return (
		<form onSubmit={onSubmit} className="flex flex-col gap-3 sm:flex-row">
			<label htmlFor={inputId} className="sr-only">
				Session code
			</label>
			<input
				id={inputId}
				value={code}
				onChange={(event) =>
					setCode(
						event.target.value
							.toUpperCase()
							.replace(/[^A-Z0-9]/g, "")
							.slice(0, 6),
					)
				}
				placeholder="ABC123"
				autoComplete="off"
				autoCapitalize="characters"
				spellCheck={false}
				inputMode="text"
				className="font-display h-14 min-w-0 flex-1 rounded-xl border-2 border-slate-950/15 bg-white px-4 text-2xl font-bold tracking-[0.2em] text-slate-950 placeholder:text-slate-300 focus:border-slate-950 focus:outline-none"
			/>
			<button
				type="submit"
				disabled={!isComplete}
				className="h-14 rounded-xl bg-slate-950 px-7 font-semibold text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
			>
				Join
			</button>
		</form>
	);
}
