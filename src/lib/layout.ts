import { NOTE_COLORS, type Note } from "@/lib/notes";

export type TidyMode = "grid" | "color" | "tag";

export const TIDY_MODE_LABELS: Record<TidyMode, string> = {
	grid: "Tidy into a grid",
	color: "Group by color",
	tag: "Group by tag",
};

const ORIGIN = 40;
const GAP = 24;

/**
 * Reading order: top to bottom, then left to right. Notes whose tops are
 * within half a note of each other count as the same row.
 */
export function sortNotesInReadingOrder(notes: Note[]): Note[] {
	const ROW_TOLERANCE = 110;
	return [...notes].sort((a, b) => {
		if (Math.abs(a.y - b.y) > ROW_TOLERANCE) {
			return a.y - b.y;
		}
		if (a.x !== b.x) {
			return a.x - b.x;
		}
		return a.y - b.y;
	});
}

/**
 * Returns the notes with new x/y positions so none overlap. Sizes, text and
 * the order of the array (which controls stacking) are left alone.
 *
 * - "grid": rows of notes, roughly as wide as it is tall, in reading order.
 * - "color": one column per color.
 * - "tag": one column per tag (notes without a tag go last).
 */
export function tidyNotes(notes: Note[], mode: TidyMode): Note[] {
	if (notes.length === 0) {
		return notes;
	}
	const positions =
		mode === "grid" ? layoutGrid(notes) : layoutColumns(notes, mode);
	return notes.map((note) => {
		const next = positions.get(note.id);
		return next ? { ...note, x: next.x, y: next.y } : note;
	});
}

function layoutGrid(notes: Note[]) {
	const ordered = sortNotesInReadingOrder(notes);
	const columns = Math.ceil(Math.sqrt(ordered.length));
	const positions = new Map<string, { x: number; y: number }>();
	let y = ORIGIN;
	for (let start = 0; start < ordered.length; start += columns) {
		const row = ordered.slice(start, start + columns);
		let x = ORIGIN;
		let rowHeight = 0;
		for (const note of row) {
			positions.set(note.id, { x, y });
			x += note.width + GAP;
			rowHeight = Math.max(rowHeight, note.height);
		}
		y += rowHeight + GAP;
	}
	return positions;
}

function layoutColumns(notes: Note[], mode: "color" | "tag") {
	const ordered = sortNotesInReadingOrder(notes);
	const groups = new Map<string, Note[]>();
	for (const note of ordered) {
		const key = mode === "color" ? note.color : note.tag.trim().toLowerCase();
		const group = groups.get(key);
		if (group) {
			group.push(note);
		} else {
			groups.set(key, [note]);
		}
	}

	const keys = [...groups.keys()].sort((a, b) => {
		if (mode === "color") {
			return NOTE_COLORS.indexOf(a) - NOTE_COLORS.indexOf(b);
		}
		// Untagged notes go in the last column.
		if (a === "") return 1;
		if (b === "") return -1;
		return a.localeCompare(b);
	});

	const positions = new Map<string, { x: number; y: number }>();
	let x = ORIGIN;
	for (const key of keys) {
		const group = groups.get(key) ?? [];
		let y = ORIGIN;
		let columnWidth = 0;
		for (const note of group) {
			positions.set(note.id, { x, y });
			y += note.height + GAP;
			columnWidth = Math.max(columnWidth, note.width);
		}
		x += columnWidth + GAP * 2;
	}
	return positions;
}

/**
 * Puts positions from `previous` back onto `current`. Used to undo a tidy
 * without throwing away edits or new notes made since.
 */
export function restoreNotePositions(current: Note[], previous: Note[]) {
	const previousById = new Map(previous.map((note) => [note.id, note]));
	return current.map((note) => {
		const before = previousById.get(note.id);
		return before ? { ...note, x: before.x, y: before.y } : note;
	});
}
