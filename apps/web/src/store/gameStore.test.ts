// Store behaviors the client-store vectors deliberately leave to the client: the
// conflict-flash trigger (PROTOCOL.md section 8: view animation, so the vectors
// exclude it; the store still owns detecting it), the Wave 2.1d terminal-state rule
// (mutation freezes locally and never reaches the wire), and the transport-drop
// transition into reconnecting.
import { describe, expect, it } from "vitest";
import type { Board, CellSetMessage, ClientMessage } from "@crossy/protocol";
import { GameStore } from "./gameStore";
import type { ConflictFlash } from "./gameStore";

function board(overrides: Partial<Board> = {}): Board {
  return {
    seq: 0,
    status: "ongoing",
    firstFillAt: null,
    completedAt: null,
    abandonedAt: null,
    cells: Array.from({ length: 20 }, () => ({ v: null, by: null })),
    checkedWrongCells: [],
    checkCount: 0,
    participants: [],
    cursors: [],
    recentCommandIds: [],
    stats: null,
    ...overrides,
  };
}

function cellSet(overrides: Partial<CellSetMessage>): CellSetMessage {
  return {
    type: "cellSet",
    seq: 1,
    cell: 0,
    value: "A",
    by: "u-other",
    commandId: "c-other",
    at: "2026-07-07T00:00:00Z",
    ...overrides,
  };
}

interface Harness {
  store: GameStore;
  sent: ClientMessage[];
  flashes: ConflictFlash[];
}

/** A store brought live via a welcome (self is "me"), with sends and flashes recorded. */
function makeStore(welcomeBoard: Board): Harness {
  const sent: ClientMessage[] = [];
  const store = new GameStore({
    transport: { send: (message) => sent.push(message) },
  });
  const flashes: ConflictFlash[] = [];
  store.subscribeFlash((flash) => flashes.push(flash));
  store.receive({
    type: "welcome",
    protocolVersion: 1,
    self: { userId: "me", role: "solver" },
    board: welcomeBoard,
  });
  return { store, sent, flashes };
}

describe("conflict flash trigger (PROTOCOL.md section 8, D02)", () => {
  it("flashes when another user's cellSet changes a non-null value you render", () => {
    const cells = board().cells.map((c, i) =>
      i === 3 ? { v: "A", by: "me" } : c,
    );
    const { store, flashes } = makeStore(board({ cells }));
    store.receive(cellSet({ seq: 1, cell: 3, value: "B", by: "u2" }));
    expect(flashes).toEqual([{ cell: 3, by: "u2" }]);
    expect(store.renderValue(3)).toBe("B");
  });

  it("flashes on an erase: another user's clear of your rendered letter is never silent", () => {
    const cells = board().cells.map((c, i) =>
      i === 3 ? { v: "A", by: "me" } : c,
    );
    const { store, flashes } = makeStore(board({ cells }));
    store.receive(cellSet({ seq: 1, cell: 3, value: null, by: "u2" }));
    expect(flashes).toEqual([{ cell: 3, by: "u2" }]);
    expect(store.renderValue(3)).toBe(null);
  });

  it("does not flash when another user fills a cell you render as empty", () => {
    const { store, flashes } = makeStore(board());
    store.receive(cellSet({ seq: 1, cell: 3, value: "B", by: "u2" }));
    expect(flashes).toEqual([]);
    expect(store.renderValue(3)).toBe("B");
  });

  it("does not flash on your own echo (commandId match clears the overlay instead, INV-10)", () => {
    const { store, flashes } = makeStore(board());
    store.placeLetter(3, "A", "c1");
    store.receive(
      cellSet({ seq: 1, cell: 3, value: "A", by: "me", commandId: "c1" }),
    );
    expect(flashes).toEqual([]);
    expect(store.overlay).toEqual([]);
  });

  it("does not flash when a still-pending overlay entry masks the change (render is unchanged)", () => {
    const { store, flashes } = makeStore(board());
    store.placeLetter(3, "K", "c-mine");
    store.receive(cellSet({ seq: 1, cell: 3, value: "B", by: "u2" }));
    // The overlay still renders K on top of the sequenced B, so nothing visible changed.
    expect(store.renderValue(3)).toBe("K");
    expect(flashes).toEqual([]);
  });
});

describe("terminal states freeze mutation locally (ROADMAP Wave 2.1d; INV-4 scope)", () => {
  it("refuses placeLetter after completed: no overlay entry, nothing reaches the wire", () => {
    const { store, sent } = makeStore(board({ status: "completed" }));
    store.placeLetter(3, "A", "c1");
    expect(store.overlay).toEqual([]);
    expect(sent).toEqual([]);
  });

  it("refuses clearCell after abandoned: no overlay entry, nothing reaches the wire", () => {
    const { store, sent } = makeStore(board({ status: "abandoned" }));
    store.clearCell(3, "c1");
    expect(store.overlay).toEqual([]);
    expect(sent).toEqual([]);
  });

  it("an in-order gameCompleted freezes mutation and applies stats", () => {
    const { store, sent } = makeStore(board({ seq: 5 }));
    store.receive({
      type: "gameCompleted",
      seq: 6,
      at: "2026-07-07T01:00:00Z",
      stats: {
        solveTimeSeconds: 60,
        totalEvents: 5,
        participantCount: 2,
        checkCount: 0,
      },
    });
    expect(store.status).toBe("completed");
    expect(store.seq).toBe(6);
    expect(store.stats?.participantCount).toBe(2);
    store.placeLetter(0, "A", "c1");
    expect(sent).toEqual([]);
  });
});

describe("the finishing square (the finish wake's input; INV-3 live edge)", () => {
  const completed = (seq: number) =>
    ({
      type: "gameCompleted",
      seq,
      at: "2026-07-07T01:00:00Z",
      stats: {
        solveTimeSeconds: 60,
        totalEvents: seq - 1,
        participantCount: 1,
        checkCount: 0,
      },
    }) as const;

  it("INV-3: a gameCompleted heard live names the square whose cellSet finished the board", () => {
    const { store } = makeStore(board());
    store.receive(cellSet({ seq: 1, cell: 7, value: "A" }));
    store.receive(cellSet({ seq: 2, cell: 12, value: "B" }));
    expect(store.finalCell).toBeNull();
    store.receive(completed(3));
    expect(store.finalCell).toBe(12);
  });

  it("INV-3: a finish learned from a snapshot (a resync, a revisit) names none", () => {
    const { store } = makeStore(board());
    store.receive(cellSet({ seq: 1, cell: 7, value: "A" }));
    store.receive({
      type: "sync",
      board: board({
        seq: 4,
        status: "completed",
        completedAt: "2026-07-07T01:00:00Z",
      }),
    });
    expect(store.status).toBe("completed");
    expect(store.finalCell).toBeNull();
  });

  it("INV-3: a cellSet that a snapshot replaced is never taken for the finishing one", () => {
    const { store } = makeStore(board());
    store.receive(cellSet({ seq: 1, cell: 7, value: "A" }));
    store.receive({ type: "sync", board: board({ seq: 5 }) });
    store.receive(completed(6));
    expect(store.finalCell).toBeNull();
  });
});

describe("connection loss (PROTOCOL.md section 7: reconnecting)", () => {
  it("a transport drop goes reconnecting and preserves the overlay for the re-send", () => {
    const { store } = makeStore(board());
    store.placeLetter(3, "K", "c-live");
    store.connectionLost();
    expect(store.sync).toBe("reconnecting");
    expect(store.overlay).toEqual([
      { commandId: "c-live", cell: 3, value: "K" },
    ]);
  });

  it("normalizes letters ASCII-only before sending (INV-1)", () => {
    const { store, sent } = makeStore(board());
    store.placeLetter(3, "k", "c1");
    expect(sent).toEqual([
      { type: "placeLetter", commandId: "c1", cell: 3, value: "K" },
    ]);
  });
});

describe("honest initial connect and pre-welcome input gate (PROTOCOL.md section 7)", () => {
  it("a freshly opened game starts connecting, not reconnecting (no welcome yet)", () => {
    const store = new GameStore({ transport: { send: () => undefined } });
    expect(store.sync).toBe("connecting");
  });

  it("refuses local mutations before the first welcome: no overlay, nothing reaches the wire", () => {
    const sent: ClientMessage[] = [];
    const store = new GameStore({ transport: { send: (m) => sent.push(m) } });
    store.placeLetter(3, "A", "c1");
    store.clearCell(4, "c2");
    expect(store.overlay).toEqual([]);
    expect(sent).toEqual([]);
  });

  it("unlocks input once the first welcome makes the store live", () => {
    const { store, sent } = makeStore(board());
    expect(store.sync).toBe("live");
    store.placeLetter(3, "A", "c1");
    expect(store.overlay).toEqual([{ commandId: "c1", cell: 3, value: "A" }]);
    expect(sent).toEqual([
      { type: "placeLetter", commandId: "c1", cell: 3, value: "A" },
    ]);
  });
});

describe("first-fill timing on the delta path (PROTOCOL.md section 6; the derived timer, gameTime.ts)", () => {
  const T1 = "2026-07-07T19:02:11Z";

  it("starts the timer on the delta: the first fill's cellSet sets firstFillAt without waiting for a snapshot", () => {
    const { store } = makeStore(board({ seq: 0, firstFillAt: null }));
    expect(store.firstFillAt).toBe(null);
    store.receive(
      cellSet({ seq: 1, cell: 0, value: "A", by: "u1", firstFillAt: T1 }),
    );
    expect(store.firstFillAt).toBe(T1);
  });

  it("is set once: a later fill's cellSet without firstFillAt does not move the origin (PROTOCOL.md section 6)", () => {
    const { store } = makeStore(board({ seq: 0, firstFillAt: null }));
    store.receive(
      cellSet({ seq: 1, cell: 0, value: "A", by: "u1", firstFillAt: T1 }),
    );
    store.receive(cellSet({ seq: 2, cell: 1, value: "B", by: "u2" }));
    expect(store.firstFillAt).toBe(T1);
    expect(store.seq).toBe(2);
  });

  it("reconnect keeps the origin: a welcome snapshot after the first fill reports the same firstFillAt (PROTOCOL.md section 7)", () => {
    const { store } = makeStore(board({ seq: 0, firstFillAt: null }));
    store.receive(
      cellSet({ seq: 1, cell: 0, value: "A", by: "u1", firstFillAt: T1 }),
    );
    store.connectionLost();
    const cells = board().cells.map((c, i) =>
      i === 0 ? { v: "A", by: "u1" } : c,
    );
    store.receive({
      type: "welcome",
      protocolVersion: 1,
      self: { userId: "me", role: "solver" },
      board: board({ seq: 1, firstFillAt: T1, cells }),
    });
    expect(store.firstFillAt).toBe(T1);
    expect(store.sync).toBe("live");
  });

  it("is idempotent on redelivery: a stale first-fill cellSet re-applies neither the origin nor the seq (PROTOCOL.md section 7)", () => {
    const { store } = makeStore(board({ seq: 0, firstFillAt: null }));
    store.receive(
      cellSet({ seq: 1, cell: 0, value: "A", by: "u1", firstFillAt: T1 }),
    );
    store.receive(
      cellSet({ seq: 1, cell: 0, value: "A", by: "u1", firstFillAt: T1 }),
    );
    expect(store.firstFillAt).toBe(T1);
    expect(store.seq).toBe(1);
  });
});

// The store's outbound cursor relay (PROTOCOL.md sections 5 and 9). The store is role-agnostic:
// it sends the ephemeral moveCursor and refuses only before the first snapshot. The 10/s throttle
// and the spectator suppression (PROTOCOL.md section 5) are the live view's job (LiveApp), so they
// are out of the store's scope and not asserted here.
describe("moveCursor relay (PROTOCOL.md sections 5, 9)", () => {
  it("sends a moveCursor frame once the store is live", () => {
    const { store, sent } = makeStore(board());
    store.moveCursor(4, "across");
    expect(sent).toEqual([
      { type: "moveCursor", cell: 4, direction: "across" },
    ]);
  });

  it("refuses to send before the first snapshot (connecting): no authoritative board yet", () => {
    const sent: ClientMessage[] = [];
    const store = new GameStore({
      transport: { send: (message) => sent.push(message) },
    });
    store.moveCursor(4, "across");
    expect(sent).toEqual([]);
  });

  it("is ephemeral: sending a cursor mutates no store state, so views do not re-render", () => {
    const { store } = makeStore(board());
    const before = store.getVersion();
    store.moveCursor(7, "down");
    expect(store.getVersion()).toBe(before);
  });

  // The session holds cursors in memory only, so a redeploy forgets them. A person who sits still
  // through it must still be placed on every other screen once they are back.
  const welcome = (role: "solver" | "spectator" = "solver") =>
    ({
      type: "welcome",
      protocolVersion: 1,
      self: { userId: "me", role },
      board: board(),
    }) as const;

  it("re-sends the current cursor after a reconnect welcome, with no move", () => {
    const { store, sent } = makeStore(board());
    store.moveCursor(4, "across");
    store.connectionLost();
    sent.length = 0;
    store.receive(welcome());
    expect(sent).toEqual([
      { type: "moveCursor", cell: 4, direction: "across" },
    ]);
  });

  it("holds a move made while reconnecting and sends the newest after the welcome, never before the hello", () => {
    const { store, sent } = makeStore(board());
    store.moveCursor(4, "across");
    store.connectionLost();
    sent.length = 0;
    store.moveCursor(9, "down");
    expect(sent).toEqual([]);
    store.receive(welcome());
    expect(sent).toEqual([{ type: "moveCursor", cell: 9, direction: "down" }]);
  });

  it("re-sends nothing after a welcome when no cursor was ever set", () => {
    const { store, sent } = makeStore(board());
    store.connectionLost();
    sent.length = 0;
    store.receive(welcome());
    expect(sent).toEqual([]);
  });

  it("re-sends nothing when the welcome says this user is now a spectator (PROTOCOL.md section 5)", () => {
    const { store, sent } = makeStore(board());
    store.moveCursor(4, "across");
    store.connectionLost();
    sent.length = 0;
    store.receive(welcome("spectator"));
    expect(sent).toEqual([]);
  });

  it("does not re-send on a resync snapshot: the socket never dropped, so the session still has it", () => {
    const { store, sent } = makeStore(board());
    store.moveCursor(4, "across");
    sent.length = 0;
    store.receive({ type: "sync", board: board() });
    expect(sent).toEqual([]);
  });
});

// The outbound room check (PROTOCOL.md sections 5 and 10; D27) and its rejection posture
// (design doc room-actions-control.md R2): the command mints a commandId like any mutation
// but owns no cell, so it never enters the overlay, and a rejection has nothing to clear.
describe("checkPuzzle send intent (PROTOCOL.md sections 5, 10; D27)", () => {
  it("sends checkPuzzle with a minted commandId and no overlay entry (a check owns no cell)", () => {
    const sent: ClientMessage[] = [];
    const store = new GameStore({
      transport: { send: (message) => sent.push(message) },
      newCommandId: () => "cmd-check",
    });
    store.receive({
      type: "welcome",
      protocolVersion: 1,
      self: { userId: "me", role: "solver" },
      board: board(),
    });
    store.checkPuzzle();
    expect(sent).toEqual([{ type: "checkPuzzle", commandId: "cmd-check" }]);
    expect(store.overlay).toEqual([]);
  });

  it("refuses before the first welcome (connecting): no authoritative board to check yet", () => {
    const sent: ClientMessage[] = [];
    const store = new GameStore({
      transport: { send: (message) => sent.push(message) },
    });
    store.checkPuzzle();
    expect(sent).toEqual([]);
  });

  it("refuses in a terminal state: GAME_NOT_ONGOING never reaches the wire (INV-4 scope)", () => {
    const { store, sent } = makeStore(board({ status: "completed" }));
    const sends = sent.length;
    store.checkPuzzle();
    expect(sent.length).toBe(sends);
  });

  it("a non-fatal GRID_NOT_FULL rejection for a checkPuzzle commandId is a silent no-op (R2; PROTOCOL.md section 11)", () => {
    const { store } = makeStore(board());
    // An unrelated letter is pending: the rejection must not clear it, because the
    // checkPuzzle commandId has no overlay entry to match (INV-10 stays intact).
    store.placeLetter(2, "A", "cmd-letter");
    const version = store.getVersion();
    store.receive({
      type: "error",
      code: "GRID_NOT_FULL",
      message: "grid is not full",
      fatal: false,
      commandId: "cmd-check",
    });
    expect(store.overlay).toEqual([
      { commandId: "cmd-letter", cell: 2, value: "A" },
    ]);
    expect(store.sync).toBe("live");
    // Nothing changed, so views did not re-render: the design posture is silence (the
    // room's own state shows why the check was refused).
    expect(store.getVersion()).toBe(version);
  });
});

// The grid-full gate's read surface (design doc R9): fullness derives from SEQUENCED state
// only, mirroring the server's own gate, so a just-typed optimistic letter does not count.
describe("sequencedValue reads sequenced state only (R9; PROTOCOL.md section 10 gate parity)", () => {
  it("ignores a pending optimistic overlay entry that renderValue would paint", () => {
    const { store } = makeStore(board());
    store.placeLetter(5, "Q");
    expect(store.renderValue(5)).toBe("Q");
    expect(store.sequencedValue(5)).toBeNull();
  });

  it("reads the confirmed value once the echo lands", () => {
    const { store } = makeStore(board());
    store.placeLetter(5, "Q", "cmd-q");
    store.receive(
      cellSet({ seq: 1, cell: 5, value: "Q", by: "me", commandId: "cmd-q" }),
    );
    expect(store.sequencedValue(5)).toBe("Q");
  });
});

describe("mark clearing replaces the set, never mutates it (PROTOCOL.md section 10; memo safety)", () => {
  it("a clearing cellSet yields a new checkedWrong identity, so identity-memoized consumers repaint", () => {
    const { store } = makeStore(
      board({
        cells: [
          { v: "Z", by: "u-other" },
          ...Array.from({ length: 19 }, () => ({ v: null, by: null })),
        ],
        checkedWrongCells: [0],
        checkCount: 1,
      }),
    );
    const before = store.checkedWrongCells;
    store.receive(cellSet({ seq: 1, cell: 0, value: "Q" }));
    expect(store.checkedWrongCells.has(0)).toBe(false);
    expect(store.checkedWrongCells).not.toBe(before);
    expect(before.has(0)).toBe(true);
  });

  it("a same-value no-op keeps the mark and the identity (section 10: the mark is still true)", () => {
    const { store } = makeStore(
      board({
        cells: [
          { v: "Z", by: "u-other" },
          ...Array.from({ length: 19 }, () => ({ v: null, by: null })),
        ],
        checkedWrongCells: [0],
        checkCount: 1,
      }),
    );
    const before = store.checkedWrongCells;
    store.receive(cellSet({ seq: 1, cell: 0, value: "Z" }));
    expect(store.checkedWrongCells.has(0)).toBe(true);
    expect(store.checkedWrongCells).toBe(before);
  });
});

describe("live fills, relayed for the milestone glance", () => {
  it("relays each live cellSet with the squares that held a letter before it", () => {
    const cells = board().cells.map((c, i) =>
      i === 2 ? { v: "A", by: "u2" } : c,
    );
    const { store } = makeStore(board({ cells }));
    const heard: { cell: number; filled: boolean; before: number[] }[] = [];
    store.subscribeLiveFill((f) =>
      heard.push({
        cell: f.cell,
        filled: f.filled,
        before: [...f.before].sort((a, b) => a - b),
      }),
    );
    store.receive(cellSet({ seq: 1, cell: 0, value: "B" }));
    store.receive(cellSet({ seq: 2, cell: 2, value: null, commandId: "c2" }));
    expect(heard).toEqual([
      { cell: 0, filled: true, before: [2] },
      { cell: 2, filled: false, before: [0, 2] },
    ]);
  });

  it("never relays a snapshot's board", () => {
    const { store } = makeStore(board());
    const heard: unknown[] = [];
    store.subscribeLiveFill((f) => heard.push(f));
    const cells = board().cells.map((c, i) =>
      i < 5 ? { v: "A", by: "u2" } : c,
    );
    store.receive({ type: "sync", board: board({ cells }) });
    expect(heard).toEqual([]);
  });
});

describe("presence notices (PROTOCOL.md section 6), relayed for the header's join blink", () => {
  const friend = {
    userId: "u-friend",
    displayName: "Friend",
    avatarUrl: null,
    color: "#3e63dd",
    role: "solver" as const,
  };

  it("relays a playerConnected and a playerDisconnected, in order", () => {
    const { store } = makeStore(board());
    const heard: { kind: string; userId: string }[] = [];
    store.subscribePresence((p) => heard.push(p));
    store.receive({ type: "playerConnected", ...friend });
    store.receive({ type: "playerDisconnected", userId: "u-friend" });
    expect(heard).toEqual([
      { kind: "connected", userId: "u-friend" },
      { kind: "disconnected", userId: "u-friend" },
    ]);
  });

  it("never relays a snapshot's roster: the first welcome, a reconnect's welcome, a sync", () => {
    const { store } = makeStore(board());
    const heard: unknown[] = [];
    store.subscribePresence((p) => heard.push(p));
    store.connectionLost();
    const roster = [{ ...friend, connected: true }];
    store.receive({
      type: "welcome",
      protocolVersion: 1,
      self: { userId: "me", role: "solver" },
      board: board({ participants: roster }),
    });
    store.receive({ type: "sync", board: board({ participants: roster }) });
    expect(store.participants.map((p) => p.userId)).toEqual(["u-friend"]);
    expect(heard).toEqual([]);
  });

  it("hands out a new roster on every arrival and departure, never the old one changed in place", () => {
    // The party TV memoizes on the roster's identity: one changed in place left everyone who
    // arrived after the TV's snapshot off its roll and its board.
    const { store } = makeStore(board());
    const before = store.participants;
    store.receive({ type: "playerConnected", ...friend });
    const joined = store.participants;
    expect(joined).not.toBe(before);
    expect(before.map((p) => p.userId)).not.toContain("u-friend");
    expect(joined.map((p) => p.userId)).toContain("u-friend");
    store.receive({ type: "playerDisconnected", userId: "u-friend" });
    const left = store.participants;
    expect(left).not.toBe(joined);
    expect(joined.find((p) => p.userId === "u-friend")?.connected).toBe(true);
    expect(left.find((p) => p.userId === "u-friend")?.connected).toBe(false);
    store.receive({ type: "playerConnected", ...friend });
    expect(store.participants).not.toBe(left);
    expect(left.find((p) => p.userId === "u-friend")?.connected).toBe(false);
  });

  it("repaints somebody here whose colour changed, and says nobody came in (PROTOCOL.md §12g)", () => {
    const { store } = makeStore(board());
    const heard: unknown[] = [];
    store.receive({ type: "playerConnected", ...friend });
    store.subscribePresence((p) => heard.push(p));
    store.receive({ type: "playerConnected", ...friend, color: "#000005" });
    const colour = () =>
      store.participants.find((p) => p.userId === "u-friend")?.color;
    expect(colour()).toBe("#000005");
    store.recolour("u-friend", "#000007");
    expect(colour()).toBe("#000007");
    expect(heard).toEqual([]);
    // One who had gone and is back did come in.
    store.receive({ type: "playerDisconnected", userId: "u-friend" });
    store.receive({ type: "playerConnected", ...friend });
    expect(heard).toHaveLength(2);
  });

  it("stops relaying once unsubscribed", () => {
    const { store } = makeStore(board());
    const heard: unknown[] = [];
    const off = store.subscribePresence((p) => heard.push(p));
    off();
    store.receive({ type: "playerConnected", ...friend });
    expect(heard).toEqual([]);
  });
});

describe("pencil on the wire (PROTOCOL.md §5; D33)", () => {
  it("an ink placeLetter and a clear carry no pencil key; only a pencil write sends pencil: true", () => {
    const { store, sent } = makeStore(board());
    store.placeLetter(0, "a", "c-ink");
    store.placeLetter(1, "b", "c-pencil", true);
    store.clearCell(1, "c-clear");
    expect(sent).toEqual([
      { type: "placeLetter", commandId: "c-ink", cell: 0, value: "A" },
      {
        type: "placeLetter",
        commandId: "c-pencil",
        cell: 1,
        value: "B",
        pencil: true,
      },
      { type: "clearCell", commandId: "c-clear", cell: 1 },
    ]);
    expect(store.renderPencil(0)).toBe(false);
    expect(store.renderPencil(1)).toBe(false);
  });
});

describe("react relay with count (PROTOCOL.md §5, §9; the finish spam)", () => {
  it("sends count only above 1, so a tap's frame is the bytes it always was", () => {
    const { store, sent } = makeStore(board({ status: "completed" }));
    sent.length = 0;
    store.react("🔥", 0);
    store.react("🔥", 0, 1);
    store.react("🔥", 0, 12);
    expect(sent).toStrictEqual([
      { type: "react", emoji: "🔥", cell: 0 },
      { type: "react", emoji: "🔥", cell: 0 },
      { type: "react", emoji: "🔥", cell: 0, count: 12 },
    ]);
  });

  it("relays a received count to the view (receive-any: absent is one sticker)", () => {
    const { store } = makeStore(board());
    const got: unknown[] = [];
    store.subscribeReaction((r) => got.push(r));
    store.receive({
      type: "reaction",
      userId: "u2",
      emoji: "🔥",
      cell: 0,
      count: 9,
    });
    expect(got).toStrictEqual([
      { type: "reaction", userId: "u2", emoji: "🔥", cell: 0, count: 9 },
    ]);
  });
});
