// Screen options through the actor (PROTOCOL.md §4, §9b). Pure unit tests over a real GameActor
// with recording connections and a recording persistence port: a `setScreenOptions` runs in the
// game's mailbox, its notice reaches every connection and every seat, the snapshot carries the
// state with the invite code while the join code is on, and nothing touches `seq` or writes.

import { describe, expect, it } from "vitest";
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
  flushes = 0;

  async flush(): Promise<void> {
    this.flushes += 1;
  }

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
    this.flushes += 1;
    return build(1, []).stats;
  }
}

interface Rec extends Connection {
  frames: ServerMessage[];
}

function conn(userId: string, role: Connection["role"] = "solver"): Rec {
  const frames: ServerMessage[] = [];
  return { userId, role, frames, send: (f) => frames.push(f) };
}

function seat(seatId: string): SeatConnection & { frames: ServerMessage[] } {
  const frames: ServerMessage[] = [];
  return {
    seatId,
    socketId: `${seatId}-1`,
    frames,
    send: (f) => frames.push(f),
    close: () => {},
    reread: async () => {},
  };
}

const PUZZLE = {
  rows: 1,
  cols: 2,
  blocks: [],
  clues: {
    across: [{ number: 1, text: "Two letters", cellIndices: [0, 1] }],
    down: [],
  },
  solution: ["A", "B"],
};

const CODE = "QX7RM2KD";

/** A 1x2 game with cell 0 filled, so one placeLetter at cell 1 completes it. */
function makeActor(p: RecordingPersistence): GameActor {
  return new GameActor(
    "game-1",
    {
      ...hydrateGame(PUZZLE, {
        status: "ongoing",
        board: [
          { v: "A", by: "u1" },
          { v: null, by: null },
        ],
        lastSeq: 1,
        firstFillAt: "2026-12-19T00:00:00.000Z",
        completedAt: null,
        abandonedAt: null,
        stats: null,
        recentCommandIds: [],
      }),
      inviteCode: CODE,
    },
    p,
    () => new Date("2026-12-19T00:01:00.000Z"),
    { flushEventThreshold: 100, flushIntervalMs: 600_000 },
  );
}

const optionFrames = (frames: readonly ServerMessage[]) =>
  frames.filter((f) => f.type === "screenOptions");

describe("actor: screen options in the game's mailbox (PROTOCOL.md §9b)", () => {
  it("§9b: an accepted command reaches every connection and every seat, the sender's included", async () => {
    const actor = makeActor(new RecordingPersistence());
    const a = conn("u1");
    const b = conn("u2", "spectator");
    const tv = seat("s1");
    actor.addConnection(a);
    actor.addConnection(b);
    actor.addSeat(tv, false);

    // A spectator may flip it: any member, any role.
    await actor.setScreenOptions(b, {
      type: "setScreenOptions",
      joinCode: true,
    });
    const notice = {
      type: "screenOptions",
      openClues: false,
      joinCode: true,
      inviteCode: CODE,
    };
    expect(optionFrames(a.frames)).toEqual([notice]);
    expect(optionFrames(b.frames)).toEqual([notice]);
    expect(optionFrames(tv.frames)).toEqual([notice]);
  });

  it("§4/§9b: board.screenOptions starts both off, then carries the flags and the code while the join code is on", async () => {
    const actor = makeActor(new RecordingPersistence());
    const a = conn("u1");
    actor.addConnection(a);
    expect(actor.snapshotBoard([]).screenOptions).toEqual({
      openClues: false,
      joinCode: false,
    });
    await actor.setScreenOptions(a, {
      type: "setScreenOptions",
      openClues: true,
      joinCode: true,
    });
    expect(actor.snapshotBoard([]).screenOptions).toEqual({
      openClues: true,
      joinCode: true,
      inviteCode: CODE,
    });
    await actor.setScreenOptions(a, {
      type: "setScreenOptions",
      joinCode: false,
    });
    expect(actor.snapshotBoard([]).screenOptions).toEqual({
      openClues: true,
      joinCode: false,
    });
  });

  it("§9b: once the game completes, the snapshot reports both off and a command is dropped", async () => {
    const actor = makeActor(new RecordingPersistence());
    const a = conn("u1");
    actor.addConnection(a);
    await actor.setScreenOptions(a, {
      type: "setScreenOptions",
      openClues: true,
      joinCode: true,
    });
    await actor.submit(a, {
      type: "placeLetter",
      commandId: "c-complete",
      cell: 1,
      value: "B",
    });
    expect(actor.snapshotBoard([]).screenOptions).toEqual({
      openClues: false,
      joinCode: false,
    });
    const before = optionFrames(a.frames).length;
    await actor.setScreenOptions(a, {
      type: "setScreenOptions",
      joinCode: true,
    });
    expect(optionFrames(a.frames)).toHaveLength(before);
  });

  it("§9b: a command with neither flag is dropped, and nothing is sent", async () => {
    const actor = makeActor(new RecordingPersistence());
    const a = conn("u1");
    actor.addConnection(a);
    await actor.setScreenOptions(a, { type: "setScreenOptions" });
    expect(optionFrames(a.frames)).toEqual([]);
  });

  it("§9b: never touches seq, never writes", async () => {
    const p = new RecordingPersistence();
    const actor = makeActor(p);
    const a = conn("u1");
    actor.addConnection(a);
    const seq = actor.snapshotBoard([]).seq;
    await actor.setScreenOptions(a, {
      type: "setScreenOptions",
      openClues: true,
    });
    await actor.drain();
    expect(actor.snapshotBoard([]).seq).toBe(seq);
    expect(p.flushes).toBe(0);
    expect(a.frames.every((f) => !("seq" in f))).toBe(true);
  });

  it("§9b: lives in actor memory only, so a fresh actor for the same game starts both off", async () => {
    const first = makeActor(new RecordingPersistence());
    const a = conn("u1");
    first.addConnection(a);
    await first.setScreenOptions(a, {
      type: "setScreenOptions",
      openClues: true,
    });
    const second = makeActor(new RecordingPersistence());
    expect(second.snapshotBoard([]).screenOptions).toEqual({
      openClues: false,
      joinCode: false,
    });
  });
});
