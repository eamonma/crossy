// The flare in the store (PROTOCOL.md §5, §6, §9; design/solve/FLARE.md F4, F7, F16): presence, like
// a reaction. The store sends a `flare` as given, never moves a cursor for one, relays each notice
// to the view and keeps nothing, so no snapshot can carry or resurrect a flare.
import { describe, expect, it } from "vitest";
import type { Board, ClientMessage, FlareNotice } from "@crossy/protocol";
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

const notice: FlareNotice = {
  type: "flare",
  userId: "u2",
  cell: 8,
  direction: "across",
};

describe("GameStore flare: sending (PROTOCOL.md §5, §9)", () => {
  it("F4: sends exactly {type, cell, direction} and moves no cursor", () => {
    const { store, sent } = rig();
    store.receive(welcome(board()));
    sent.length = 0;
    store.flare(8, "across");
    expect(sent).toEqual([{ type: "flare", cell: 8, direction: "across" }]);
    expect(store.cursors.size).toBe(0);
  });

  it("§9: refused before the first snapshot and outside an ongoing game", () => {
    const { store, sent } = rig();
    store.flare(8, "across");
    expect(sent).toEqual([]);
    store.receive(welcome(board({ status: "completed" })));
    sent.length = 0;
    store.flare(8, "across");
    expect(sent).toEqual([]);
  });

  it("§9: refused while reconnecting, where the socket is not past its hello", () => {
    const { store, sent } = rig();
    store.receive(welcome(board()));
    store.connectionLost();
    sent.length = 0;
    store.flare(8, "across");
    expect(sent).toEqual([]);
  });
});

describe("GameStore flare: receiving (PROTOCOL.md §6, §9)", () => {
  it("F7: a notice reaches every listener as decoded and changes no board state", () => {
    const { store } = rig();
    store.receive(welcome(board()));
    const heard: FlareNotice[] = [];
    store.subscribeFlare((f) => heard.push(f));
    const version = store.getVersion();
    store.receive(notice);
    expect(heard).toEqual([notice]);
    expect(store.getVersion()).toBe(version);
    expect(store.cursors.size).toBe(0);
  });

  it("F16: nothing is kept, so a listener that subscribes later hears nothing", () => {
    const { store } = rig();
    store.receive(welcome(board()));
    store.receive(notice);
    const heard: FlareNotice[] = [];
    store.subscribeFlare((f) => heard.push(f));
    store.receive(welcome(board()));
    expect(heard).toEqual([]);
  });

  it("unsubscribing stops the relay", () => {
    const { store } = rig();
    const heard: FlareNotice[] = [];
    const off = store.subscribeFlare((f) => heard.push(f));
    off();
    store.receive(notice);
    expect(heard).toEqual([]);
  });
});
