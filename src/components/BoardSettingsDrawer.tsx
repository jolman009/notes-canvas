import { Copy, X } from "lucide-react";
import { useEffect, useId, useMemo, useState } from "react";
import ConfirmDialog from "@/components/ConfirmDialog";
import { getMetricsSummary } from "@/lib/collab-telemetry";
import { roleBadgeClassName } from "@/lib/notes";

type BoardInviteSummary = {
	id: string;
	token: string;
	role: "editor" | "viewer";
	isReusable: boolean;
	acceptedCount: number;
	lastAcceptedBy: string | null;
	lastAcceptedAt: string | null;
	expiresAt: string;
	revokedAt: string | null;
	createdAt: string;
};

type BoardMemberSummary = {
	userId: string;
	role: "owner" | "editor" | "viewer";
	createdAt: string;
	displayName: string | null;
};

type SessionParticipant = {
	id: string;
	sessionId: string;
	userId: string;
	displayName: string;
	role: "viewer" | "editor";
	isAnonymous: boolean;
	joinedAt: string;
};

type BoardSession = {
	id: string;
	boardId: string;
	hostUserId: string;
	code: string;
	allowAnonymous: boolean;
	defaultRole: "viewer" | "editor";
	expiresAt: string;
	endedAt: string | null;
	createdAt: string;
	prompt?: string;
	timerEndsAt?: string | null;
};

type BoardSettingsDrawerProps = {
	open: boolean;
	onClose: () => void;
	boardId: string;
	boardTitle: string;
	boardTitleDraft: string;
	onBoardTitleDraftChange: (value: string) => void;
	isOwner: boolean;
	canEdit: boolean;
	role: "owner" | "editor" | "viewer";
	// Members
	members: BoardMemberSummary[];
	currentUserId: string;
	onRenameBoard: () => void;
	isRenamingBoard: boolean;
	onDeleteBoard: () => void;
	isDeletingBoard: boolean;
	onLeaveBoard: () => void;
	isLeavingBoard: boolean;
	onUpdateMemberRole: (userId: string, role: "editor" | "viewer") => void;
	onRemoveMember: (userId: string) => void;
	onTransferOwnership: (userId: string) => void;
	memberActionUserId: string;
	isTransferringOwnership: boolean;
	// Invites
	activeInvites: BoardInviteSummary[];
	inviteRole: "editor" | "viewer";
	onInviteRoleChange: (role: "editor" | "viewer") => void;
	inviteMode: "one_time" | "reusable";
	onInviteModeChange: (mode: "one_time" | "reusable") => void;
	onCreateInvite: () => void;
	isCreatingInvite: boolean;
	onRevokeInvite: (inviteId: string) => void;
	onCleanupInvites: () => void;
	isCleaningInvites: boolean;
	inviteLink: string;
	inviteMessage: string;
	boardMessage: string;
	// Sync stats
	presenceUsers: Array<{
		id: string;
		label: string;
		activity: "idle" | "editing" | "dragging" | "viewing";
		activeNoteId?: string;
	}>;
	boardRevision: number;
	lastSyncAt: Date | null;
	conflictCount: number;
	syncFailureCount: number;
	realtimeStatus: "unconfigured" | "connecting" | "connected" | "error";
	// Live Session
	activeSession?: BoardSession | null;
	sessionParticipants?: SessionParticipant[];
	onStartSession?: (
		allowAnonymous: boolean,
		durationMinutes: number,
		guestsCanEdit: boolean,
	) => void;
	isStartingSession?: boolean;
	onEndSession?: () => void;
	isEndingSession?: boolean;
	onPromoteParticipant?: (userId: string, role: "editor" | "viewer") => void;
};

function useCountdown(expiresAt: string | undefined) {
	const [remaining, setRemaining] = useState("");
	useEffect(() => {
		if (!expiresAt) {
			setRemaining("");
			return;
		}
		const update = () => {
			const diff = new Date(expiresAt).getTime() - Date.now();
			if (diff <= 0) {
				setRemaining("Expired");
				return;
			}
			const h = Math.floor(diff / 3_600_000);
			const m = Math.floor((diff % 3_600_000) / 60_000);
			const s = Math.floor((diff % 60_000) / 1000);
			setRemaining(h > 0 ? `${h}h ${m}m` : `${m}m ${s}s`);
		};
		update();
		const timer = setInterval(update, 1000);
		return () => clearInterval(timer);
	}, [expiresAt]);
	return remaining;
}

export default function BoardSettingsDrawer({
	open,
	onClose,
	boardTitle,
	boardTitleDraft,
	onBoardTitleDraftChange,
	isOwner,
	canEdit,
	role,
	members,
	currentUserId,
	onRenameBoard,
	isRenamingBoard,
	onDeleteBoard,
	isDeletingBoard,
	onLeaveBoard,
	isLeavingBoard,
	onUpdateMemberRole,
	onRemoveMember,
	onTransferOwnership,
	memberActionUserId,
	isTransferringOwnership,
	activeInvites,
	inviteRole,
	onInviteRoleChange,
	inviteMode,
	onInviteModeChange,
	onCreateInvite,
	isCreatingInvite,
	onRevokeInvite,
	onCleanupInvites,
	isCleaningInvites,
	inviteLink,
	inviteMessage,
	boardMessage,
	presenceUsers,
	boardRevision,
	lastSyncAt,
	conflictCount,
	syncFailureCount,
	realtimeStatus,
	activeSession,
	sessionParticipants = [],
	onStartSession,
	isStartingSession = false,
	onEndSession,
	isEndingSession = false,
	onPromoteParticipant,
}: BoardSettingsDrawerProps) {
	const drawerId = useId();
	const [confirmAction, setConfirmAction] = useState<
		| null
		| { type: "removeMember"; userId: string }
		| { type: "transferOwnership"; userId: string }
		| { type: "leaveBoard" }
		| { type: "deleteBoard" }
		| { type: "endSession" }
	>(null);

	const [sessionAllowAnon, setSessionAllowAnon] = useState(false);
	const [sessionGuestsCanEdit, setSessionGuestsCanEdit] = useState(true);
	const [sessionDuration, setSessionDuration] = useState(60);

	const telemetry = useMemo(() => (open ? getMetricsSummary() : null), [open]);
	const countdown = useCountdown(activeSession?.expiresAt);
	const isHost = activeSession?.hostUserId === currentUserId;

	if (!open) return null;

	const copyToClipboard = async (text: string) => {
		try {
			await navigator.clipboard.writeText(text);
		} catch {
			// Clipboard not available
		}
	};

	return (
		<>
			<div
				role="presentation"
				className="fixed inset-0 z-40 bg-black/40"
				onClick={onClose}
				onKeyDown={(e) => {
					if (e.key === "Escape") onClose();
				}}
			/>
			<div
				role="dialog"
				aria-modal="true"
				aria-labelledby={drawerId}
				className="fixed inset-y-0 right-0 z-40 w-full max-w-md bg-slate-900 border-l border-slate-700 shadow-2xl overflow-y-auto animate-drawer-in"
			>
				<div className="flex items-center justify-between p-4 border-b border-slate-700">
					<h2 id={drawerId} className="text-lg font-semibold text-slate-100">
						Board Settings
					</h2>
					<button
						type="button"
						onClick={onClose}
						className="p-1 rounded hover:bg-slate-800 text-slate-400"
						aria-label="Close settings"
					>
						<X className="w-5 h-5" />
					</button>
				</div>

				{/* Live Session section */}
				{canEdit || activeSession ? (
					<div className="p-4 border-b border-slate-700/50">
						<h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400 mb-3">
							Live Session
						</h3>
						{activeSession ? (
							<ActiveSessionView
								session={activeSession}
								participants={sessionParticipants}
								countdown={countdown}
								isHost={isHost}
								currentUserId={currentUserId}
								onEndSession={() => setConfirmAction({ type: "endSession" })}
								isEndingSession={isEndingSession}
								onPromoteParticipant={onPromoteParticipant}
								onCopyCode={() => void copyToClipboard(activeSession.code)}
								onCopyJoinLink={() => {
									const baseUrl =
										typeof window !== "undefined" ? window.location.origin : "";
									void copyToClipboard(
										`${baseUrl}/join?code=${activeSession.code}`,
									);
								}}
							/>
						) : canEdit ? (
							<StartSessionForm
								allowAnonymous={sessionAllowAnon}
								onAllowAnonymousChange={setSessionAllowAnon}
								guestsCanEdit={sessionGuestsCanEdit}
								onGuestsCanEditChange={setSessionGuestsCanEdit}
								duration={sessionDuration}
								onDurationChange={setSessionDuration}
								onStart={() =>
									onStartSession?.(
										sessionAllowAnon,
										sessionDuration,
										sessionGuestsCanEdit,
									)
								}
								isStarting={isStartingSession}
							/>
						) : null}
					</div>
				) : null}

				{/* Sync stats */}
				<div className="p-4 border-b border-slate-700/50">
					<h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400 mb-2">
						Status
					</h3>
					<div className="grid grid-cols-2 gap-2 text-xs text-slate-300">
						<span>Role</span>
						<span className="text-slate-100">{role}</span>
						<span>Revision</span>
						<span className="text-slate-100">{boardRevision}</span>
						<span>Last sync</span>
						<span className="text-slate-100">
							{lastSyncAt ? lastSyncAt.toLocaleTimeString() : "Never"}
						</span>
						<span>Conflicts</span>
						<span className="text-slate-100">{conflictCount}</span>
						<span>Sync failures</span>
						<span className="text-slate-100">{syncFailureCount}</span>
						<span>Realtime</span>
						<span
							className={
								realtimeStatus === "connected"
									? "text-emerald-300"
									: realtimeStatus === "connecting"
										? "text-amber-300"
										: realtimeStatus === "error"
											? "text-rose-300"
											: "text-slate-400"
							}
						>
							{realtimeStatus === "connected"
								? "Live"
								: realtimeStatus === "connecting"
									? "Reconnecting"
									: realtimeStatus === "error"
										? "Offline"
										: "Unavailable"}
						</span>
					</div>
					{presenceUsers.length > 0 ? (
						<div className="mt-3 space-y-1">
							<span className="text-xs text-slate-400">
								Online ({presenceUsers.length})
							</span>
							{presenceUsers.map((u) => (
								<div key={u.id} className="flex items-center gap-2 text-xs">
									<span className="text-slate-200 truncate">{u.label}</span>
									{u.activity !== "viewing" && u.activity !== "idle" ? (
										<span
											className={`rounded-full px-1.5 py-0.5 text-[10px] font-medium ${
												u.activity === "editing"
													? "bg-amber-500/20 text-amber-300"
													: "bg-sky-500/20 text-sky-300"
											}`}
										>
											{u.activity}
										</span>
									) : null}
								</div>
							))}
						</div>
					) : null}
				</div>

				{/* Collaboration Health */}
				{telemetry ? (
					<div className="p-4 border-b border-slate-700/50">
						<h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400 mb-2">
							Collaboration Health
						</h3>
						<div className="grid grid-cols-2 gap-2 text-xs text-slate-300">
							<span>Total saves</span>
							<span className="text-slate-100">{telemetry.totalSaves}</span>
							<span>Avg save latency</span>
							<span className="text-slate-100">
								{telemetry.avgSaveLatencyMs}ms
							</span>
							<span>P95 save latency</span>
							<span className="text-slate-100">
								{telemetry.p95SaveLatencyMs}ms
							</span>
							<span>Reconnects</span>
							<span className="text-slate-100">{telemetry.reconnectCount}</span>
							<span>Save conflicts</span>
							<span className="text-slate-100">{telemetry.conflictCount}</span>
							<span>Merge conflicts</span>
							<span className="text-slate-100">
								{telemetry.mergeConflictCount}
							</span>
							<span>Broadcasts sent</span>
							<span className="text-slate-100">
								{telemetry.broadcastSendCount}
							</span>
							<span>Broadcasts received</span>
							<span className="text-slate-100">
								{telemetry.broadcastReceiveCount}
							</span>
						</div>
					</div>
				) : null}

				{/* Invites section (owner-only) */}
				{isOwner ? (
					<div className="p-4 border-b border-slate-700/50">
						<h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400 mb-3">
							Invites
						</h3>
						<div className="flex gap-2 flex-wrap mb-3">
							<select
								value={inviteRole}
								onChange={(e) =>
									onInviteRoleChange(
										e.target.value === "viewer" ? "viewer" : "editor",
									)
								}
								aria-label="Invite role"
								className="h-9 rounded-lg bg-slate-950 border border-slate-700 text-sm px-2"
							>
								<option value="editor">Editor</option>
								<option value="viewer">Viewer</option>
							</select>
							<select
								value={inviteMode}
								onChange={(e) =>
									onInviteModeChange(
										e.target.value === "reusable" ? "reusable" : "one_time",
									)
								}
								aria-label="Invite mode"
								className="h-9 rounded-lg bg-slate-950 border border-slate-700 text-sm px-2"
							>
								<option value="one_time">One-time</option>
								<option value="reusable">Reusable</option>
							</select>
							<button
								type="button"
								onClick={onCreateInvite}
								disabled={isCreatingInvite}
								className="h-9 rounded-lg border border-slate-600 px-3 text-sm text-slate-200 hover:bg-slate-800 disabled:opacity-60"
							>
								{isCreatingInvite ? "Creating..." : "Create invite"}
							</button>
						</div>
						{inviteLink ? (
							<p className="text-xs text-amber-300 break-all mb-2">
								{inviteLink}
							</p>
						) : null}
						{inviteMessage ? (
							<p className="text-xs text-slate-400 mb-2">{inviteMessage}</p>
						) : null}
						{activeInvites.length > 0 ? (
							<div className="flex flex-col gap-2">
								<div className="flex items-center justify-between">
									<span className="text-xs text-slate-300">
										Active invites ({activeInvites.length})
									</span>
									<button
										type="button"
										onClick={onCleanupInvites}
										disabled={isCleaningInvites}
										className="rounded border border-slate-600 px-2 py-1 text-xs text-slate-300 hover:bg-slate-800 disabled:opacity-60"
									>
										{isCleaningInvites ? "Cleaning..." : "Cleanup"}
									</button>
								</div>
								{activeInvites.map((invite) => (
									<div
										key={invite.id}
										className="flex items-center justify-between gap-2 rounded border border-slate-700 px-3 py-2 text-xs text-slate-300"
									>
										<span className="truncate">
											{invite.role} |{" "}
											{invite.isReusable ? "reusable" : "one-time"} | uses{" "}
											{invite.acceptedCount} | expires{" "}
											{new Date(invite.expiresAt).toLocaleDateString()}
										</span>
										<button
											type="button"
											onClick={() => onRevokeInvite(invite.id)}
											className="shrink-0 rounded border border-rose-600/70 px-2 py-1 text-rose-300 hover:bg-rose-950/40"
										>
											Revoke
										</button>
									</div>
								))}
							</div>
						) : null}
					</div>
				) : null}

				{/* Board settings */}
				<div className="p-4 border-b border-slate-700/50">
					<h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400 mb-3">
						Settings
					</h3>
					{isOwner ? (
						<div className="space-y-3">
							<div className="flex gap-2">
								<input
									value={boardTitleDraft}
									onChange={(e) => onBoardTitleDraftChange(e.target.value)}
									aria-label="Board title"
									className="h-9 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 text-sm text-slate-100 outline-none focus:border-slate-500"
									placeholder="Board title"
								/>
								<button
									type="button"
									onClick={onRenameBoard}
									disabled={isRenamingBoard}
									className="h-9 rounded-lg border border-slate-600 px-3 text-sm text-slate-200 hover:bg-slate-800 disabled:opacity-60"
								>
									{isRenamingBoard ? "Saving..." : "Rename"}
								</button>
							</div>
							<button
								type="button"
								onClick={() => setConfirmAction({ type: "deleteBoard" })}
								disabled={isDeletingBoard}
								className="h-9 rounded-lg border border-rose-600/70 px-3 text-sm text-rose-300 hover:bg-rose-950/40 disabled:opacity-60"
							>
								{isDeletingBoard ? "Deleting..." : "Delete board"}
							</button>
						</div>
					) : (
						<button
							type="button"
							onClick={() => setConfirmAction({ type: "leaveBoard" })}
							disabled={isLeavingBoard}
							className="h-9 rounded-lg border border-amber-600/70 px-3 text-sm text-amber-300 hover:bg-amber-950/30 disabled:opacity-60"
						>
							{isLeavingBoard ? "Leaving..." : "Leave board"}
						</button>
					)}
					{boardMessage ? (
						<p className="mt-2 text-xs text-amber-300">{boardMessage}</p>
					) : null}
				</div>

				{/* Members */}
				<div className="p-4">
					<h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400 mb-3">
						Members ({members.length})
					</h3>
					{members.length === 0 ? (
						<p className="text-xs text-slate-500">No members found.</p>
					) : (
						<div className="space-y-2">
							{members.map((member) => {
								const isCurrentUser = member.userId === currentUserId;
								const isOwnerRow = member.role === "owner";
								const canManage = isOwner && !isOwnerRow && !isCurrentUser;
								return (
									<div
										key={member.userId}
										className="rounded border border-slate-700 bg-slate-950/50 px-3 py-2"
									>
										<div className="flex flex-wrap items-center justify-between gap-2">
											<div className="min-w-0">
												<p className="text-xs text-slate-200 truncate">
													{member.displayName || member.userId}
													{isCurrentUser ? " (you)" : ""}
												</p>
												{member.displayName ? (
													<p className="text-[11px] text-slate-500 truncate">
														{member.userId}
													</p>
												) : null}
												<p className="text-[11px] text-slate-500">
													Added{" "}
													{new Date(member.createdAt).toLocaleDateString()}
												</p>
											</div>
											{canManage ? (
												<div className="flex items-center gap-2">
													<button
														type="button"
														onClick={() =>
															setConfirmAction({
																type: "transferOwnership",
																userId: member.userId,
															})
														}
														disabled={
															memberActionUserId === member.userId ||
															isTransferringOwnership
														}
														className="h-7 rounded border border-amber-600/70 px-2 text-xs text-amber-300 hover:bg-amber-950/30 disabled:opacity-60"
													>
														Make owner
													</button>
													<select
														value={member.role}
														onChange={(e) =>
															onUpdateMemberRole(
																member.userId,
																e.target.value === "viewer"
																	? "viewer"
																	: "editor",
															)
														}
														disabled={
															memberActionUserId === member.userId ||
															isTransferringOwnership
														}
														aria-label={`Role for ${member.displayName || member.userId}`}
														className="h-7 rounded border border-slate-700 bg-slate-900 px-2 text-xs text-slate-200"
													>
														<option value="editor">editor</option>
														<option value="viewer">viewer</option>
													</select>
													<button
														type="button"
														onClick={() =>
															setConfirmAction({
																type: "removeMember",
																userId: member.userId,
															})
														}
														disabled={
															memberActionUserId === member.userId ||
															isTransferringOwnership
														}
														className="h-7 rounded border border-rose-600/70 px-2 text-xs text-rose-300 hover:bg-rose-950/40 disabled:opacity-60"
													>
														Remove
													</button>
												</div>
											) : (
												<span
													className={`inline-flex h-7 items-center rounded px-2 text-xs font-medium ${roleBadgeClassName(
														member.role,
													)}`}
												>
													{member.role}
												</span>
											)}
										</div>
									</div>
								);
							})}
						</div>
					)}
				</div>
			</div>

			{/* Confirm dialogs */}
			<ConfirmDialog
				open={confirmAction?.type === "removeMember"}
				title="Remove member"
				description="Remove this member from the board? They will lose access until re-invited."
				confirmLabel="Remove"
				variant="destructive"
				onConfirm={() => {
					if (confirmAction?.type === "removeMember") {
						onRemoveMember(confirmAction.userId);
					}
					setConfirmAction(null);
				}}
				onCancel={() => setConfirmAction(null)}
			/>
			<ConfirmDialog
				open={confirmAction?.type === "transferOwnership"}
				title="Transfer ownership"
				description="Transfer ownership to this member? You will become an editor."
				confirmLabel="Transfer"
				variant="destructive"
				onConfirm={() => {
					if (confirmAction?.type === "transferOwnership") {
						onTransferOwnership(confirmAction.userId);
					}
					setConfirmAction(null);
				}}
				onCancel={() => setConfirmAction(null)}
			/>
			<ConfirmDialog
				open={confirmAction?.type === "leaveBoard"}
				title="Leave board"
				description="Leave this board? You will lose access until re-invited."
				confirmLabel="Leave"
				variant="destructive"
				onConfirm={() => {
					onLeaveBoard();
					setConfirmAction(null);
				}}
				onCancel={() => setConfirmAction(null)}
			/>
			<ConfirmDialog
				open={confirmAction?.type === "deleteBoard"}
				title="Delete board"
				description={`Type "${boardTitle}" to delete this board permanently.`}
				confirmLabel="Delete"
				variant="destructive"
				promptMode
				promptPlaceholder="Type the board title to confirm"
				promptValidation={boardTitle}
				onConfirm={() => {
					onDeleteBoard();
					setConfirmAction(null);
				}}
				onCancel={() => setConfirmAction(null)}
			/>
			<ConfirmDialog
				open={confirmAction?.type === "endSession"}
				title="End live session"
				description="End this live session? All guest access granted through this session will be revoked immediately."
				confirmLabel="End session"
				variant="destructive"
				onConfirm={() => {
					onEndSession?.();
					setConfirmAction(null);
				}}
				onCancel={() => setConfirmAction(null)}
			/>
		</>
	);
}

// ============================================================
// Sub-components
// ============================================================

function StartSessionForm({
	allowAnonymous,
	onAllowAnonymousChange,
	guestsCanEdit,
	onGuestsCanEditChange,
	duration,
	onDurationChange,
	onStart,
	isStarting,
}: {
	allowAnonymous: boolean;
	onAllowAnonymousChange: (v: boolean) => void;
	guestsCanEdit: boolean;
	onGuestsCanEditChange: (v: boolean) => void;
	duration: number;
	onDurationChange: (v: number) => void;
	onStart: () => void;
	isStarting: boolean;
}) {
	return (
		<div className="space-y-3">
			<div className="flex items-center gap-3">
				<label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
					<input
						type="checkbox"
						checked={allowAnonymous}
						onChange={(e) => onAllowAnonymousChange(e.target.checked)}
						className="rounded border-slate-600"
					/>
					Allow anonymous guests
				</label>
			</div>
			<div className="flex items-center gap-3">
				<label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
					<input
						type="checkbox"
						checked={guestsCanEdit}
						onChange={(e) => onGuestsCanEditChange(e.target.checked)}
						className="rounded border-slate-600"
					/>
					Guests can add and edit notes
				</label>
			</div>
			<div className="flex items-center gap-2">
				<label className="text-xs text-slate-400">
					Duration:
					<select
						value={duration}
						onChange={(e) => onDurationChange(Number(e.target.value))}
						className="ml-2 h-8 rounded-lg bg-slate-950 border border-slate-700 text-xs px-2"
					>
						<option value={30}>30 minutes</option>
						<option value={60}>1 hour</option>
						<option value={120}>2 hours</option>
						<option value={240}>4 hours</option>
					</select>
				</label>
			</div>
			<button
				type="button"
				onClick={onStart}
				disabled={isStarting}
				className="h-9 w-full rounded-lg bg-amber-400 text-slate-900 text-sm font-semibold disabled:opacity-60"
			>
				{isStarting ? "Starting..." : "Start Live Session"}
			</button>
		</div>
	);
}

function ActiveSessionView({
	session,
	participants,
	countdown,
	isHost,
	currentUserId,
	onEndSession,
	isEndingSession,
	onPromoteParticipant,
	onCopyCode,
	onCopyJoinLink,
}: {
	session: BoardSession;
	participants: SessionParticipant[];
	countdown: string;
	isHost: boolean;
	currentUserId: string;
	onEndSession: () => void;
	isEndingSession: boolean;
	onPromoteParticipant?: (userId: string, role: "editor" | "viewer") => void;
	onCopyCode: () => void;
	onCopyJoinLink: () => void;
}) {
	const [codeCopied, setCodeCopied] = useState(false);
	const [linkCopied, setLinkCopied] = useState(false);

	return (
		<div className="space-y-3">
			{/* Code display */}
			<div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-center">
				<p className="text-3xl font-mono font-bold text-amber-300 tracking-[0.4em]">
					{session.code}
				</p>
				<p className="text-xs text-slate-400 mt-1">
					{countdown} remaining
					{session.allowAnonymous ? " \u00b7 Anonymous allowed" : ""}
					{session.defaultRole === "editor"
						? " \u00b7 Guests can edit"
						: " \u00b7 Guests read-only"}
				</p>
			</div>

			{/* Actions */}
			<div className="flex gap-2">
				<button
					type="button"
					onClick={() => {
						onCopyCode();
						setCodeCopied(true);
						setTimeout(() => setCodeCopied(false), 2000);
					}}
					className="flex-1 inline-flex items-center justify-center gap-1.5 h-8 rounded-lg border border-slate-600 text-xs text-slate-200 hover:bg-slate-800"
				>
					<Copy className="w-3 h-3" />
					{codeCopied ? "Copied!" : "Copy Code"}
				</button>
				<button
					type="button"
					onClick={() => {
						onCopyJoinLink();
						setLinkCopied(true);
						setTimeout(() => setLinkCopied(false), 2000);
					}}
					className="flex-1 inline-flex items-center justify-center gap-1.5 h-8 rounded-lg border border-slate-600 text-xs text-slate-200 hover:bg-slate-800"
				>
					<Copy className="w-3 h-3" />
					{linkCopied ? "Copied!" : "Copy Join Link"}
				</button>
			</div>

			{/* Participants */}
			{participants.length > 0 ? (
				<div>
					<p className="text-xs text-slate-400 mb-2">
						Participants ({participants.length})
					</p>
					<div className="space-y-1">
						{participants.map((p) => (
							<div
								key={p.id}
								className="flex items-center justify-between gap-2 rounded border border-slate-700/50 px-2 py-1.5 text-xs"
							>
								<div className="min-w-0">
									<span className="text-slate-200 truncate">
										{p.displayName || p.userId.slice(0, 8)}
									</span>
									{p.isAnonymous ? (
										<span className="ml-1.5 rounded-full bg-slate-700 px-1.5 py-0.5 text-[10px] text-slate-400">
											guest
										</span>
									) : null}
									{p.userId === currentUserId ? (
										<span className="ml-1 text-slate-500">(you)</span>
									) : null}
								</div>
								{isHost &&
								p.userId !== currentUserId &&
								onPromoteParticipant ? (
									<select
										value={p.role}
										onChange={(e) =>
											onPromoteParticipant(
												p.userId,
												e.target.value === "editor" ? "editor" : "viewer",
											)
										}
										className="h-6 rounded border border-slate-700 bg-slate-900 px-1.5 text-[11px] text-slate-200"
									>
										<option value="viewer">viewer</option>
										<option value="editor">editor</option>
									</select>
								) : (
									<span
										className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${roleBadgeClassName(p.role)}`}
									>
										{p.role}
									</span>
								)}
							</div>
						))}
					</div>
				</div>
			) : null}

			{/* End session */}
			{isHost ? (
				<button
					type="button"
					onClick={onEndSession}
					disabled={isEndingSession}
					className="h-9 w-full rounded-lg border border-rose-600/70 text-sm text-rose-300 hover:bg-rose-950/40 disabled:opacity-60"
				>
					{isEndingSession ? "Ending..." : "End Session"}
				</button>
			) : null}
		</div>
	);
}
