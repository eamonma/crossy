// Room playback through the actor (PROTOCOL.md §4, §9a). Pure unit tests over a real GameActor
// with recording connections and a recording persistence port: a `movePlayback` runs in the
// game's mailbox, so it is never ordered before the `gameCompleted` that makes it legal; an
// accepted one reaches every connection, the sender's included; and it never touches `seq` or
// writes. The integration suite proves the same over real sockets and Postgres.

import { describe, expect, it } from "vitest";
import type { CellSet } from "@crossy/engine";
import type { ServerMessage, Stats } from "@crossy/protocol";
import { GameActor } from "./actor";
import type { Connection } from "./actor";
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

function conn(userId: string): Rec {
  const frames: ServerMessage[] = [];
  return { userId, role: "solver", frames, send: (f) => frames.push(f) };
}

/** The 1x2 puzzle: one word, 1 Across, and no downs. */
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

/** A 1x2 game with cell 0 filled, so one placeLetter at cell 1 completes it. */
function makeActor(p: RecordingPersistence): GameActor {
  return new GameActor(
    "game-1",
    hydrateGame(PUZZLE, {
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
    }),
    p,
    () => new Date("2026-12-15T00:01:00.000Z"),
    { flushEventThreshold: 100, flushIntervalMs: 600_000 },
  );
}

const complete = {
  type: "placeLetter",
  commandId: "c-complete",
  cell: 1,
  value: "B",
} as const;

const press = (row: number, nonce: string) =>
  ({
    type: "movePlayback",
    fp: "12-0a1b2c3d",
    row,
    state: "playing",
    via: "press",
    nonce,
  }) as const;

const playbackFrames = (c: Rec) =>
  c.frames.filter((f) => f.type === "playback");

const drives = async () => true;

describe("actor: room playback in the game's mailbox (PROTOCOL.md §9a)", () => {
  it("§9a: drops a press before completion, and accepts one posted right behind the completing move", async () => {
    const p = new RecordingPersistence();
    const actor = makeActor(p);
    const a = conn("u1");
    actor.addConnection(a);

    await actor.movePlayback(a, press(0, "early"), drives);
    expect(playbackFrames(a)).toEqual([]);

    // Both posted before either runs: the mailbox orders the press after gameCompleted.
    const done = actor.submit(a, complete);
    const moved = actor.movePlayback(a, press(2, "late"), drives);
    await Promise.all([done, moved]);

    const types = a.frames.map((f) => f.type);
    expect(types.indexOf("gameCompleted")).toBeLessThan(
      types.indexOf("playback"),
    );
    expect(playbackFrames(a)).toEqual([
      {
        type: "playback",
        rev: 1,
        touchRev: 1,
        fp: "12-0a1b2c3d",
        row: 2,
        state: "playing",
        by: "u1",
        via: "press",
        nonce: "late",
      },
    ]);
  });

  it("§9a: sends the notice to every connection, the sender's included", async () => {
    const actor = makeActor(new RecordingPersistence());
    const a = conn("u1");
    const b = conn("u2");
    actor.addConnection(a);
    actor.addConnection(b);
    await actor.submit(a, complete);

    await actor.movePlayback(b, press(4, "from-b"), drives);
    expect(playbackFrames(a)).toEqual(playbackFrames(b));
    expect(playbackFrames(b)).toMatchObject([
      { rev: 1, by: "u2", nonce: "from-b" },
    ]);
  });

  it("§9a: never reads the drive gate before completion, and drops a member who may not drive", async () => {
    const actor = makeActor(new RecordingPersistence());
    const a = conn("u1");
    actor.addConnection(a);
    let reads = 0;
    const refuses = async () => {
      reads += 1;
      return false;
    };

    await actor.movePlayback(a, press(0, "n1"), refuses);
    expect(reads).toBe(0);

    await actor.submit(a, complete);
    await actor.movePlayback(a, press(0, "n2"), refuses);
    expect(reads).toBe(1);
    expect(playbackFrames(a)).toEqual([]);
    expect(actor.snapshotBoard([]).playback).toBeNull();
  });

  it("§4/§9a: board.playback is null until the first accepted press, then the room's state", async () => {
    const actor = makeActor(new RecordingPersistence());
    const a = conn("u1");
    actor.addConnection(a);
    expect(actor.snapshotBoard([]).playback).toBeNull();
    await actor.submit(a, complete);
    expect(actor.snapshotBoard([]).playback).toBeNull();

    await actor.movePlayback(a, press(6, "n1"), drives);
    expect(actor.snapshotBoard([]).playback).toEqual({
      rev: 1,
      touchRev: 1,
      fp: "12-0a1b2c3d",
      row: 6,
      state: "playing",
      by: "u1",
    });
  });

  it("§9a: never touches seq, never writes, never asks for a sync", async () => {
    const p = new RecordingPersistence();
    const actor = makeActor(p);
    const a = conn("u1");
    actor.addConnection(a);
    await actor.submit(a, complete);
    const seq = actor.snapshotBoard([]).seq;
    const flushes = p.flushes;
    const before = a.frames.length;

    for (let row = 0; row < 5; row++) {
      await actor.movePlayback(a, press(row, `n${row}`), drives);
    }
    await actor.drain();

    expect(actor.snapshotBoard([]).seq).toBe(seq);
    expect(actor.pendingFlushCount).toBe(0);
    expect(p.flushes).toBe(flushes);
    expect(a.frames.slice(before).map((f) => f.type)).toEqual(
      Array(5).fill("playback"),
    );
  });

  it("§9a: lives in actor memory only, so a fresh actor for the same game starts from null", async () => {
    const actor = makeActor(new RecordingPersistence());
    const a = conn("u1");
    actor.addConnection(a);
    await actor.submit(a, complete);
    await actor.movePlayback(a, press(1, "n1"), drives);
    expect(actor.snapshotBoard([]).playback).not.toBeNull();

    const restarted = new GameActor(
      "game-1",
      hydrateGame(
        { rows: 1, cols: 2, blocks: [], solution: ["A", "B"] },
        {
          status: "completed",
          board: [
            { v: "A", by: "u1" },
            { v: "B", by: "u1" },
          ],
          lastSeq: 3,
          firstFillAt: "2026-12-15T00:00:00.000Z",
          completedAt: "2026-12-15T00:01:00.000Z",
          abandonedAt: null,
          stats: null,
          recentCommandIds: [],
        },
      ),
      new RecordingPersistence(),
      () => new Date("2026-12-15T00:02:00.000Z"),
    );
    expect(restarted.snapshotBoard([]).playback).toBeNull();
  });

  it("§9a: a paused press showing 1 Across reaches every connection and rides board.playback; a word the puzzle lacks is dropped", async () => {
    const actor = makeActor(new RecordingPersistence());
    const a = conn("u1");
    const b = conn("u2");
    actor.addConnection(a);
    actor.addConnection(b);
    await actor.submit(a, complete);

    const show = (
      word: { dir: "across" | "down"; num: number },
      nonce: string,
    ) => ({ ...press(3, nonce), state: "paused", word }) as const;
    await actor.movePlayback(
      a,
      show({ dir: "down", num: 1 }, "no-word"),
      drives,
    );
    await actor.movePlayback(
      a,
      show({ dir: "across", num: 1 }, "shown"),
      drives,
    );

    const shown = {
      type: "playback",
      rev: 1,
      touchRev: 1,
      fp: "12-0a1b2c3d",
      row: 3,
      state: "paused",
      by: "u1",
      word: { dir: "across", num: 1 },
      via: "press",
      nonce: "shown",
    };
    expect(playbackFrames(a)).toEqual([shown]);
    expect(playbackFrames(b)).toEqual([shown]);
    const { type, via, nonce, ...state } = shown;
    void [type, via, nonce];
    expect(actor.snapshotBoard([]).playback).toEqual(state);
  });
});
