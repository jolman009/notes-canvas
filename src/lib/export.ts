import { sortNotesInReadingOrder } from "@/lib/layout";
import { NOTE_COLOR_LABELS, type Note } from "@/lib/notes";

const CSV_HEADERS = ["Title", "Text", "Tag", "Color", "Link", "Reaction"];

/**
 * Makes one cell safe for a CSV file:
 * - Cells starting with = + - @ get a leading apostrophe so Excel and Google
 *   Sheets show them as text and never run them as formulas. Notes can be
 *   written by anonymous guests, so this matters.
 * - Cells containing commas, quotes or line breaks are wrapped in quotes.
 */
export function escapeCsvCell(value: string): string {
	let cell = value.replace(/\r\n?/g, "\n");
	if (/^[=+\-@\t]/.test(cell)) {
		cell = `'${cell}`;
	}
	if (/[",\n]/.test(cell)) {
		return `"${cell.replace(/"/g, '""')}"`;
	}
	return cell;
}

/** One row per note, in reading order (top to bottom, left to right). */
export function notesToCsv(notes: Note[]): string {
	const rows = sortNotesInReadingOrder(notes).map((note) => [
		note.title,
		note.body,
		note.tag,
		NOTE_COLOR_LABELS[note.color] || note.color,
		note.link,
		note.reactionEmoji,
	]);
	return [CSV_HEADERS, ...rows]
		.map((row) => row.map(escapeCsvCell).join(","))
		.join("\r\n");
}

/** Turns a board title into a safe file name, e.g. "Period 2: Fractions" -> "period-2-fractions". */
export function toExportFileName(title: string, date = new Date()): string {
	const slug = title
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "")
		.slice(0, 60);
	const day = date.toISOString().slice(0, 10);
	return `${slug || "board"}-${day}.csv`;
}

/** Starts a file download in the browser. */
export function downloadCsv(fileName: string, csv: string) {
	// The BOM at the start makes Excel read accents and emoji correctly.
	const blob = new Blob(["﻿", csv], { type: "text/csv;charset=utf-8" });
	const url = URL.createObjectURL(blob);
	const anchor = document.createElement("a");
	anchor.href = url;
	anchor.download = fileName;
	document.body.appendChild(anchor);
	anchor.click();
	anchor.remove();
	URL.revokeObjectURL(url);
}
