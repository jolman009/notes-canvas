import { describe, expect, it } from "vitest";
import {
	applyFormat,
	continueList,
	parseInline,
	parseMarkdown,
	toggleTask,
	toSafeHref,
} from "@/lib/markdown";

const select = (value: string, start: number, end = start) => ({
	value,
	selectionStart: start,
	selectionEnd: end,
});

describe("parseMarkdown", () => {
	it("keeps an old plain-text note as one paragraph with its line breaks", () => {
		expect(parseMarkdown("Drag and resize notes.\nSecond line")).toEqual([
			{
				type: "paragraph",
				lines: [
					[{ type: "text", text: "Drag and resize notes." }],
					[{ type: "text", text: "Second line" }],
				],
			},
		]);
	});

	it("reads headings, bullets, numbers and quotes", () => {
		const blocks = parseMarkdown(
			"# Title\n- one\n- two\n\n3. three\n4. four\n> said",
		);
		expect(blocks.map((block) => block.type)).toEqual([
			"heading",
			"list",
			"list",
			"quote",
		]);
		expect(blocks[1]).toMatchObject({ ordered: false });
		expect(blocks[2]).toMatchObject({ ordered: true, start: 3 });
	});

	it("numbers to-dos from the top of the note", () => {
		const blocks = parseMarkdown("- [ ] a\n- [x] b\n\ntext\n\n- [ ] c");
		const tasks = blocks.flatMap((block) =>
			block.type === "list" ? block.items.map((item) => item.task) : [],
		);
		expect(tasks).toEqual([
			{ checked: false, index: 0 },
			{ checked: true, index: 1 },
			{ checked: false, index: 2 },
		]);
	});

	it("does not treat a hashtag or a minus number as formatting", () => {
		expect(parseMarkdown("#homework")[0].type).toBe("paragraph");
		expect(parseMarkdown("-5 degrees")[0].type).toBe("paragraph");
	});
});

describe("parseInline", () => {
	it("reads bold, italic, strike and code", () => {
		expect(parseInline("a **b** *c* _d_ ~~e~~ `f`")).toEqual([
			{ type: "text", text: "a " },
			{ type: "bold", children: [{ type: "text", text: "b" }] },
			{ type: "text", text: " " },
			{ type: "italic", children: [{ type: "text", text: "c" }] },
			{ type: "text", text: " " },
			{ type: "italic", children: [{ type: "text", text: "d" }] },
			{ type: "text", text: " " },
			{ type: "strike", children: [{ type: "text", text: "e" }] },
			{ type: "text", text: " " },
			{ type: "code", text: "f" },
		]);
	});

	it("leaves maths and snake_case alone", () => {
		expect(parseInline("2 * 3 * 4 and my_file_name")).toEqual([
			{ type: "text", text: "2 * 3 * 4 and my_file_name" },
		]);
	});

	it("links web addresses and keeps the full stop outside", () => {
		expect(parseInline("see https://example.com/a_b.")).toEqual([
			{ type: "text", text: "see " },
			{
				type: "link",
				href: "https://example.com/a_b",
				children: [{ type: "text", text: "https://example.com/a_b" }],
			},
			{ type: "text", text: "." },
		]);
	});

	it("refuses script links", () => {
		expect(toSafeHref("javascript:alert(1)")).toBeNull();
		expect(parseInline("[x](javascript:alert(1))")).toEqual([
			{ type: "text", text: "[x](javascript:alert(1))" },
		]);
	});
});

describe("toggleTask", () => {
	it("ticks and unticks only the chosen to-do", () => {
		const body = "- [ ] a\nnot a task\n- [x] b";
		expect(toggleTask(body, 0)).toBe("- [x] a\nnot a task\n- [x] b");
		expect(toggleTask(body, 1)).toBe("- [ ] a\nnot a task\n- [ ] b");
		expect(toggleTask(body, 5)).toBe(body);
	});
});

describe("applyFormat", () => {
	it("wraps the selection in bold and unwraps it again", () => {
		const bold = applyFormat(select("say hello now", 4, 9), "bold");
		expect(bold).toEqual(select("say **hello** now", 6, 11));
		expect(applyFormat(bold, "bold")).toEqual(select("say hello now", 4, 9));
	});

	it("turns the selected lines into a list and back", () => {
		const list = applyFormat(select("one\ntwo", 0, 7), "bullet");
		expect(list.value).toBe("- one\n- two");
		expect(applyFormat(list, "bullet").value).toBe("one\ntwo");
	});

	it("swaps one kind of list for another", () => {
		expect(applyFormat(select("- one\n- two", 0, 11), "ordered").value).toBe(
			"1. one\n2. two",
		);
		expect(applyFormat(select("1. one", 3), "task").value).toBe("- [ ] one");
	});
});

describe("continueList", () => {
	it("starts the next bullet, to-do or number", () => {
		expect(continueList(select("- one", 5))?.value).toBe("- one\n- ");
		expect(continueList(select("- [x] one", 9))?.value).toBe(
			"- [x] one\n- [ ] ",
		);
		expect(continueList(select("2. two", 6))?.value).toBe("2. two\n3. ");
	});

	it("ends the list on an empty item", () => {
		expect(continueList(select("- one\n- ", 8))).toEqual(select("- one\n", 6));
	});

	it("does nothing outside a list", () => {
		expect(continueList(select("plain", 5))).toBeNull();
	});
});
