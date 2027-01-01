// Screen seats through the actor (PROTOCOL.md §4, §9a, §12b). Pure unit tests over a real
// GameActor with recording connections and a recording persistence port: a seat's sockets receive
// every broadcast but never enter presence or the electorate; `board.screens` rises at once, falls
// after the settle and evicts a seat's fourth socket with 4001; pacing goes by the announced count;
// and an entitled seat's cue reaches the step. The integration suite proves the same over sockets.

import { describe, expect, it, vi } from "vitest";
import type { CellSet } from "@crossy/engine";
import type { ServerMessage, Stats } from "@crossy/protocol";
import { GameActor } from "./actor";
import type { Connection, SeatConnection } from "./actor";
import { hydrateGame } from "./hydrate";
import type {
  CheckEventRow,
  GamePersistence,
  StateSnapshot,
  VoteEventRow,
} from "./writer";

class RecordingPersistence implements GamePersistence {
  async flush(): Promise<void> {}

  async flushTerminal(
    _gameId: string,
    _events: readonly CellSet[],
    _checks: readonly CheckEventRow[],
    _voteEvents: readonly VoteEventRow[],
    build: (
      participantCount: number,
      eventAtMs: readonly number[],
    ) => { snap: StateSnapshot; stats: Stats },
  ): Promise<Stats> {
    return build(1, []).stats;
  }
}

interface Rec extends Connection {
  frames: ServerMessage[];
}

function member(userId: string): Rec {
  const frames: ServerMessage[] = [];
  return { userId, role: "solver", frames, send: (f) => frames.push(f) };
}

interface SeatRec extends SeatConnection {
  frames: ServerMessage[];
  closes: { code: number; reason: string }[];
}

function seat(seatId: string, socketId: string): SeatRec {
  const frames: ServerMessage[] = [];
  const closes: { code: number; reason: string }[] = [];
  return {
    seatId,
    socketId,
    frames,
    closes,
    send: (f) => frames.push(f),
    close: (code, reason) => closes.push({ code, reason }),
    reread: () => Promise.resolve(),
  };
}

const SETTLE_MS = 20;

/** A 1x2 game with cell 0 filled, so one placeLetter at cell 1 completes it. */
function makeActor(): GameActor {
  return new GameActor(
    "game-1",
    hydrateGame(
      { rows: 1, cols: 2, blocks: [], solution: ["A", "B"] },
      {
        status: "ongoing",
        board: [
          { v: "A", by: "u1" },
          { v: null, by: null },
        ],
        lastSeq: 1,
        firstFillAt: "2026-12-15T00:00:00.000Z",
        completedAt: null,
        abandonedAt: null,
        stats: null,
        recentCommandIds: [],
      },
    ),
    new RecordingPersistence(),
    () => new Date("2026-12-15T00:01:00.000Z"),
    {
      flushEventThreshold: 100,
      flushIntervalMs: 600_000,
      screensSettleMs: SETTLE_MS,
    },
  );
}

const screensOf = (frames: readonly ServerMessage[]) =>
  frames.filter((f) => f.type === "screens");

const FP = "12-0a1b2c3d";
const press = (row: number, nonce: string) =>
  ({
    type: "movePlayback",
    fp: FP,
    row,
    state: "playing",
    via: "press",
    nonce,
  }) as const;
const cue = (row: number, since: number, nonce: string) =>
  ({
    type: "movePlayback",
    fp: FP,
    row,
    state: "playing",
    via: "cue",
    since,
    nonce,
  }) as const;

async function completed(actor: GameActor, by: Rec): Promise<void> {
  await actor.submit(by, {
    type: "placeLetter",
    commandId: "c-complete",
    cell: 1,
    value: "B",
  });
}

describe("actor: screen seats beside the members (PROTOCOL.md §12b)", () => {
  it("§12b: a seat receives every broadcast but is never a participant, a voter or a presence", async () => {
    const actor = makeActor();
    const a = member("u1");
    actor.addConnection(a);
    const tv = seat("s1", "t1");
    expect(actor.addSeat(tv, false)).toBe(true);

    actor.broadcastExcept(a, {
      type: "cursor",
      userId: "u1",
      cell: 0,
      direction: "across",
    });
    await completed(actor, a);

    expect(tv.frames.map((f) => f.type)).toEqual([
      "cursor",
      "cellSet",
      "gameCompleted",
    ]);
    expect([...actor.connectedUserIds()]).toEqual(["u1"]);
    expect(actor.boardFacts().connectedUserIds.size).toBe(1);
    expect(actor.connectionCount).toBe(2);
  });

  it("§12b: an entitled seat's first socket raises board.screens at once, to every connection, seats included", () => {
    const actor = makeActor();
    const a = member("u1");
    actor.addConnection(a);
    const tv = seat("s1", "t1");
    actor.addSeat(tv, true);
    expect(screensOf(a.frames)).toEqual([{ type: "screens", count: 1 }]);
    expect(screensOf(tv.frames)).toEqual([{ type: "screens", count: 1 }]);
    expect(actor.snapshotBoard([]).screens).toBe(1);

    const unentitled = seat("s2", "u1");
    actor.addSeat(unentitled, false);
    expect(screensOf(a.frames)).toHaveLength(1);
    expect(actor.snapshotBoard([]).screens).toBe(1);
  });

  it("§12b: a fall is announced only after the settle, and a TV back inside it sends nothing", ({
    onTestFinished,
  }) => {
    vi.useFakeTimers();
    onTestFinished(() => {
      vi.useRealTimers();
    });
    const actor = makeActor();
    const a = member("u1");
    actor.addConnection(a);
    const first = seat("s1", "t1");
    actor.addSeat(first, true);
    actor.removeSeat(first);
    expect(actor.snapshotBoard([]).screens).toBe(1);
    actor.addSeat(seat("s1", "t2"), true);
    vi.advanceTimersByTime(SETTLE_MS * 3);
    expect(screensOf(a.frames)).toEqual([{ type: "screens", count: 1 }]);

    const second = actor.seatConnections()[0]!;
    actor.removeSeat(second);
    vi.advanceTimersByTime(SETTLE_MS - 1);
    expect(actor.snapshotBoard([]).screens).toBe(1);
    vi.advanceTimersByTime(1);
    expect(screensOf(a.frames)).toEqual([
      { type: "screens", count: 1 },
      { type: "screens", count: 0 },
    ]);
    expect(actor.snapshotBoard([]).screens).toBe(0);
  });

  it("§12b: a seat's fourth socket closes its oldest with 4001, opened elsewhere", () => {
    const actor = makeActor();
    const sockets = ["t1", "t2", "t3", "t4"].map((id) => seat("s1", id));
    for (const s of sockets) actor.addSeat(s, true);
    expect(sockets[0]!.closes).toEqual([
      { code: 4001, reason: "opened elsewhere" },
    ]);
    expect(sockets.slice(1).every((s) => s.closes.length === 0)).toBe(true);
    expect(actor.seatConnections().map((s) => s.socketId)).toEqual([
      "t2",
      "t3",
      "t4",
    ]);
    // The evicted socket's own close later is a no-op: the seat stays counted.
    actor.removeSeat(sockets[0]!);
    expect(actor.snapshotBoard([]).screens).toBe(1);
  });

  it("§12b: completion entitles a connected seat and the count rises at once", () => {
    const actor = makeActor();
    const tv = seat("s1", "t1");
    actor.addSeat(tv, false);
    expect(actor.isSeatEntitled("s1")).toBe(false);
    actor.entitleSeat("s1", true);
    expect(actor.isSeatEntitled("s1")).toBe(true);
    expect(screensOf(tv.frames)).toEqual([{ type: "screens", count: 1 }]);
  });

  it("§12b: seat sockets keep the actor from idling, and the last one leaving starts the idle clock", () => {
    const actor = makeActor();
    const tv = seat("s1", "t1");
    actor.addSeat(tv, false);
    expect(actor.idleMillis(new Date())).toBeNull();
    actor.removeSeat(tv);
    expect(actor.idleMillis(new Date())).not.toBeNull();
  });

  it("§12b: an evicted actor refuses a seat, so the handshake re-resolves", () => {
    const actor = makeActor();
    actor.markEvicted();
    expect(actor.addSeat(seat("s1", "t1"), true)).toBe(false);
  });
});

describe("actor: pacing goes by board.screens (PROTOCOL.md §9a, §12b)", () => {
  it("§9a: with an entitled seat connected the seat paces: its cue is accepted and the member's is dropped", async () => {
    const actor = makeActor();
    const a = member("u1");
    actor.addConnection(a);
    await completed(actor, a);
    await actor.movePlayback(a, press(2, "p"), async () => true);
    const tv = seat("s1", "t1");
    actor.addSeat(tv, true);

    await actor.movePlayback(a, cue(3, 1, "member-cue"), async () => true);
    await actor.seatMovePlayback(tv, cue(4, 1, "seat-cue"));

    const playback = a.frames.filter((f) => f.type === "playback");
    expect(playback.map((f) => (f as { nonce: string }).nonce)).toEqual([
      "p",
      "seat-cue",
    ]);
    expect(tv.frames.filter((f) => f.type === "playback")).toHaveLength(1);
  });

  it("§12b: a seat without the play-log entitlement never silences the member in by", async () => {
    const actor = makeActor();
    const a = member("u1");
    actor.addConnection(a);
    await completed(actor, a);
    await actor.movePlayback(a, press(2, "p"), async () => true);
    actor.addSeat(seat("s1", "t1"), false);

    await actor.movePlayback(a, cue(3, 1, "member-cue"), async () => true);
    const playback = a.frames.filter((f) => f.type === "playback");
    expect(playback.map((f) => (f as { nonce: string }).nonce)).toEqual([
      "p",
      "member-cue",
    ]);
  });
});
