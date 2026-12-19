import { type ReactNode, useMemo } from "react";
import { type InlineNode, parseMarkdown } from "@/lib/markdown";

type NoteBodyProps = {
	body: string;
	className?: string;
	/** When given, to-do checkboxes can be ticked straight on the note. */
	onToggleTask?: (taskIndex: number) => void;
};

function renderInline(nodes: InlineNode[], keyPrefix: string): ReactNode[] {
	return nodes.map((node, index) => {
		const key = `${keyPrefix}-${index}`;
		switch (node.type) {
			case "text":
				return node.text;
			case "code":
				return (
					<code
						key={key}
						className="rounded bg-black/10 px-1 font-mono text-[0.92em]"
					>
						{node.text}
					</code>
				);
			case "bold":
				return (
					<strong key={key} className="font-bold">
						{renderInline(node.children, key)}
					</strong>
				);
			case "italic":
				return <em key={key}>{renderInline(node.children, key)}</em>;
			case "strike":
				return (
					<s key={key} className="opacity-70">
						{renderInline(node.children, key)}
					</s>
				);
			case "link":
				return (
					<a
						key={key}
						href={node.href}
						target="_blank"
						rel="noreferrer noopener"
						className="text-blue-900 underline break-words"
						onPointerDown={(event) => event.stopPropagation()}
					>
						{renderInline(node.children, key)}
					</a>
				);
			default:
				return null;
		}
	});
}

function renderLines(lines: InlineNode[][], keyPrefix: string): ReactNode[] {
	return lines.flatMap((line, index) => {
		const key = `${keyPrefix}-l${index}`;
		const content = renderInline(line, key);
		return index === 0 ? content : [<br key={`${key}-br`} />, ...content];
	});
}

const HEADING_CLASSES = {
	1: "text-[1.25em] font-bold leading-snug",
	2: "text-[1.12em] font-bold leading-snug",
	3: "font-semibold uppercase tracking-wide opacity-80",
} as const;

/**
 * Shows a note body with its formatting. The body is read as Markdown and
 * drawn with React elements only, so nothing a guest types can run as HTML.
 */
export default function NoteBody({
	body,
	className,
	onToggleTask,
}: NoteBodyProps) {
	const blocks = useMemo(() => parseMarkdown(body), [body]);

	return (
		<div className={`flex flex-col gap-1 break-words ${className ?? ""}`}>
			{blocks.map((block, blockIndex) => {
				const key = `b${blockIndex}`;
				if (block.type === "heading") {
					// The note title is an h4, so headings inside the body sit below it.
					const Tag = block.level === 1 ? "h5" : "h6";
					return (
						<Tag key={key} className={HEADING_CLASSES[block.level]}>
							{renderInline(block.children, key)}
						</Tag>
					);
				}
				if (block.type === "quote") {
					return (
						<blockquote
							key={key}
							className="border-l-2 border-black/30 pl-2 italic opacity-85"
						>
							{renderLines(block.lines, key)}
						</blockquote>
					);
				}
				if (block.type === "list") {
					const items = block.items.map((item, itemIndex) => {
						const itemKey = `${key}-i${itemIndex}`;
						if (!item.task) {
							return (
								<li key={itemKey}>{renderInline(item.children, itemKey)}</li>
							);
						}
						const { checked, index } = item.task;
						return (
							<li
								key={itemKey}
								className="-ml-4 flex list-none items-start gap-1.5"
							>
								<input
									type="checkbox"
									checked={checked}
									disabled={!onToggleTask}
									onChange={() => onToggleTask?.(index)}
									onPointerDown={(event) => event.stopPropagation()}
									aria-label={checked ? "Mark as not done" : "Mark as done"}
									className="mt-[0.2em] h-[1.1em] w-[1.1em] shrink-0 accent-slate-800"
								/>
								<span className={checked ? "line-through opacity-60" : ""}>
									{renderInline(item.children, itemKey)}
								</span>
							</li>
						);
					});
					return block.ordered ? (
						<ol key={key} start={block.start} className="list-decimal pl-4">
							{items}
						</ol>
					) : (
						<ul key={key} className="list-disc pl-4">
							{items}
						</ul>
					);
				}
				return <p key={key}>{renderLines(block.lines, key)}</p>;
			})}
		</div>
	);
}
