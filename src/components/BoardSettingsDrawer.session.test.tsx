// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import BoardSettingsDrawer from "./BoardSettingsDrawer";

type DrawerProps = ComponentProps<typeof BoardSettingsDrawer>;

const noop = () => {};

/** The drawer needs a lot of props. These are harmless defaults for a board owner. */
function drawerProps(overrides: Partial<DrawerProps> = {}): DrawerProps {
	return {
		open: true,
		onClose: noop,
		boardId: "board-1",
		boardTitle: "Period 3",
		boardTitleDraft: "Period 3",
		onBoardTitleDraftChange: noop,
		isOwner: true,
		canEdit: true,
		role: "owner",
		members: [],
		currentUserId: "host-1",
		onRenameBoard: noop,
		isRenamingBoard: false,
		onDeleteBoard: noop,
		isDeletingBoard: false,
		onLeaveBoard: noop,
		isLeavingBoard: false,
		onUpdateMemberRole: noop,
		onRemoveMember: noop,
		onTransferOwnership: noop,
		memberActionUserId: "",
		isTransferringOwnership: false,
		activeInvites: [],
		inviteRole: "editor",
		onInviteRoleChange: noop,
		inviteMode: "one_time",
		onInviteModeChange: noop,
		onCreateInvite: noop,
		isCreatingInvite: false,
		onRevokeInvite: noop,
		onCleanupInvites: noop,
		isCleaningInvites: false,
		inviteLink: "",
		inviteMessage: "",
		boardMessage: "",
		presenceUsers: [],
		boardRevision: 1,
		lastSyncAt: null,
		conflictCount: 0,
		syncFailureCount: 0,
		realtimeStatus: "connected",
		activeSession: null,
		sessionParticipants: [],
		...overrides,
	};
}

function activeSession(overrides: Record<string, unknown> = {}) {
	return {
		id: "session-1",
		boardId: "board-1",
		hostUserId: "host-1",
		code: "ABC234",
		allowAnonymous: true,
		defaultRole: "editor" as const,
		expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
		endedAt: null,
		createdAt: new Date().toISOString(),
		...overrides,
	};
}

function participant(overrides: Record<string, unknown> = {}) {
	return {
		id: "p1",
		sessionId: "session-1",
		userId: "guest-1",
		displayName: "Table 4",
		role: "viewer" as const,
		isAnonymous: true,
		joinedAt: new Date().toISOString(),
		...overrides,
	};
}

afterEach(cleanup);

describe("starting a live session from Board Settings", () => {
	it('has "Guests can add and edit notes" ticked to begin with', () => {
		render(<BoardSettingsDrawer {...drawerProps()} />);
		const box = screen.getByLabelText(
			"Guests can add and edit notes",
		) as HTMLInputElement;
		expect(box.checked).toBe(true);
	});

	it('has "Allow anonymous guests" unticked to begin with', () => {
		render(<BoardSettingsDrawer {...drawerProps()} />);
		const box = screen.getByLabelText(
			"Allow anonymous guests",
		) as HTMLInputElement;
		expect(box.checked).toBe(false);
	});

	it("starts an hour-long session where guests can edit, if nothing is changed", () => {
		const onStartSession = vi.fn();
		render(<BoardSettingsDrawer {...drawerProps({ onStartSession })} />);
		fireEvent.click(screen.getByRole("button", { name: "Start Live Session" }));
		// (allowAnonymous, durationMinutes, guestsCanEdit)
		expect(onStartSession).toHaveBeenCalledExactlyOnceWith(false, 60, true);
	});

	it("passes on the host's choices", () => {
		const onStartSession = vi.fn();
		render(<BoardSettingsDrawer {...drawerProps({ onStartSession })} />);
		fireEvent.click(screen.getByLabelText("Allow anonymous guests"));
		fireEvent.click(screen.getByLabelText("Guests can add and edit notes"));
		fireEvent.change(screen.getByLabelText(/Duration/), {
			target: { value: "120" },
		});
		fireEvent.click(screen.getByRole("button", { name: "Start Live Session" }));
		expect(onStartSession).toHaveBeenCalledExactlyOnceWith(true, 120, false);
	});

	it("does not offer to start a session to a read-only member", () => {
		render(
			<BoardSettingsDrawer
				{...drawerProps({ isOwner: false, canEdit: false, role: "viewer" })}
			/>,
		);
		expect(
			screen.queryByRole("button", { name: "Start Live Session" }),
		).toBeNull();
	});
});

describe("a running live session in Board Settings", () => {
	it("shows the code and what guests are allowed to do", () => {
		render(
			<BoardSettingsDrawer
				{...drawerProps({ activeSession: activeSession() })}
			/>,
		);
		expect(screen.getByText("ABC234")).toBeTruthy();
		expect(screen.getByText(/Anonymous allowed/)).toBeTruthy();
		expect(screen.getByText(/Guests can edit/)).toBeTruthy();
	});

	it("says guests are read-only when they are", () => {
		render(
			<BoardSettingsDrawer
				{...drawerProps({
					activeSession: activeSession({
						defaultRole: "viewer",
						allowAnonymous: false,
					}),
				})}
			/>,
		);
		expect(screen.getByText(/Guests read-only/)).toBeTruthy();
		expect(screen.queryByText(/Anonymous allowed/)).toBeNull();
	});

	it('tags anonymous participants as "guest"', () => {
		render(
			<BoardSettingsDrawer
				{...drawerProps({
					activeSession: activeSession(),
					sessionParticipants: [
						participant(),
						participant({
							id: "p2",
							userId: "student-1",
							displayName: "Maria",
							isAnonymous: false,
						}),
					],
				})}
			/>,
		);
		expect(screen.getByText("Table 4")).toBeTruthy();
		expect(screen.getByText("Maria")).toBeTruthy();
		expect(screen.getAllByText("guest")).toHaveLength(1);
	});

	it("lets the host promote a guest to editor", () => {
		const onPromoteParticipant = vi.fn();
		render(
			<BoardSettingsDrawer
				{...drawerProps({
					activeSession: activeSession(),
					sessionParticipants: [participant()],
					onPromoteParticipant,
				})}
			/>,
		);
		const roleSelect = screen.getByDisplayValue("viewer");
		fireEvent.change(roleSelect, { target: { value: "editor" } });
		expect(onPromoteParticipant).toHaveBeenCalledExactlyOnceWith(
			"guest-1",
			"editor",
		);
	});

	it("does not let someone who is not the host change roles", () => {
		render(
			<BoardSettingsDrawer
				{...drawerProps({
					currentUserId: "someone-else",
					activeSession: activeSession(),
					sessionParticipants: [participant()],
					onPromoteParticipant: vi.fn(),
				})}
			/>,
		);
		expect(screen.queryByDisplayValue("viewer")).toBeNull();
	});

	it("asks before ending, then ends the session", () => {
		const onEndSession = vi.fn();
		render(
			<BoardSettingsDrawer
				{...drawerProps({ activeSession: activeSession(), onEndSession })}
			/>,
		);
		fireEvent.click(screen.getByRole("button", { name: /End Session/i }));
		expect(onEndSession).not.toHaveBeenCalled();
		fireEvent.click(screen.getByRole("button", { name: "End session" }));
		expect(onEndSession).toHaveBeenCalledOnce();
	});
});
