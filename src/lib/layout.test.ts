import { describe, expect, it } from "vitest";
import { escapeCsvCell, notesToCsv, toExportFileName } from "@/lib/export";
import { restoreNotePositions, tidyNotes } from "@/lib/layout";
import { NOTE_COLORS, type Note } from "@/lib/notes";

function makeNote(id: string, overrides: Partial<Note> = {}): Note {
	return {
		id,
		title: `Note ${id}`,
		body: "",
		tag: "",
		link: "",
		imageDataUrl: "",
		imageFit: "cover",
		imageNaturalWidth: 0,
		imageNaturalHeight: 0,
		reactionEmoji: "",
		x: 0,
		y: 0,
		width: 260,
		height: 220,
		color: NOTE_COLORS[0],
		...overrides,
	};
}

function overlaps(a: Note, b: Note) {
	return (
		a.x < b.x + b.width &&
		b.x < a.x + a.width &&
		a.y < b.y + b.height &&
		b.y < a.y + a.height
	);
}

function expectNoOverlaps(notes: Note[]) {
	for (let i = 0; i < notes.length; i += 1) {
		for (let j = i + 1; j < notes.length; j += 1) {
			expect(overlaps(notes[i], notes[j])).toBe(false);
		}
	}
}

describe("tidyNotes", () => {
	it("spreads a pile of notes into a grid with no overlaps", () => {
		const pile = Array.from({ length: 30 }, (_, index) =>
			makeNote(String(index), {
				x: 100 + (index % 3),
				y: 100,
				width: 180 + (index % 4) * 60,
				height: 150 + (index % 5) * 40,
			}),
		);
		const tidy = tidyNotes(pile, "grid");
		expectNoOverlaps(tidy);
		expect(tidy.map((note) => note.id)).toEqual(pile.map((note) => note.id));
		expect(tidy[0].width).toBe(pile[0].width);
	});

	it("keeps reading order in grid mode", () => {
		const notes = [
			makeNote("bottom", { x: 0, y: 900 }),
			makeNote("top-right", { x: 500, y: 10 }),
			makeNote("top-left", { x: 0, y: 0 }),
		];
		const tidy = tidyNotes(notes, "grid");
		const byId = new Map(tidy.map((note) => [note.id, note]));
		expect(byId.get("top-left")?.x).toBeLessThan(byId.get("top-right")?.x ?? 0);
		expect(byId.get("top-left")?.y).toBe(byId.get("top-right")?.y);
		expect(byId.get("bottom")?.y).toBeGreaterThan(byId.get("top-left")?.y ?? 0);
	});

	it("puts each color in its own column", () => {
		const notes = [
			makeNote("a", { color: NOTE_COLORS[1] }),
			makeNote("b", { color: NOTE_COLORS[0] }),
			makeNote("c", { color: NOTE_COLORS[1] }),
		];
		const tidy = tidyNotes(notes, "color");
		const byId = new Map(tidy.map((note) => [note.id, note]));
		expect(byId.get("a")?.x).toBe(byId.get("c")?.x);
		expect(byId.get("b")?.x).toBeLessThan(byId.get("a")?.x ?? 0);
		expectNoOverlaps(tidy);
	});

	it("groups tags ignoring case and puts untagged notes last", () => {
		const notes = [
			makeNote("none"),
			makeNote("m1", { tag: "Math" }),
			makeNote("m2", { tag: "math " }),
			makeNote("art", { tag: "art" }),
		];
		const tidy = tidyNotes(notes, "tag");
		const byId = new Map(tidy.map((note) => [note.id, note]));
		expect(byId.get("m1")?.x).toBe(byId.get("m2")?.x);
		expect(byId.get("art")?.x).toBeLessThan(byId.get("m1")?.x ?? 0);
		expect(byId.get("none")?.x).toBeGreaterThan(byId.get("m1")?.x ?? 0);
		expectNoOverlaps(tidy);
	});

	it("undo restores positions but keeps later edits and new notes", () => {
		const before = [makeNote("a", { x: 5, y: 7 }), makeNote("b", { x: 9 })];
		const after = [
			...tidyNotes(before, "grid").map((note) =>
				note.id === "a" ? { ...note, title: "Edited" } : note,
			),
			makeNote("new", { x: 400, y: 400 }),
		];
		const restored = restoreNotePositions(after, before);
		expect(restored[0]).toMatchObject({ x: 5, y: 7, title: "Edited" });
		expect(restored[2]).toMatchObject({ id: "new", x: 400, y: 400 });
	});
});

describe("CSV export", () => {
	it("quotes commas, quotes and line breaks", () => {
		expect(escapeCsvCell("plain")).toBe("plain");
		expect(escapeCsvCell('say "hi", ok')).toBe('"say ""hi"", ok"');
		expect(escapeCsvCell("line 1\r\nline 2")).toBe('"line 1\nline 2"');
	});

	it("stops spreadsheet formulas from running", () => {
		expect(escapeCsvCell("=SUM(A1:A9)")).toBe("'=SUM(A1:A9)");
		expect(escapeCsvCell("-5 points")).toBe("'-5 points");
		expect(escapeCsvCell("@home")).toBe("'@home");
	});

	it("writes a header and one row per note in reading order", () => {
		const csv = notesToCsv([
			makeNote("2", { title: "Second", x: 400, y: 0, tag: "b" }),
			makeNote("1", { title: "First", body: "a, b", x: 0, y: 0 }),
		]);
		expect(csv.split("\r\n")).toEqual([
			"Title,Text,Tag,Color,Link,Reaction",
			'First,"a, b",,Warm Yellow,,',
			"Second,,b,Warm Yellow,,",
		]);
	});

	it("builds a safe file name", () => {
		expect(
			toExportFileName(
				"Period 2: Fractions!",
				new Date("2026-12-07T10:00:00Z"),
			),
		).toBe("period-2-fractions-2026-12-07.csv");
		expect(toExportFileName("???", new Date("2026-12-07T10:00:00Z"))).toBe(
			"board-2026-12-07.csv",
		);
	});
});
