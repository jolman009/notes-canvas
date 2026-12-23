import { Link } from "@tanstack/react-router";
import { LayoutDashboard, LogOut, Settings } from "lucide-react";

type BoardHeaderActionsProps = {
	realtimeStatus: "unconfigured" | "connecting" | "connected" | "error";
	presenceCount: number;
	activeEditorCount?: number;
	onSettingsOpen: () => void;
	onLogout: () => void;
	hasActiveSession?: boolean;
};

export default function BoardHeaderActions({
	realtimeStatus,
	presenceCount,
	activeEditorCount = 0,
	onSettingsOpen,
	onLogout,
	hasActiveSession = false,
}: BoardHeaderActionsProps) {
	const statusDotColor =
		realtimeStatus === "connected"
			? "bg-emerald-400"
			: realtimeStatus === "connecting"
				? "bg-marigold-400"
				: realtimeStatus === "error"
					? "bg-rose-400"
					: "bg-ink-500";

	const statusLabel =
		realtimeStatus === "connected"
			? "Connected"
			: realtimeStatus === "connecting"
				? "Reconnecting"
				: realtimeStatus === "error"
					? "Disconnected"
					: "Offline";

	return (
		<>
			<span
				className="flex items-center gap-1.5 text-xs text-ink-400"
				title={`Realtime status: ${statusLabel}${presenceCount > 0 ? `, ${presenceCount} online` : ""}`}
			>
				<span
					className={`inline-block w-2 h-2 rounded-full ${statusDotColor}`}
					aria-hidden="true"
				/>
				{presenceCount > 0 ? `${presenceCount} online` : null}
				{activeEditorCount > 0 ? (
					<span className="text-marigold-300">
						({activeEditorCount} editing)
					</span>
				) : null}
			</span>
			{hasActiveSession ? (
				<span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-full bg-marigold-500/20 border border-marigold-500/40 text-xs font-bold text-marigold-300 uppercase tracking-wider">
					<span className="relative flex h-2 w-2">
						<span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-marigold-400 opacity-75" />
						<span className="relative inline-flex h-2 w-2 rounded-full bg-marigold-400" />
					</span>
					Live
				</span>
			) : null}
			<button
				type="button"
				onClick={onSettingsOpen}
				aria-label="Board settings"
				className="inline-flex items-center gap-1.5 min-h-[44px] px-3 py-2 rounded-lg border border-ink-600 text-ink-200 text-sm font-medium hover:bg-ink-800 transition-colors"
			>
				<Settings className="w-4 h-4" />
				<span className="hidden sm:inline">Settings</span>
			</button>
			<Link
				to="/boards"
				aria-label="Go to boards list"
				className="inline-flex items-center gap-1.5 min-h-[44px] px-3 py-2 rounded-lg border border-ink-600 text-ink-200 text-sm font-medium hover:bg-ink-800 transition-colors"
			>
				<LayoutDashboard className="w-4 h-4 sm:hidden" />
				<span className="hidden sm:inline">Boards</span>
			</Link>
			<button
				type="button"
				onClick={onLogout}
				aria-label="Log out"
				className="inline-flex items-center gap-1.5 min-h-[44px] px-3 py-2 rounded-lg border border-ink-600 text-ink-200 text-sm font-medium hover:bg-ink-800 transition-colors"
			>
				<LogOut className="w-4 h-4 sm:hidden" />
				<span className="hidden sm:inline">Log out</span>
			</button>
		</>
	);
}
