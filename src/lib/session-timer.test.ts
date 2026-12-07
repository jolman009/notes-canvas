import { describe, expect, it } from "vitest";
import { formatCountdown, getTimerState } from "@/lib/session-timer";

const NOW = new Date("2026-12-07T12:00:00Z").getTime();
const at = (offsetMs: number) => new Date(NOW + offsetMs).toISOString();

describe("formatCountdown", () => {
	it("formats minutes and seconds", () => {
		expect(formatCountdown(125_000)).toBe("2:05");
		expect(formatCountdown(600_000)).toBe("10:00");
		expect(formatCountdown(59_000)).toBe("0:59");
	});

	it("rounds up so it never shows 0:00 while time is left", () => {
		expect(formatCountdown(400)).toBe("0:01");
		expect(formatCountdown(0)).toBe("0:00");
		expect(formatCountdown(-5000)).toBe("0:00");
	});
});

describe("getTimerState", () => {
	it("is none without an end time or with a bad one", () => {
		expect(getTimerState(null, NOW)).toEqual({ status: "none" });
		expect(getTimerState("", NOW)).toEqual({ status: "none" });
		expect(getTimerState("not a date", NOW)).toEqual({ status: "none" });
	});

	it("is running while the end time is ahead", () => {
		expect(getTimerState(at(90_000), NOW)).toEqual({
			status: "running",
			remainingMs: 90_000,
			label: "1:30",
		});
	});

	it("is done right after the end, then disappears after 10 minutes", () => {
		expect(getTimerState(at(0), NOW)).toEqual({ status: "done" });
		expect(getTimerState(at(-60_000), NOW)).toEqual({ status: "done" });
		expect(getTimerState(at(-11 * 60_000), NOW)).toEqual({ status: "none" });
	});
});
