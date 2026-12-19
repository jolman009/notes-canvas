/**
 * A small Markdown reader and a few editing helpers for note bodies.
 *
 * A note body is still stored as one plain string. This file only decides how
 * that string is *shown* (bold, lists, checkboxes and so on) and helps the
 * editor insert the right characters. Nothing here produces HTML: the parser
 * returns plain data, and NoteBody.tsx turns that data into React elements.
 * That keeps guest-written notes from ever injecting markup into the page.
 *
 * Supported:
 *   # Heading, ## Heading, ### Heading
 *   - bullet        1. numbered        - [ ] to-do        - [x] done
 *   > quote
 *   **bold**  *italic*  _italic_  ~~strike~~  `code`
 *   [label](https://example.com) and bare https:// links
 */

export type InlineNode =
	| { type: "text"; text: string }
	| { type: "code"; text: string }
	| { type: "bold"; children: InlineNode[] }
	| { type: "italic"; children: InlineNode[] }
	| { type: "strike"; children: InlineNode[] }
	| { type: "link"; href: string; children: InlineNode[] };

export type ListItem = {
	children: InlineNode[];
	/** Set for "- [ ]" items. `index` counts to-dos from the top of the note. */
	task: { checked: boolean; index: number } | null;
};

export type BlockNode =
	| { type: "heading"; level: 1 | 2 | 3; children: InlineNode[] }
	| { type: "paragraph"; lines: InlineNode[][] }
	| { type: "quote"; lines: InlineNode[][] }
	| { type: "list"; ordered: boolean; start: number; items: ListItem[] };

const HEADING = /^(#{1,3})\s+(.+)$/;
const TASK = /^\s*[-*]\s+\[([ xX])\]\s+(.*)$/;
const BULLET = /^\s*[-*•]\s+(.*)$/;
const ORDERED = /^\s*(\d{1,3})[.)]\s+(.*)$/;
const QUOTE = /^>\s?(.*)$/;

/**
 * One pattern that finds the next piece of inline formatting. The groups are,
 * in order: code, bold, strike, star italic, underscore italic (with the
 * character before it), [label](url), bare url.
 */
const INLINE = new RegExp(
	[
		"`([^`]+)`",
		"\\*\\*(\\S(?:.*?\\S)?)\\*\\*",
		"~~(\\S(?:.*?\\S)?)~~",
		"\\*(\\S(?:.*?\\S)?)\\*",
		"(^|[^A-Za-z0-9_])_(\\S(?:.*?\\S)?)_(?![A-Za-z0-9_])",
		"\\[([^\\]]+)\\]\\(([^)\\s]+)\\)",
		"(https?:\\/\\/[^\\s<>]+)",
	].join("|"),
);

/** Only web and email links are turned into real links. */
export function toSafeHref(raw: string): string | null {
	const value = raw.trim();
	if (/^https?:\/\/\S+$/i.test(value) || /^mailto:\S+$/i.test(value)) {
		return value;
	}
	return null;
}

function pushText(nodes: InlineNode[], text: string) {
	if (!text) {
		return;
	}
	const last = nodes[nodes.length - 1];
	if (last && last.type === "text") {
		last.text += text;
	} else {
		nodes.push({ type: "text", text });
	}
}

export function parseInline(input: string, depth = 0): InlineNode[] {
	const nodes: InlineNode[] = [];
	let rest = input;
	// The depth limit stops a strange, deeply nested note from looping forever.
	while (rest && depth < 6) {
		const match = INLINE.exec(rest);
		if (!match) {
			break;
		}
		pushText(nodes, rest.slice(0, match.index));
		const [
			whole,
			code,
			bold,
			strike,
			starItalic,
			underscorePrefix,
			underscoreItalic,
			linkLabel,
			linkUrl,
			bareUrl,
		] = match;
		if (code !== undefined) {
			nodes.push({ type: "code", text: code });
		} else if (bold !== undefined) {
			nodes.push({ type: "bold", children: parseInline(bold, depth + 1) });
		} else if (strike !== undefined) {
			nodes.push({ type: "strike", children: parseInline(strike, depth + 1) });
		} else if (starItalic !== undefined) {
			nodes.push({
				type: "italic",
				children: parseInline(starItalic, depth + 1),
			});
		} else if (underscoreItalic !== undefined) {
			pushText(nodes, underscorePrefix ?? "");
			nodes.push({
				type: "italic",
				children: parseInline(underscoreItalic, depth + 1),
			});
		} else if (linkLabel !== undefined && linkUrl !== undefined) {
			const href = toSafeHref(linkUrl);
			if (href) {
				nodes.push({
					type: "link",
					href,
					children: parseInline(linkLabel, depth + 1),
				});
			} else {
				pushText(nodes, whole);
			}
		} else if (bareUrl !== undefined) {
			// Keep a full stop or bracket at the end of a sentence out of the link.
			const url = bareUrl.replace(/[.,!?;:)\]]+$/, "");
			nodes.push({
				type: "link",
				href: url,
				children: [{ type: "text", text: url }],
			});
			pushText(nodes, bareUrl.slice(url.length));
		}
		rest = rest.slice(match.index + whole.length);
	}
	pushText(nodes, rest);
	return nodes;
}

export function parseMarkdown(source: string): BlockNode[] {
	const blocks: BlockNode[] = [];
	let taskIndex = 0;
	const lines = source.replace(/\r\n?/g, "\n").split("\n");

	for (const line of lines) {
		const last = blocks[blocks.length - 1];
		if (!line.trim()) {
			// A blank line ends the current paragraph, list or quote.
			if (last && last.type !== "heading") {
				blocks.push({ type: "paragraph", lines: [] });
			}
			continue;
		}

		const heading = HEADING.exec(line);
		if (heading) {
			blocks.push({
				type: "heading",
				level: heading[1].length as 1 | 2 | 3,
				children: parseInline(heading[2].trim()),
			});
			continue;
		}

		const task = TASK.exec(line);
		const bullet = task ? null : BULLET.exec(line);
		const ordered = task || bullet ? null : ORDERED.exec(line);
		if (task || bullet || ordered) {
			const isOrdered = Boolean(ordered);
			const item: ListItem = task
				? {
						children: parseInline(task[2]),
						task: {
							checked: task[1].toLowerCase() === "x",
							index: taskIndex++,
						},
					}
				: {
						children: parseInline(
							(bullet ?? ordered)?.[isOrdered ? 2 : 1] ?? "",
						),
						task: null,
					};
			if (last && last.type === "list" && last.ordered === isOrdered) {
				last.items.push(item);
			} else {
				blocks.push({
					type: "list",
					ordered: isOrdered,
					start: ordered ? Number(ordered[1]) : 1,
					items: [item],
				});
			}
			continue;
		}

		const quote = QUOTE.exec(line);
		if (quote) {
			if (last && last.type === "quote") {
				last.lines.push(parseInline(quote[1]));
			} else {
				blocks.push({ type: "quote", lines: [parseInline(quote[1])] });
			}
			continue;
		}

		if (last && last.type === "paragraph") {
			last.lines.push(parseInline(line));
		} else {
			blocks.push({ type: "paragraph", lines: [parseInline(line)] });
		}
	}

	return blocks.filter(
		(block) => block.type !== "paragraph" || block.lines.length > 0,
	);
}

/** Ticks or unticks the to-do with this index and returns the new body. */
export function toggleTask(source: string, index: number): string {
	let seen = 0;
	return source
		.split("\n")
		.map((line) => {
			const match = /^(\s*[-*]\s+\[)([ xX])(\]\s+.*)$/.exec(line);
			if (!match) {
				return line;
			}
			if (seen++ !== index) {
				return line;
			}
			return `${match[1]}${match[2] === " " ? "x" : " "}${match[3]}`;
		})
		.join("\n");
}

// ---------------------------------------------------------------------------
// Editing helpers used by the formatting buttons above the note text box.
// They are plain functions (text + selection in, text + selection out) so they
// can be tested without a browser.
// ---------------------------------------------------------------------------

export type FormatKind =
	| "bold"
	| "italic"
	| "strike"
	| "heading"
	| "bullet"
	| "ordered"
	| "task";

export type TextEdit = {
	value: string;
	selectionStart: number;
	selectionEnd: number;
};

const WRAPPERS: Record<"bold" | "italic" | "strike", string> = {
	bold: "**",
	italic: "*",
	strike: "~~",
};

const ANY_LINE_PREFIX =
	/^(\s*)(?:#{1,3}\s+|[-*•]\s+\[[ xX]\]\s+|[-*•]\s+|\d{1,3}[.)]\s+)/;

const LINE_PREFIX_TEST: Record<
	"heading" | "bullet" | "ordered" | "task",
	RegExp
> = {
	heading: /^\s*#{1,3}\s+/,
	bullet: /^\s*[-*•]\s+(?!\[[ xX]\]\s)/,
	ordered: /^\s*\d{1,3}[.)]\s+/,
	task: /^\s*[-*]\s+\[[ xX]\]\s+/,
};

function wrapSelection(edit: TextEdit, marker: string): TextEdit {
	const { value, selectionStart: start, selectionEnd: end } = edit;
	const size = marker.length;
	const selected = value.slice(start, end);

	// Already wrapped, with the markers just outside the selection: unwrap.
	if (
		value.slice(start - size, start) === marker &&
		value.slice(end, end + size) === marker
	) {
		return {
			value: value.slice(0, start - size) + selected + value.slice(end + size),
			selectionStart: start - size,
			selectionEnd: end - size,
		};
	}
	// Already wrapped, with the markers inside the selection: unwrap.
	if (
		selected.length >= size * 2 &&
		selected.startsWith(marker) &&
		selected.endsWith(marker)
	) {
		const inner = selected.slice(size, selected.length - size);
		return {
			value: value.slice(0, start) + inner + value.slice(end),
			selectionStart: start,
			selectionEnd: start + inner.length,
		};
	}
	return {
		value:
			value.slice(0, start) + marker + selected + marker + value.slice(end),
		selectionStart: start + size,
		selectionEnd: end + size,
	};
}

function prefixLines(
	edit: TextEdit,
	kind: "heading" | "bullet" | "ordered" | "task",
): TextEdit {
	const { value, selectionStart, selectionEnd } = edit;
	const blockStart = value.lastIndexOf("\n", selectionStart - 1) + 1;
	const nextBreak = value.indexOf("\n", selectionEnd);
	const blockEnd = nextBreak === -1 ? value.length : nextBreak;
	const lines = value.slice(blockStart, blockEnd).split("\n");
	const test = LINE_PREFIX_TEST[kind];
	// Pressing the same button twice takes the formatting off again.
	const removing = lines.every((line) => !line.trim() || test.test(line));

	const changed = lines.map((line, position) => {
		const indent = /^\s*/.exec(line)?.[0] ?? "";
		const bare = line.replace(ANY_LINE_PREFIX, "$1").slice(indent.length);
		if (removing) {
			return indent + bare;
		}
		if (kind === "heading") {
			return `${indent}## ${bare}`;
		}
		if (kind === "ordered") {
			return `${indent}${position + 1}. ${bare}`;
		}
		return `${indent}${kind === "task" ? "- [ ] " : "- "}${bare}`;
	});

	const block = changed.join("\n");
	const single = lines.length === 1;
	return {
		value: value.slice(0, blockStart) + block + value.slice(blockEnd),
		// One line: put the cursor at the end of it. Several: keep them selected.
		selectionStart: single ? blockStart + block.length : blockStart,
		selectionEnd: blockStart + block.length,
	};
}

export function applyFormat(edit: TextEdit, kind: FormatKind): TextEdit {
	if (kind === "bold" || kind === "italic" || kind === "strike") {
		return wrapSelection(edit, WRAPPERS[kind]);
	}
	return prefixLines(edit, kind);
}

/**
 * Called when Enter is pressed. Inside a list it starts the next item for you
 * ("- ", "- [ ] " or the next number). On an empty item it ends the list
 * instead. Returns null when the cursor is not in a list, so the browser
 * handles Enter as usual.
 */
export function continueList(edit: TextEdit): TextEdit | null {
	const { value, selectionStart, selectionEnd } = edit;
	if (selectionStart !== selectionEnd) {
		return null;
	}
	const lineStart = value.lastIndexOf("\n", selectionStart - 1) + 1;
	const line = value.slice(lineStart, selectionStart);
	const match =
		/^(\s*)(?:([-*•])\s+(\[[ xX]\]\s+)?|(\d{1,3})([.)])\s+)(.*)$/.exec(line);
	if (!match) {
		return null;
	}
	const [, indent, bullet, taskBox, number, numberMark, content] = match;

	if (!content.trim()) {
		// Enter on an empty item: remove the marker and leave the list.
		const next = value.slice(0, lineStart) + value.slice(selectionStart);
		return { value: next, selectionStart: lineStart, selectionEnd: lineStart };
	}

	const marker = bullet
		? `${bullet} ${taskBox ? "[ ] " : ""}`
		: `${Number(number) + 1}${numberMark} `;
	const insert = `\n${indent}${marker}`;
	const caret = selectionStart + insert.length;
	return {
		value: value.slice(0, selectionStart) + insert + value.slice(selectionEnd),
		selectionStart: caret,
		selectionEnd: caret,
	};
}
