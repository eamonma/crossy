// The store's room feed: the room's replay (`board.playback`, the `playback` notice) and its screen
// count (`board.screens`, the `screens` notice) pass through the store untouched, for whoever
// follows the room (src/party). The store keeps no playback state of its own and never bumps the
// board for them; it only remembers the last of each so a follower that mounts late starts from
// where the room is (PROTOCOL.md §9a "What a client may assume", §12b `board.screens`).
import { describe, expect, it } from "vitest";
import type {
  Board,
  ClientMessage,
  PlaybackNotice,
  RoomPlayback,
} from "@crossy/protocol";
import { GameStore } from "./gameStore";
import type { RoomFeedFrame } from "./gameStore";

function board(overrides: Partial<Board> = {}): Board {
  return {
    seq: 0,
    status: "completed",
    firstFillAt: null,
    completedAt: "2026-12-15T00:00:00Z",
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

const room: RoomPlayback = {
  rev: 3,
  touchRev: 3,
  fp: "12-0a1b2c3d",
  row: 4,
  state: "playing",
  by: "u2",
};

const notice = (rev: number, row: number): PlaybackNotice => ({
  type: "playback",
  rev,
  touchRev: rev,
  fp: "12-0a1b2c3d",
  row,
  state: "paused",
  by: "u2",
  via: "press",
  nonce: `n${rev}`,
});

function rig() {
  const sent: ClientMessage[] = [];
  const store = new GameStore({ transport: { send: (m) => sent.push(m) } });
  return { store, sent };
}

describe("the room feed passes the replay through untouched", () => {
  it("§9a: a welcome relays its playback and screens as one snapshot frame", () => {
    const { store } = rig();
    const heard: RoomFeedFrame[] = [];
    store.subscribeRoomFeed((f) => heard.push(f));
    store.receive({
      type: "welcome",
      protocolVersion: 1,
      self: { userId: "u1", role: "solver" },
      board: board({ playback: room, screens: 1 }),
    });
    expect(heard).toEqual([{ type: "snapshot", playback: room, screens: 1 }]);
  });

  it("§9a: a snapshot from an older server, with neither field, reads as no playback and no screens", () => {
    const { store } = rig();
    const heard: RoomFeedFrame[] = [];
    store.subscribeRoomFeed((f) => heard.push(f));
    store.receive({ type: "sync", board: board() });
    expect(heard).toEqual([{ type: "snapshot", playback: null, screens: 0 }]);
  });

  it("§9a, §12b: playback and screens notices are relayed as they arrived, and never bump the board", () => {
    const { store } = rig();
    store.receive({ type: "sync", board: board() });
    const version = store.getVersion();
    const heard: RoomFeedFrame[] = [];
    store.subscribeRoomFeed((f) => heard.push(f));
    heard.length = 0;
    store.receive(notice(4, 7));
    store.receive({ type: "screens", count: 2 });
    expect(heard).toEqual([notice(4, 7), { type: "screens", count: 2 }]);
    expect(store.getVersion()).toBe(version);
  });

  it("§9a: a late subscriber hears the last snapshot, then the last notice of each kind since it", () => {
    const { store } = rig();
    store.receive({
      type: "sync",
      board: board({ playback: room, screens: 0 }),
    });
    store.receive(notice(4, 7));
    store.receive(notice(5, 8));
    store.receive({ type: "screens", count: 1 });
    const heard: RoomFeedFrame[] = [];
    store.subscribeRoomFeed((f) => heard.push(f));
    expect(heard).toEqual([
      { type: "snapshot", playback: room, screens: 0 },
      notice(5, 8),
      { type: "screens", count: 1 },
    ]);
  });

  it("§9a: a new snapshot replaces what came before it, notices included", () => {
    const { store } = rig();
    store.receive({ type: "sync", board: board({ playback: room }) });
    store.receive(notice(4, 7));
    store.receive({ type: "sync", board: board({ playback: null }) });
    const heard: RoomFeedFrame[] = [];
    store.subscribeRoomFeed((f) => heard.push(f));
    expect(heard).toEqual([{ type: "snapshot", playback: null, screens: 0 }]);
  });

  it("a subscriber before any snapshot hears nothing until one lands", () => {
    const { store } = rig();
    const heard: RoomFeedFrame[] = [];
    store.subscribeRoomFeed((f) => heard.push(f));
    expect(heard).toEqual([]);
  });

  it("unsubscribing stops the relay", () => {
    const { store } = rig();
    const heard: RoomFeedFrame[] = [];
    const off = store.subscribeRoomFeed((f) => heard.push(f));
    off();
    store.receive(notice(1, 0));
    expect(heard).toEqual([]);
  });

  it("§9a: sendPlayback puts the movePlayback on the wire exactly as given", () => {
    const { store, sent } = rig();
    store.receive({
      type: "welcome",
      protocolVersion: 1,
      self: { userId: "u1", role: "solver" },
      board: board(),
    });
    store.sendPlayback({
      type: "movePlayback",
      fp: "12-0a1b2c3d",
      row: 3,
      state: "playing",
      via: "press",
      nonce: "t1",
    });
    expect(sent).toEqual([
      {
        type: "movePlayback",
        fp: "12-0a1b2c3d",
        row: 3,
        state: "playing",
        via: "press",
        nonce: "t1",
      },
    ]);
  });
});
