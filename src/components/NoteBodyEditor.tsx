import {
	Bold,
	Heading2,
	Italic,
	List,
	ListChecks,
	ListOrdered,
	Strikethrough,
} from "lucide-react";
import { useLayoutEffect, useRef } from "react";
import {
	applyFormat,
	continueList,
	type FormatKind,
	type TextEdit,
} from "@/lib/markdown";

type NoteBodyEditorProps = {
	value: string;
	onChange: (value: string) => void;
};

const BUTTONS: Array<{
	kind: FormatKind;
	label: string;
	icon: typeof Bold;
}> = [
	{ kind: "bold", label: "Bold (Ctrl+B)", icon: Bold },
	{ kind: "italic", label: "Italic (Ctrl+I)", icon: Italic },
	{ kind: "strike", label: "Strikethrough", icon: Strikethrough },
	{ kind: "heading", label: "Heading", icon: Heading2 },
	{ kind: "bullet", label: "Bullet list", icon: List },
	{ kind: "ordered", label: "Numbered list", icon: ListOrdered },
	{ kind: "task", label: "Checklist", icon: ListChecks },
];

/**
 * The note text box with a row of formatting buttons. The buttons only insert
 * Markdown characters (for example ** around bold text) into the same plain
 * text that was always stored, so saving and live sync work as before.
 */
export default function NoteBodyEditor({
	value,
	onChange,
}: NoteBodyEditorProps) {
	const textareaRef = useRef<HTMLTextAreaElement>(null);
	// Where the cursor should go once React has put the new text in the box.
	const pendingSelection = useRef<[number, number] | null>(null);

	// biome-ignore lint/correctness/useExhaustiveDependencies: must run again each time the text changes
	useLayoutEffect(() => {
		const textarea = textareaRef.current;
		const selection = pendingSelection.current;
		if (textarea && selection) {
			pendingSelection.current = null;
			textarea.focus();
			textarea.setSelectionRange(selection[0], selection[1]);
		}
	}, [value]);

	const commit = (edit: TextEdit) => {
		pendingSelection.current = [edit.selectionStart, edit.selectionEnd];
		if (edit.value === value) {
			// Nothing to save, so the effect above will not run. Move the cursor now.
			pendingSelection.current = null;
			textareaRef.current?.focus();
			textareaRef.current?.setSelectionRange(
				edit.selectionStart,
				edit.selectionEnd,
			);
			return;
		}
		onChange(edit.value);
	};

	const currentEdit = (): TextEdit | null => {
		const textarea = textareaRef.current;
		if (!textarea) {
			return null;
		}
		return {
			value: textarea.value,
			selectionStart: textarea.selectionStart,
			selectionEnd: textarea.selectionEnd,
		};
	};

	const format = (kind: FormatKind) => {
		const edit = currentEdit();
		if (edit) {
			commit(applyFormat(edit, kind));
		}
	};

	const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
		const withCommand = event.ctrlKey || event.metaKey;
		if (withCommand && !event.altKey && !event.shiftKey) {
			const key = event.key.toLowerCase();
			if (key === "b" || key === "i") {
				event.preventDefault();
				format(key === "b" ? "bold" : "italic");
			}
			return;
		}
		if (
			event.key === "Enter" &&
			!event.shiftKey &&
			!event.altKey &&
			!event.nativeEvent.isComposing
		) {
			const edit = currentEdit();
			const next = edit ? continueList(edit) : null;
			if (next) {
				event.preventDefault();
				commit(next);
			}
		}
	};

	return (
		<div className="flex flex-col rounded-lg border border-slate-700 bg-slate-950 focus-within:border-slate-500">
			<div
				role="toolbar"
				aria-label="Text formatting"
				className="flex flex-wrap items-center gap-0.5 border-b border-slate-800 p-1"
			>
				{BUTTONS.map(({ kind, label, icon: Icon }) => (
					<button
						key={kind}
						type="button"
						title={label}
						aria-label={label}
						// Keeps the text selection while the button is pressed.
						onMouseDown={(event) => event.preventDefault()}
						onClick={() => format(kind)}
						className="flex h-8 w-8 items-center justify-center rounded text-slate-300 hover:bg-slate-800 hover:text-slate-100"
					>
						<Icon className="h-4 w-4" />
					</button>
				))}
			</div>
			<textarea
				ref={textareaRef}
				value={value}
				onChange={(event) => onChange(event.target.value)}
				onKeyDown={handleKeyDown}
				aria-label="Note body"
				className="min-h-32 resize-y rounded-b-lg bg-transparent p-3 text-sm outline-none"
				placeholder="Write your note..."
			/>
		</div>
	);
}
