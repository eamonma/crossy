// The room's screen options in the store (PROTOCOL.md §4, §9b): what the room's TV shows on demand.
// A snapshot replaces them from `board.screenOptions` (absent reads as both off), a notice replaces
// them as it arrives, and a member's flip shows at once and is sent; the next notice or snapshot is
// the room's answer and wins.
import { describe, expect, it } from "vitest";
import type { Board, ClientMessage } from "@crossy/protocol";
import { GameStore } from "./gameStore";

function board(overrides: Partial<Board> = {}): Board {
  return {
    seq: 0,
    status: "ongoing",
    firstFillAt: null,
    completedAt: null,
    abandonedAt: null,
    cells: [],
    checkedWrongCells: [],
    checkCount: 0,
    participants: [],
    cursors: [],
    recentCommandIds: [],
    stats: null,
    ...overrides,
  };
}

function rig() {
  const sent: ClientMessage[] = [];
  const store = new GameStore({ transport: { send: (m) => sent.push(m) } });
  return { store, sent };
}

const welcome = (b: Board) =>
  ({
    type: "welcome",
    protocolVersion: 1,
    self: { userId: "u1", role: "solver" },
    board: b,
  }) as const;

describe("GameStore screen options (PROTOCOL.md §9b)", () => {
  it("§9b: both off before any snapshot, and when a snapshot from an older server omits them", () => {
    const { store } = rig();
    expect(store.screenOptions).toEqual({ openClues: false, joinCode: false });
    store.receive(welcome(board()));
    expect(store.screenOptions).toEqual({ openClues: false, joinCode: false });
  });

  it("§4: a snapshot replaces them, the invite code with them", () => {
    const { store } = rig();
    store.receive(
      welcome(
        board({
          screenOptions: {
            openClues: true,
            joinCode: true,
            inviteCode: "QX7RM2KD",
          },
        }),
      ),
    );
    expect(store.screenOptions).toEqual({
      openClues: true,
      joinCode: true,
      inviteCode: "QX7RM2KD",
    });
  });

  it("§9b: a notice replaces them as it arrives and bumps the store", () => {
    const { store } = rig();
    store.receive(welcome(board()));
    const before = store.getVersion();
    store.receive({ type: "screenOptions", openClues: true, joinCode: false });
    expect(store.screenOptions).toEqual({ openClues: true, joinCode: false });
    expect(store.getVersion()).toBeGreaterThan(before);
  });

  it("§9b: a flip shows at once and sends only the flag it changes; the room's answer wins", () => {
    const { store, sent } = rig();
    store.receive(welcome(board()));
    store.setScreenOptions({ joinCode: true });
    expect(sent.at(-1)).toEqual({ type: "setScreenOptions", joinCode: true });
    expect(store.screenOptions.joinCode).toBe(true);
    // Someone else turned the join code off before this flip landed: the notice wins.
    store.receive({ type: "screenOptions", openClues: false, joinCode: false });
    expect(store.screenOptions.joinCode).toBe(false);
  });

  it("§9b: refused before the first snapshot and outside an ongoing game", () => {
    const { store, sent } = rig();
    store.setScreenOptions({ openClues: true });
    expect(sent).toEqual([]);
    store.receive(welcome(board({ status: "completed" })));
    store.setScreenOptions({ openClues: true });
    expect(sent).toEqual([]);
    expect(store.screenOptions.openClues).toBe(false);
  });
});
