import { MessageSquareText, Timer, X } from "lucide-react";
import { useEffect, useState } from "react";
import {
	getTimerState,
	TIMER_PRESET_MINUTES,
	type TimerState,
} from "@/lib/session-timer";

const PROMPT_MAX_LENGTH = 280;

type SessionActivityBarProps = {
	prompt: string;
	timerEndsAt: string | null;
	/** Only the host sees the controls. Everyone sees the prompt and timer. */
	isHost: boolean;
	onSetPrompt?: (prompt: string) => Promise<void> | void;
	onSetTimer?: (durationSeconds: number) => Promise<void> | void;
};

function useTimerState(timerEndsAt: string | null): TimerState {
	const [state, setState] = useState<TimerState>(() =>
		getTimerState(timerEndsAt),
	);
	useEffect(() => {
		setState(getTimerState(timerEndsAt));
		if (!timerEndsAt) {
			return;
		}
		const interval = setInterval(() => {
			setState(getTimerState(timerEndsAt));
		}, 250);
		return () => clearInterval(interval);
	}, [timerEndsAt]);
	return state;
}

/**
 * The question and countdown for a live session. Shown to everyone on the
 * board; the host also gets a small form to change them.
 */
export default function SessionActivityBar({
	prompt,
	timerEndsAt,
	isHost,
	onSetPrompt,
	onSetTimer,
}: SessionActivityBarProps) {
	const timer = useTimerState(timerEndsAt);
	const [draft, setDraft] = useState(prompt);
	const [isSaving, setIsSaving] = useState(false);

	// Keep the host's text box in step when the prompt changes elsewhere.
	useEffect(() => {
		setDraft(prompt);
	}, [prompt]);

	const hasPrompt = prompt.trim().length > 0;
	const hasTimer = timer.status !== "none";

	if (!isHost && !hasPrompt && !hasTimer) {
		return null;
	}

	const run = async (action: () => Promise<void> | void) => {
		setIsSaving(true);
		try {
			await action();
		} finally {
			setIsSaving(false);
		}
	};

	const smallButton =
		"inline-flex items-center justify-center min-h-[36px] rounded-lg border border-slate-600 px-3 text-sm text-slate-200 hover:bg-slate-800 disabled:opacity-50";

	return (
		<div className="rounded-xl border border-sky-500/30 bg-sky-500/10 px-4 py-3 flex flex-col gap-3">
			{hasPrompt || hasTimer ? (
				<div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
					{hasPrompt ? (
						<p
							className="flex-1 min-w-[12rem] text-xl md:text-2xl font-semibold text-white break-words"
							aria-live="polite"
						>
							{prompt}
						</p>
					) : (
						<span className="flex-1" />
					)}
					{timer.status === "running" ? (
						<p
							className={`inline-flex items-center gap-2 font-mono text-3xl md:text-4xl font-bold tabular-nums ${
								timer.remainingMs <= 10_000 ? "text-rose-300" : "text-sky-200"
							}`}
							role="timer"
							aria-label={`Time left: ${timer.label}`}
						>
							<Timer className="w-6 h-6" aria-hidden="true" />
							{timer.label}
						</p>
					) : null}
					{timer.status === "done" ? (
						<output className="inline-flex items-center gap-2 text-2xl md:text-3xl font-bold text-rose-300">
							<Timer className="w-6 h-6" aria-hidden="true" />
							Time's up
						</output>
					) : null}
				</div>
			) : null}

			{isHost ? (
				<div className="flex flex-col gap-2 lg:flex-row lg:items-center">
					<form
						className="flex flex-1 items-center gap-2"
						onSubmit={(event) => {
							event.preventDefault();
							void run(() => onSetPrompt?.(draft.trim()));
						}}
					>
						<label className="relative flex-1">
							<MessageSquareText
								className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"
								aria-hidden="true"
							/>
							<input
								value={draft}
								onChange={(event) => setDraft(event.target.value)}
								maxLength={PROMPT_MAX_LENGTH}
								placeholder="Type a question for the room..."
								aria-label="Question for the room"
								className="w-full h-9 pl-9 pr-3 rounded-lg bg-slate-950 border border-slate-700 text-sm outline-none focus:border-slate-500"
							/>
						</label>
						<button
							type="submit"
							disabled={isSaving || draft.trim() === prompt.trim()}
							className={smallButton}
						>
							{hasPrompt ? "Update" : "Show"}
						</button>
						{hasPrompt ? (
							<button
								type="button"
								disabled={isSaving}
								onClick={() => void run(() => onSetPrompt?.(""))}
								aria-label="Clear the question"
								className={smallButton}
							>
								<X className="w-4 h-4" />
							</button>
						) : null}
					</form>
					<fieldset className="flex flex-wrap items-center gap-2">
						<legend className="sr-only">Countdown timer</legend>
						<span className="text-xs text-slate-400" aria-hidden="true">
							Timer
						</span>
						{TIMER_PRESET_MINUTES.map((minutes) => (
							<button
								key={minutes}
								type="button"
								disabled={isSaving}
								onClick={() => void run(() => onSetTimer?.(minutes * 60))}
								aria-label={`Start a ${minutes} minute timer`}
								className={smallButton}
							>
								{minutes} min
							</button>
						))}
						{hasTimer ? (
							<button
								type="button"
								disabled={isSaving}
								onClick={() => void run(() => onSetTimer?.(0))}
								className={smallButton}
							>
								{timer.status === "done" ? "Clear" : "Stop"}
							</button>
						) : null}
					</fieldset>
				</div>
			) : null}
		</div>
	);
}
