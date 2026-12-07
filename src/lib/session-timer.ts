export const TIMER_PRESET_MINUTES = [1, 2, 5, 10] as const;

/** How long "Time's up" stays on screen if the host does not clear it. */
const DONE_VISIBLE_MS = 10 * 60 * 1000;

export type TimerState =
	| { status: "none" }
	| { status: "running"; remainingMs: number; label: string }
	| { status: "done" };

/** 125000 -> "2:05". Rounds up so the display never shows 0:00 while time is left. */
export function formatCountdown(remainingMs: number): string {
	const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
	const minutes = Math.floor(totalSeconds / 60);
	const seconds = totalSeconds % 60;
	return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

export function getTimerState(
	timerEndsAt: string | null | undefined,
	now: number = Date.now(),
): TimerState {
	if (!timerEndsAt) {
		return { status: "none" };
	}
	const endsAt = new Date(timerEndsAt).getTime();
	if (Number.isNaN(endsAt)) {
		return { status: "none" };
	}
	const remainingMs = endsAt - now;
	if (remainingMs > 0) {
		return {
			status: "running",
			remainingMs,
			label: formatCountdown(remainingMs),
		};
	}
	if (remainingMs > -DONE_VISIBLE_MS) {
		return { status: "done" };
	}
	return { status: "none" };
}
