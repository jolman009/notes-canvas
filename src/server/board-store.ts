import type { Note } from "@/lib/notes";
import { sanitizeNotes, seedNotes } from "@/lib/notes";
import {
	enforceAcceptInviteRateLimit,
	enforceCreateInviteRateLimit,
	enforceCreateSessionRateLimit,
} from "./invite-rate-limit";

const SUPABASE_PROJECT_ID = process.env.SUPABASE_PROJECT_ID;
const SUPABASE_URL =
	process.env.SUPABASE_URL ||
	(SUPABASE_PROJECT_ID ? `https://${SUPABASE_PROJECT_ID}.supabase.co` : "");
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || "";

type BoardSummary = {
	id: string;
	title: string;
	role: "owner" | "editor" | "viewer";
	ownerUserId: string;
	createdAt: string;
	updatedAt: string;
};

export type BoardDetails = {
	id: string;
	title: string;
	ownerUserId: string;
	createdAt: string;
	updatedAt: string;
};

export type BoardMemberSummary = {
	userId: string;
	role: "owner" | "editor" | "viewer";
	createdAt: string;
	displayName: string | null;
};

export type BoardOwnershipTransferResult = {
	boardId: string;
	newOwnerUserId: string;
};

export type InviteAcceptResult = {
	boardId: string;
	status: "joined" | "already_member";
};

export type BoardAccess = {
	role: "owner" | "editor" | "viewer";
	canEdit: boolean;
	isOwner: boolean;
};

export type BoardInviteSummary = {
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

export type BoardSnapshot = {
	notes: Note[];
	revision: number;
	updatedBy: string | null;
	updatedAt: string | null;
};

export type BoardSession = {
	id: string;
	boardId: string;
	hostUserId: string;
	code: string;
	allowAnonymous: boolean;
	defaultRole: "viewer" | "editor";
	expiresAt: string;
	endedAt: string | null;
	createdAt: string;
	/** Question the host is showing to the room. Empty when there is none. */
	prompt: string;
	/** When the host's countdown reaches zero. Null when no timer is running. */
	timerEndsAt: string | null;
};

type BoardSessionRow = {
	id: string;
	board_id: string;
	host_user_id: string;
	code: string;
	allow_anonymous: boolean;
	default_role: string;
	expires_at: string;
	ended_at: string | null;
	created_at: string;
	// Added by phase10_session_prompt_timer.sql. Missing until that script runs.
	prompt?: string | null;
	timer_ends_at?: string | null;
};

function toBoardSession(row: BoardSessionRow): BoardSession {
	return {
		id: row.id,
		boardId: row.board_id,
		hostUserId: row.host_user_id,
		code: row.code,
		allowAnonymous: row.allow_anonymous,
		defaultRole:
			normalizeRole(row.default_role) === "editor" ? "editor" : "viewer",
		expiresAt: row.expires_at,
		endedAt: row.ended_at,
		createdAt: row.created_at,
		prompt: typeof row.prompt === "string" ? row.prompt : "",
		timerEndsAt:
			typeof row.timer_ends_at === "string" ? row.timer_ends_at : null,
	};
}

export const SESSION_PROMPT_MAX_LENGTH = 280;

export type SessionParticipant = {
	id: string;
	sessionId: string;
	userId: string;
	displayName: string;
	role: "viewer" | "editor";
	isAnonymous: boolean;
	joinedAt: string;
};

export async function listBoards(accessToken: string, userId: string) {
	const rows = await restFetch<
		Array<{
			role: string;
			boards: null | {
				id: string;
				title: string;
				owner_user_id: string;
				created_at: string;
				updated_at: string;
			};
		}>
	>(
		`/rest/v1/board_members?user_id=eq.${encodeURIComponent(
			userId,
		)}&select=role,boards!inner(id,title,owner_user_id,created_at,updated_at)&order=created_at.desc`,
		{
			method: "GET",
			accessToken,
		},
	);

	return rows
		.filter((row) => row.boards !== null)
		.map((row) => ({
			id: row.boards!.id,
			title: row.boards!.title,
			role: normalizeRole(row.role),
			ownerUserId: row.boards!.owner_user_id,
			createdAt: row.boards!.created_at,
			updatedAt: row.boards!.updated_at,
		})) as BoardSummary[];
}

export async function getBoardDetails(
	accessToken: string,
	boardId: string,
): Promise<BoardDetails> {
	const rows = await restFetch<
		Array<{
			id: string;
			title: string;
			owner_user_id: string;
			created_at: string;
			updated_at: string;
		}>
	>(
		`/rest/v1/boards?id=eq.${encodeURIComponent(
			boardId,
		)}&select=id,title,owner_user_id,created_at,updated_at&limit=1`,
		{
			method: "GET",
			accessToken,
		},
	);
	const board = rows[0];
	if (!board) {
		throw new Error("Board not found.");
	}
	return {
		id: board.id,
		title: board.title,
		ownerUserId: board.owner_user_id,
		createdAt: board.created_at,
		updatedAt: board.updated_at,
	};
}

export async function getBoardAccess(
	accessToken: string,
	boardId: string,
	userId: string,
): Promise<BoardAccess> {
	const rows = await restFetch<Array<{ role: string }>>(
		`/rest/v1/board_members?board_id=eq.${encodeURIComponent(
			boardId,
		)}&user_id=eq.${encodeURIComponent(userId)}&select=role&limit=1`,
		{
			method: "GET",
			accessToken,
		},
	);
	const role = normalizeRole(rows[0]?.role || "viewer");
	return {
		role,
		canEdit: role === "owner" || role === "editor",
		isOwner: role === "owner",
	};
}

export async function listBoardMembers(
	accessToken: string,
	boardId: string,
): Promise<BoardMemberSummary[]> {
	const rows = await restFetch<
		Array<{ user_id: string; role: string; created_at: string }>
	>(
		`/rest/v1/board_members?board_id=eq.${encodeURIComponent(
			boardId,
		)}&select=user_id,role,created_at&order=created_at.asc`,
		{
			method: "GET",
			accessToken,
		},
	);

	const userIds = rows.map((r) => r.user_id);
	let profiles: Array<{ user_id: string; display_name: string }> = [];
	if (userIds.length > 0) {
		try {
			profiles = await restFetch<
				Array<{ user_id: string; display_name: string }>
			>(
				`/rest/v1/user_profiles?user_id=in.(${userIds.join(",")})&select=user_id,display_name`,
				{ method: "GET", accessToken },
			);
		} catch {
			// user_profiles table may not exist yet
		}
	}
	const profileMap = new Map(profiles.map((p) => [p.user_id, p.display_name]));

	return rows.map((row) => ({
		userId: row.user_id,
		role: normalizeRole(row.role),
		createdAt: row.created_at,
		displayName: profileMap.get(row.user_id) || null,
	}));
}

export async function createBoard(
	accessToken: string,
	ownerUserId: string,
	title: string,
) {
	const rows = await restFetch<Array<{ id: string }>>(
		"/rest/v1/boards?select=id",
		{
			method: "POST",
			accessToken,
			body: [
				{
					title: title.trim() || "Untitled Board",
					owner_user_id: ownerUserId,
				},
			],
			prefer: "return=representation",
		},
	);

	const boardId = rows[0]?.id;
	if (!boardId) {
		throw new Error("Board creation failed.");
	}
	return boardId;
}

export async function renameBoard(
	accessToken: string,
	boardId: string,
	title: string,
) {
	const rows = await restFetch<Array<{ id: string; title: string }>>(
		`/rest/v1/boards?id=eq.${encodeURIComponent(boardId)}&select=id,title`,
		{
			method: "PATCH",
			accessToken,
			body: {
				title: title.trim() || "Untitled Board",
			},
			prefer: "return=representation",
		},
	);
	if (!rows[0]) {
		throw new Error("Board rename failed.");
	}
}

export async function deleteBoard(accessToken: string, boardId: string) {
	await restFetch<Array<{ id: string }>>(
		`/rest/v1/boards?id=eq.${encodeURIComponent(boardId)}&select=id`,
		{
			method: "DELETE",
			accessToken,
		},
	);
}

export async function getBoardNotes(accessToken: string, boardId: string) {
	const snapshot = await getBoardSnapshot(accessToken, boardId);
	return snapshot.notes;
}

export async function getBoardSnapshot(
	accessToken: string,
	boardId: string,
): Promise<BoardSnapshot> {
	const rows = await restFetch<Array<{ notes: unknown }>>(
		`/rest/v1/board_state?board_id=eq.${encodeURIComponent(
			boardId,
		)}&select=notes,revision,updated_by,updated_at&limit=1`,
		{
			method: "GET",
			accessToken,
		},
	);
	const row = rows[0] as
		| {
				notes: unknown;
				revision?: number;
				updated_by?: string | null;
				updated_at?: string | null;
		  }
		| undefined;
	const sanitized = sanitizeNotes(row?.notes);
	return {
		notes: sanitized.length > 0 ? sanitized : seedNotes,
		revision: typeof row?.revision === "number" ? Math.max(0, row.revision) : 0,
		updatedBy: typeof row?.updated_by === "string" ? row.updated_by : null,
		updatedAt: typeof row?.updated_at === "string" ? row.updated_at : null,
	};
}

export async function saveBoardNotes(
	accessToken: string,
	boardId: string,
	userId: string,
	notes: Note[],
	expectedRevision: number,
) {
	const cleaned = sanitizeNotes(notes);
	const safeRevision = Math.max(0, Math.floor(expectedRevision));
	const nextRevision = safeRevision + 1;
	const updated = await restFetch<Array<{ revision: number }>>(
		`/rest/v1/board_state?board_id=eq.${encodeURIComponent(
			boardId,
		)}&revision=eq.${encodeURIComponent(String(safeRevision))}&select=revision`,
		{
			method: "PATCH",
			accessToken,
			body: {
				notes: cleaned,
				revision: nextRevision,
				updated_by: userId,
			},
			prefer: "return=representation",
		},
	);

	if (!updated[0]) {
		console.info("[board.save.conflict]", {
			boardId,
			userId,
			expectedRevision: safeRevision,
		});
		throw new Error("REVISION_CONFLICT");
	}

	console.info("[board.save.success]", {
		boardId,
		userId,
		revision: nextRevision,
	});
	return {
		revision: nextRevision,
		updatedBy: userId,
	};
}

export async function forceReplaceBoardNotes(
	accessToken: string,
	boardId: string,
	userId: string,
	notes: Note[],
) {
	const cleaned = sanitizeNotes(notes);
	const current = await getBoardSnapshot(accessToken, boardId);
	const nextRevision = current.revision + 1;
	await restFetch<Array<{ board_id: string }>>(
		`/rest/v1/board_state?board_id=eq.${encodeURIComponent(boardId)}&select=board_id`,
		{
			method: "PATCH",
			accessToken,
			body: {
				notes: cleaned,
				revision: nextRevision,
				updated_by: userId,
			},
			prefer: "return=representation",
		},
	);
}

export async function createInvite(
	accessToken: string,
	boardId: string,
	role: "editor" | "viewer",
	expiresAt: string,
	createdBy: string,
	isReusable: boolean,
) {
	enforceCreateInviteRateLimit(createdBy, boardId);
	const token = crypto.randomUUID();
	const rows = await restFetch<Array<{ token: string }>>(
		"/rest/v1/board_invites?select=token",
		{
			method: "POST",
			accessToken,
			body: [
				{
					token,
					board_id: boardId,
					role,
					expires_at: expiresAt,
					created_by: createdBy,
					is_reusable: isReusable,
				},
			],
			prefer: "return=representation",
		},
	);
	const inviteToken = rows[0]?.token;
	if (!inviteToken) {
		console.warn("[board.invite.create.failed]", { boardId, createdBy, role });
		throw new Error("Invite creation failed.");
	}
	console.info("[board.invite.create.success]", { boardId, createdBy, role });
	return inviteToken;
}

export async function listInvites(
	accessToken: string,
	boardId: string,
): Promise<BoardInviteSummary[]> {
	const rows = await restFetch<
		Array<{
			id: string;
			token: string;
			role: string;
			is_reusable: boolean | null;
			accepted_count: number | null;
			last_accepted_by: string | null;
			last_accepted_at: string | null;
			expires_at: string;
			revoked_at: string | null;
			created_at: string;
		}>
	>(
		`/rest/v1/board_invites?board_id=eq.${encodeURIComponent(
			boardId,
		)}&revoked_at=is.null&expires_at=gt.${encodeURIComponent(
			new Date().toISOString(),
		)}&select=id,token,role,is_reusable,accepted_count,last_accepted_by,last_accepted_at,expires_at,revoked_at,created_at&order=created_at.desc`,
		{
			method: "GET",
			accessToken,
		},
	);
	return rows.map((row) => ({
		id: row.id,
		token: row.token,
		role: row.role === "viewer" ? "viewer" : "editor",
		isReusable: Boolean(row.is_reusable),
		acceptedCount:
			typeof row.accepted_count === "number"
				? Math.max(0, row.accepted_count)
				: 0,
		lastAcceptedBy:
			typeof row.last_accepted_by === "string" ? row.last_accepted_by : null,
		lastAcceptedAt:
			typeof row.last_accepted_at === "string" ? row.last_accepted_at : null,
		expiresAt: row.expires_at,
		revokedAt: typeof row.revoked_at === "string" ? row.revoked_at : null,
		createdAt: row.created_at,
	}));
}

export async function revokeInvite(
	accessToken: string,
	boardId: string,
	inviteId: string,
) {
	await restFetch<Array<{ id: string }>>(
		`/rest/v1/board_invites?id=eq.${encodeURIComponent(inviteId)}&board_id=eq.${encodeURIComponent(
			boardId,
		)}&select=id`,
		{
			method: "PATCH",
			accessToken,
			body: {
				revoked_at: new Date().toISOString(),
			},
			prefer: "return=representation",
		},
	);
}

export async function cleanupInvites(
	accessToken: string,
	boardId: string,
): Promise<number> {
	const nowIso = new Date().toISOString();
	const expired = await restFetch<Array<{ id: string }>>(
		`/rest/v1/board_invites?board_id=eq.${encodeURIComponent(
			boardId,
		)}&expires_at=lte.${encodeURIComponent(nowIso)}&select=id`,
		{
			method: "DELETE",
			accessToken,
			prefer: "return=representation",
		},
	);
	const revoked = await restFetch<Array<{ id: string }>>(
		`/rest/v1/board_invites?board_id=eq.${encodeURIComponent(
			boardId,
		)}&revoked_at=not.is.null&select=id`,
		{
			method: "DELETE",
			accessToken,
			prefer: "return=representation",
		},
	);
	return expired.length + revoked.length;
}

export async function updateBoardMemberRole(
	accessToken: string,
	boardId: string,
	memberUserId: string,
	role: "editor" | "viewer",
) {
	const rows = await restFetch<Array<{ user_id: string }>>(
		`/rest/v1/board_members?board_id=eq.${encodeURIComponent(
			boardId,
		)}&user_id=eq.${encodeURIComponent(memberUserId)}&select=user_id`,
		{
			method: "PATCH",
			accessToken,
			body: {
				role,
			},
			prefer: "return=representation",
		},
	);
	if (!rows[0]) {
		throw new Error("Member role update failed.");
	}
}

export async function removeBoardMember(
	accessToken: string,
	boardId: string,
	memberUserId: string,
) {
	await restFetch<Array<{ user_id: string }>>(
		`/rest/v1/board_members?board_id=eq.${encodeURIComponent(
			boardId,
		)}&user_id=eq.${encodeURIComponent(memberUserId)}&select=user_id`,
		{
			method: "DELETE",
			accessToken,
		},
	);
}

export async function leaveBoard(
	accessToken: string,
	boardId: string,
	userId: string,
) {
	await removeBoardMember(accessToken, boardId, userId);
}

export async function transferBoardOwnership(
	accessToken: string,
	boardId: string,
	newOwnerUserId: string,
): Promise<BoardOwnershipTransferResult> {
	try {
		const rows = await restFetch<
			Array<{ board_id: string; new_owner_user_id: string }>
		>("/rest/v1/rpc/transfer_board_ownership", {
			method: "POST",
			accessToken,
			body: {
				target_board_id: boardId,
				new_owner_user_id: newOwnerUserId,
			},
		});
		const result = rows[0];
		if (!result?.board_id || !result.new_owner_user_id) {
			throw new Error("OWNERSHIP_TRANSFER_FAILED");
		}
		return {
			boardId: result.board_id,
			newOwnerUserId: result.new_owner_user_id,
		};
	} catch (error) {
		const message = error instanceof Error ? error.message : "";
		if (
			message.includes(
				"Could not find the function public.transfer_board_ownership",
			)
		) {
			throw new Error(
				"Ownership transfer backend not installed. Run supabase/phase4_ownership_transfer.sql in Supabase SQL Editor.",
			);
		}
		if (message.includes("NEW_OWNER_MUST_BE_MEMBER")) {
			throw new Error("New owner must already be a board member.");
		}
		if (message.includes("ONLY_OWNER_CAN_TRANSFER")) {
			throw new Error("Only the current owner can transfer ownership.");
		}
		if (message.includes("NEW_OWNER_SAME")) {
			throw new Error("Selected user is already the owner.");
		}
		throw error instanceof Error
			? error
			: new Error("OWNERSHIP_TRANSFER_FAILED");
	}
}

export async function acceptInvite(
	accessToken: string,
	userId: string,
	token: string,
): Promise<InviteAcceptResult> {
	try {
		enforceAcceptInviteRateLimit(userId);
		const rows = await restFetch<Array<{ board_id: string; status: string }>>(
			"/rest/v1/rpc/accept_board_invite",
			{
				method: "POST",
				accessToken,
				body: {
					invite_token: token,
				},
			},
		);
		const result = rows[0];
		if (!result?.board_id) {
			throw new Error("INVITE_INVALID");
		}
		const status =
			result.status === "already_member" ? "already_member" : "joined";
		if (status === "already_member") {
			console.info("[board.invite.accept.already_member]", {
				userId,
				boardId: result.board_id,
			});
		} else {
			console.info("[board.invite.accept.joined]", {
				userId,
				boardId: result.board_id,
			});
		}
		return {
			boardId: result.board_id,
			status,
		};
	} catch (error) {
		const message = error instanceof Error ? error.message : "";
		if (message.includes("INVITE_EXPIRED")) {
			console.warn("[board.invite.accept.expired]", { userId });
			throw new Error("INVITE_EXPIRED");
		}
		if (message.includes("INVITE_INVALID")) {
			console.warn("[board.invite.accept.invalid]", { userId, token });
			throw new Error("INVITE_INVALID");
		}
		if (message.includes("INVITE_USED")) {
			console.warn("[board.invite.accept.used]", { userId, token });
			throw new Error("INVITE_USED");
		}
		if (message.includes("INVITE_REVOKED")) {
			console.warn("[board.invite.accept.revoked]", { userId, token });
			throw new Error("INVITE_REVOKED");
		}
		if (message.includes("RATE_LIMITED")) {
			throw new Error("RATE_LIMITED");
		}
		if (
			message.includes("Could not find the function public.accept_board_invite")
		) {
			throw new Error(
				"Invite acceptance backend not installed. Run supabase/phase4_invite_lifecycle.sql in Supabase SQL Editor.",
			);
		}
		throw error instanceof Error ? error : new Error("INVITE_ACCEPT_FAILED");
	}
}

// ============================================================
// Live Sessions
// ============================================================

const SESSION_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const SESSION_CODE_LENGTH = 6;

function generateSessionCode(): string {
	const values = new Uint8Array(SESSION_CODE_LENGTH);
	crypto.getRandomValues(values);
	let code = "";
	for (let i = 0; i < SESSION_CODE_LENGTH; i++) {
		code += SESSION_CODE_ALPHABET[values[i] % SESSION_CODE_ALPHABET.length];
	}
	return code;
}

/**
 * Ends every live session whose time has run out and removes the guests it
 * added to the board. Safe to call often: it only touches expired sessions.
 * Best-effort: if phase9_session_expiry.sql has not been run yet, it quietly
 * does nothing so the rest of the app keeps working.
 */
export async function expireBoardSessions(
	accessToken: string,
): Promise<number> {
	try {
		const closed = await restFetch<number>(
			"/rest/v1/rpc/expire_board_sessions",
			{
				method: "POST",
				accessToken,
				body: {},
			},
		);
		return typeof closed === "number" ? closed : 0;
	} catch {
		return 0;
	}
}

export async function createBoardSession(
	accessToken: string,
	boardId: string,
	hostUserId: string,
	allowAnonymous: boolean,
	durationMinutes: number,
	// What people who join with the code can do. "editor" lets them add and
	// edit notes; "viewer" is read-only.
	guestRole: "viewer" | "editor" = "viewer",
): Promise<BoardSession> {
	enforceCreateSessionRateLimit(hostUserId);
	// An expired session that was never closed would block a new one on this board.
	await expireBoardSessions(accessToken);
	const expiresAt = new Date(
		Date.now() + durationMinutes * 60 * 1000,
	).toISOString();

	// Retry code generation up to 5 times for collision avoidance
	for (let attempt = 0; attempt < 5; attempt++) {
		const code = generateSessionCode();
		try {
			const rows = await restFetch<Array<BoardSessionRow>>(
				// select=* so this keeps working before and after the phase 10 script.
				"/rest/v1/board_sessions?select=*",
				{
					method: "POST",
					accessToken,
					body: [
						{
							board_id: boardId,
							host_user_id: hostUserId,
							code,
							allow_anonymous: allowAnonymous,
							default_role: guestRole,
							expires_at: expiresAt,
						},
					],
					prefer: "return=representation",
				},
			);
			const row = rows[0];
			if (!row) {
				throw new Error("Session creation returned no data.");
			}
			return toBoardSession(row);
		} catch (error) {
			const message = error instanceof Error ? error.message : "";
			// Unique constraint on active board — already has a session.
			// Checked first: this is also a "duplicate key" error, and a new
			// code would not help.
			if (message.includes("idx_board_sessions_active_board")) {
				throw new Error("BOARD_ALREADY_HAS_ACTIVE_SESSION");
			}
			// Unique constraint violation on code — retry
			if (message.includes("duplicate key") || message.includes("23505")) {
				continue;
			}
			throw error;
		}
	}
	throw new Error("Could not generate unique session code after 5 attempts.");
}

export async function joinBoardSession(
	accessToken: string,
	code: string,
	displayName: string,
): Promise<{ boardId: string; sessionId: string; status: string }> {
	try {
		const rows = await restFetch<
			Array<{ board_id: string; session_id: string; status: string }>
		>("/rest/v1/rpc/join_board_session", {
			method: "POST",
			accessToken,
			body: {
				session_code: code.toUpperCase().trim(),
				guest_display_name: displayName.trim() || "Guest",
			},
		});
		const result = rows[0];
		if (!result?.board_id) {
			throw new Error("SESSION_NOT_FOUND");
		}
		return {
			boardId: result.board_id,
			sessionId: result.session_id,
			status: result.status,
		};
	} catch (error) {
		const message = error instanceof Error ? error.message : "";
		if (message.includes("SESSION_NOT_FOUND")) {
			throw new Error("SESSION_NOT_FOUND");
		}
		if (message.includes("SESSION_NO_ANONYMOUS")) {
			throw new Error("SESSION_NO_ANONYMOUS");
		}
		if (
			message.includes("Could not find the function public.join_board_session")
		) {
			throw new Error(
				"Live sessions backend not installed. Run supabase/phase8_live_sessions.sql in Supabase SQL Editor.",
			);
		}
		throw error instanceof Error ? error : new Error("SESSION_JOIN_FAILED");
	}
}

export async function endBoardSession(
	accessToken: string,
	sessionId: string,
): Promise<void> {
	try {
		await restFetch<unknown>("/rest/v1/rpc/end_board_session", {
			method: "POST",
			accessToken,
			body: {
				target_session_id: sessionId,
			},
		});
	} catch (error) {
		const message = error instanceof Error ? error.message : "";
		if (message.includes("NOT_SESSION_HOST")) {
			throw new Error("NOT_SESSION_HOST");
		}
		if (message.includes("SESSION_NOT_FOUND")) {
			throw new Error("SESSION_NOT_FOUND");
		}
		if (
			message.includes("Could not find the function public.end_board_session")
		) {
			throw new Error(
				"Live sessions backend not installed. Run supabase/phase8_live_sessions.sql in Supabase SQL Editor.",
			);
		}
		throw error instanceof Error ? error : new Error("SESSION_END_FAILED");
	}
}

export async function getActiveSession(
	accessToken: string,
	boardId: string,
): Promise<BoardSession | null> {
	const rows = await restFetch<Array<BoardSessionRow>>(
		`/rest/v1/board_sessions?board_id=eq.${encodeURIComponent(boardId)}&ended_at=is.null&expires_at=gt.${encodeURIComponent(new Date().toISOString())}&select=*&limit=1`,
		{
			method: "GET",
			accessToken,
		},
	);
	const row = rows[0];
	if (!row) return null;
	return toBoardSession(row);
}

const PHASE10_HINT =
	"Prompt and timer are not installed yet. Run supabase/phase10_session_prompt_timer.sql in Supabase SQL Editor.";

async function callSessionHostRpc(
	accessToken: string,
	rpcName: "set_session_prompt" | "set_session_timer",
	body: Record<string, unknown>,
) {
	try {
		await restFetch<unknown>(`/rest/v1/rpc/${rpcName}`, {
			method: "POST",
			accessToken,
			body,
		});
	} catch (error) {
		const message = error instanceof Error ? error.message : "";
		if (message.includes("NOT_SESSION_HOST")) {
			throw new Error("Only the session host can change this.");
		}
		if (message.includes("SESSION_NOT_FOUND")) {
			throw new Error("This session has ended.");
		}
		if (message.includes(`Could not find the function public.${rpcName}`)) {
			throw new Error(PHASE10_HINT);
		}
		throw error instanceof Error ? error : new Error("SESSION_UPDATE_FAILED");
	}
}

/** Host sets the question shown to the room. An empty string clears it. */
export async function setSessionPrompt(
	accessToken: string,
	sessionId: string,
	prompt: string,
): Promise<void> {
	await callSessionHostRpc(accessToken, "set_session_prompt", {
		target_session_id: sessionId,
		new_prompt: prompt.trim().slice(0, SESSION_PROMPT_MAX_LENGTH),
	});
}

/** Host starts a countdown of `durationSeconds`, or stops it with 0. */
export async function setSessionTimer(
	accessToken: string,
	sessionId: string,
	durationSeconds: number,
): Promise<void> {
	const seconds = Number.isFinite(durationSeconds)
		? Math.max(0, Math.min(3600, Math.floor(durationSeconds)))
		: 0;
	await callSessionHostRpc(accessToken, "set_session_timer", {
		target_session_id: sessionId,
		duration_seconds: seconds,
	});
}

export async function listSessionParticipants(
	accessToken: string,
	sessionId: string,
): Promise<SessionParticipant[]> {
	const rows = await restFetch<
		Array<{
			id: string;
			session_id: string;
			user_id: string;
			display_name: string;
			role: string;
			is_anonymous: boolean;
			joined_at: string;
		}>
	>(
		`/rest/v1/session_participants?session_id=eq.${encodeURIComponent(sessionId)}&select=id,session_id,user_id,display_name,role,is_anonymous,joined_at&order=joined_at.asc`,
		{
			method: "GET",
			accessToken,
		},
	);
	return rows.map((row) => ({
		id: row.id,
		sessionId: row.session_id,
		userId: row.user_id,
		displayName: row.display_name,
		role: normalizeRole(row.role) === "editor" ? "editor" : "viewer",
		isAnonymous: row.is_anonymous,
		joinedAt: row.joined_at,
	}));
}

/**
 * Host changes what a session participant can do. "editor" lets them add and
 * edit notes; "viewer" is read-only.
 */
export async function promoteSessionParticipant(
	accessToken: string,
	sessionId: string,
	participantUserId: string,
	boardId: string,
	newRole: "editor" | "viewer",
): Promise<void> {
	try {
		// One database function updates the participant list and the board
		// access together (supabase/phase13_promote_participant.sql).
		await restFetch<unknown>("/rest/v1/rpc/set_session_participant_role", {
			method: "POST",
			accessToken,
			body: {
				target_session_id: sessionId,
				participant_user_id: participantUserId,
				new_role: newRole,
			},
		});
		return;
	} catch (error) {
		const message = error instanceof Error ? error.message : "";
		if (
			!message.includes(
				"Could not find the function public.set_session_participant_role",
			)
		) {
			if (message.includes("NOT_SESSION_HOST")) {
				throw new Error("Only the session host can change this.");
			}
			if (message.includes("SESSION_NOT_FOUND")) {
				throw new Error("This session has ended.");
			}
			if (message.includes("PARTICIPANT_NOT_FOUND")) {
				throw new Error("That person is no longer in the session.");
			}
			if (message.includes("CANNOT_CHANGE_ROLE")) {
				throw new Error("You cannot change this person's role.");
			}
			throw error instanceof Error ? error : new Error("PROMOTE_FAILED");
		}
		// The phase 13 script has not been run yet: fall through to the old way.
	}

	// Before phase 13: two separate updates. This only works when the host owns
	// the board, and the participant list keeps showing the old role.
	await restFetch<Array<{ id: string }>>(
		`/rest/v1/session_participants?session_id=eq.${encodeURIComponent(sessionId)}&user_id=eq.${encodeURIComponent(participantUserId)}&select=id`,
		{
			method: "PATCH",
			accessToken,
			body: { role: newRole },
			prefer: "return=representation",
		},
	);
	await restFetch<Array<{ user_id: string }>>(
		`/rest/v1/board_members?board_id=eq.${encodeURIComponent(boardId)}&user_id=eq.${encodeURIComponent(participantUserId)}&select=user_id`,
		{
			method: "PATCH",
			accessToken,
			body: { role: newRole },
			prefer: "return=representation",
		},
	);
}

function normalizeRole(value: string): "owner" | "editor" | "viewer" {
	if (value === "owner" || value === "editor" || value === "viewer") {
		return value;
	}
	return "viewer";
}

async function restFetch<T>(
	path: string,
	options: {
		method: "GET" | "POST" | "PATCH" | "DELETE";
		accessToken: string;
		body?: unknown;
		prefer?: string;
	},
) {
	if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
		throw new Error("Supabase is not configured.");
	}
	const response = await fetch(`${SUPABASE_URL}${path}`, {
		method: options.method,
		headers: {
			apikey: SUPABASE_ANON_KEY,
			Authorization: `Bearer ${options.accessToken}`,
			"Content-Type": "application/json",
			...(options.prefer ? { Prefer: options.prefer } : {}),
		},
		body: options.body ? JSON.stringify(options.body) : undefined,
	});
	if (!response.ok) {
		const errorBody = await response.text().catch(() => "");
		throw new Error(
			`Supabase request failed (${response.status}): ${errorBody || response.statusText}`,
		);
	}
	return (await response.json().catch(() => [])) as T;
}
