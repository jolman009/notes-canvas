import { Maximize, Minimize, X } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

type PresenterViewProps = {
	open: boolean;
	code: string;
	participantCount: number;
	remaining: string;
	boardTitle?: string;
	onClose: () => void;
};

/**
 * Full-window "join this session" screen meant for a projector: the join
 * address, the code in very large type, and a QR code that opens the join
 * page with the code already filled in.
 */
export default function PresenterView({
	open,
	code,
	participantCount,
	remaining,
	boardTitle,
	onClose,
}: PresenterViewProps) {
	const containerRef = useRef<HTMLDivElement>(null);
	const closeButtonRef = useRef<HTMLButtonElement>(null);
	const [isFullscreen, setIsFullscreen] = useState(false);

	useEffect(() => {
		if (!open) {
			return;
		}
		closeButtonRef.current?.focus();
		const handleKeyDown = (event: KeyboardEvent) => {
			// In fullscreen the browser uses Escape to leave fullscreen first.
			if (event.key === "Escape" && !document.fullscreenElement) {
				onClose();
			}
		};
		const handleFullscreenChange = () => {
			setIsFullscreen(Boolean(document.fullscreenElement));
		};
		document.addEventListener("keydown", handleKeyDown);
		document.addEventListener("fullscreenchange", handleFullscreenChange);
		return () => {
			document.removeEventListener("keydown", handleKeyDown);
			document.removeEventListener("fullscreenchange", handleFullscreenChange);
			if (document.fullscreenElement) {
				void document.exitFullscreen().catch(() => {});
			}
		};
	}, [open, onClose]);

	if (!open || typeof document === "undefined") {
		return null;
	}

	const origin = window.location.origin;
	const joinUrl = `${origin}/join?code=${encodeURIComponent(code)}`;
	const joinAddress = `${window.location.host}/join`;

	const toggleFullscreen = async () => {
		try {
			if (document.fullscreenElement) {
				await document.exitFullscreen();
			} else {
				await containerRef.current?.requestFullscreen();
			}
		} catch {
			// Fullscreen is not available (for example on iPhone). The view
			// already fills the window, so nothing else to do.
		}
	};

	return createPortal(
		<div
			ref={containerRef}
			role="dialog"
			aria-modal="true"
			aria-label="Join this session"
			className="fixed inset-0 z-50 flex flex-col bg-slate-950 text-slate-100"
		>
			<div className="flex items-center justify-between gap-3 p-4">
				<p className="truncate text-sm text-slate-400">{boardTitle}</p>
				<div className="flex items-center gap-2">
					<button
						type="button"
						onClick={() => void toggleFullscreen()}
						className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-600 px-3 py-2 text-sm text-slate-200 hover:bg-slate-800"
					>
						{isFullscreen ? (
							<Minimize className="h-4 w-4" />
						) : (
							<Maximize className="h-4 w-4" />
						)}
						{isFullscreen ? "Exit full screen" : "Full screen"}
					</button>
					<button
						ref={closeButtonRef}
						type="button"
						onClick={onClose}
						className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-600 px-3 py-2 text-sm text-slate-200 hover:bg-slate-800"
					>
						<X className="h-4 w-4" />
						Back to board
					</button>
				</div>
			</div>

			<div className="flex flex-1 flex-col items-center justify-center gap-8 overflow-y-auto p-6 text-center lg:flex-row lg:gap-16">
				<div className="flex flex-col items-center gap-4">
					<p className="text-2xl text-slate-300 md:text-4xl">
						Go to{" "}
						<span className="font-semibold text-white">{joinAddress}</span>
					</p>
					<p className="text-xl text-slate-400 md:text-2xl">
						and enter this code
					</p>
					<p
						className="font-mono font-bold leading-none tracking-[0.2em] text-amber-300"
						style={{ fontSize: "clamp(3.5rem, 13vw, 12rem)" }}
					>
						{code}
					</p>
				</div>

				<div className="flex flex-col items-center gap-3">
					<div className="rounded-2xl bg-white p-4">
						<QRCodeSVG
							value={joinUrl}
							size={320}
							marginSize={0}
							title="QR code to join this session"
							style={{
								width: "min(60vw, 36vh, 320px)",
								height: "min(60vw, 36vh, 320px)",
							}}
						/>
					</div>
					<p className="text-lg text-slate-400">or scan with a phone camera</p>
				</div>
			</div>

			<p className="p-4 text-center text-lg text-slate-400" aria-live="polite">
				{participantCount} joined
				{remaining ? ` · ${remaining} left` : ""}
			</p>
		</div>,
		document.body,
	);
}
