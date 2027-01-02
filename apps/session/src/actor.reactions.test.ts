// Reactions through the actor (PROTOCOL.md §9; DESIGN.md D34). Unit tests over a real GameActor
// with recording connections and a recording persistence port: the count gate and the relay, the
// record anchored to the last applied seq, the window, the playback exclusion and the caps as the
// actor applies them, and the reaction lane kept apart from the letters' flush. The recorder's
// shaping is pinned by vectors/reactions/record.json; the integration suite proves the write.

import { describe, expect, it } from "vitest";
import { waitFor } from "@crossy/waits";
import type { CellSet } from "@crossy/engine";
import type {
  PlaceLetterMessage,
  ReactMessage,
  ServerMessage,
  Stats,
} from "@crossy/protocol";
import { GameActor } from "./actor";
import type { ActorOptions, Connection } from "./actor";
import { hydrateGame } from "./hydrate";
import type { RecordedCounts } from "./reactions/recorder";
import type {
  CheckEventRow,
  GamePersistence,
  ReactionRecordRow,
  StateSnapshot,
  VoteEventRow,
} from "./writer";

class RecordingPersistence implements GamePersistence {
  flushes = 0;
  reactionWrites: ReactionRecordRow[][] = [];
  failReactions = false;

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

  async writeReactions(
    _gameId: string,
    records: readonly ReactionRecordRow[],
  ): Promise<void> {
    if (this.failReactions) throw new Error("reaction write refused");
    this.reactionWrites.push([...records]);
  }
}

interface Rec extends Connection {
  frames: ServerMessage[];
}

function conn(userId: string, role: Connection["role"] = "solver"): Rec {
  const frames: ServerMessage[] = [];
  return { userId, role, frames, send: (f) => frames.push(f) };
}

const PUZZLE = {
  rows: 1,
  cols: 3,
  blocks: [2],
  clues: {
    across: [{ number: 1, text: "Two letters", cellIndices: [0, 1] }],
    down: [],
  },
  solution: ["A", "B", null],
};

const T0 = Date.parse("2026-12-19T12:00:00.000Z");

/** A 1x3 game (cell 2 black) at seq 1 with cell 0 filled, so B at cell 1 completes it. */
function makeActor(
  p: RecordingPersistence,
  clock: { now: number },
  recorded?: RecordedCounts,
  options: ActorOptions = {},
): GameActor {
  return new GameActor(
    "game-1",
    hydrateGame(
      PUZZLE,
      {
        status: "ongoing",
        board: [
          { v: "A", by: "u1" },
          { v: null, by: null },
          { v: null, by: null },
        ],
        lastSeq: 1,
        firstFillAt: "2026-12-19T11:59:00.000Z",
        completedAt: null,
        abandonedAt: null,
        stats: null,
        recentCommandIds: [],
      },
      null,
      recorded,
    ),
    p,
    () => new Date(clock.now),
    {
      flushEventThreshold: 100,
      flushIntervalMs: 600_000,
      reactionFlushMs: 600_000,
      ...options,
    },
  );
}

const react = (count?: number, cell = 0): ReactMessage =>
  count === undefined
    ? { type: "react", emoji: "🔥", cell }
    : { type: "react", emoji: "🔥", cell, count };

const finish: PlaceLetterMessage = {
  type: "placeLetter",
  commandId: "c-finish",
  cell: 1,
  value: "B",
};

describe("GameActor reactions (PROTOCOL.md §9, D34)", () => {
  it("relays to the others, never the sender, with count only above 1", () => {
    const p = new RecordingPersistence();
    const actor = makeActor(p, { now: T0 });
    const a = conn("u1");
    const b = conn("u2");
    actor.addConnection(a);
    actor.addConnection(b);
    actor.react(a, react());
    actor.react(a, react(7));
    expect(a.frames).toEqual([]);
    expect(b.frames).toStrictEqual([
      { type: "reaction", userId: "u1", emoji: "🔥", cell: 0 },
      { type: "reaction", userId: "u1", emoji: "🔥", cell: 0, count: 7 },
    ]);
  });

  it("drops a count outside 1 to 20 silently: no relay, no record", async () => {
    const p = new RecordingPersistence();
    const actor = makeActor(p, { now: T0 });
    const a = conn("u1");
    const b = conn("u2");
    actor.addConnection(a);
    actor.addConnection(b);
    actor.react(a, react(21));
    actor.react(a, react(0));
    expect(b.frames).toEqual([]);
    await actor.drain();
    expect(p.reactionWrites).toEqual([]);
  });

  it("records a reaction after the last applied seq, coalesced, and writes it on drain", async () => {
    const p = new RecordingPersistence();
    const clock = { now: T0 };
    const actor = makeActor(p, clock);
    const spectator = conn("u9", "spectator");
    actor.addConnection(spectator);
    actor.react(spectator, react(3));
    clock.now = T0 + 400;
    actor.react(spectator, react(2));
    await actor.drain();
    expect(p.reactionWrites).toStrictEqual([
      [
        {
          userId: "u9",
          emoji: "🔥",
          cell: 0,
          count: 5,
          afterSeq: 1,
          at: new Date(T0).toISOString(),
        },
      ],
    ]);
    // Never inside the letters' flush: nothing else was written.
    expect(p.flushes).toBe(0);
  });

  it("anchors a reaction after the completing keystroke and records the curtain call for ten minutes", async () => {
    const p = new RecordingPersistence();
    const clock = { now: T0 };
    const actor = makeActor(p, clock);
    const a = conn("u1");
    actor.addConnection(a);
    await actor.submit(a, finish);
    clock.now = T0 + 1000;
    actor.react(a, react(20));
    clock.now = T0 + 600_000 - 1;
    actor.react(a, react(1, 1));
    clock.now = T0 + 600_000;
    actor.react(a, react(1, 0));
    await actor.drain();
    // seq 2 is the completing cellSet, seq 3 gameCompleted: the reaction follows seq 3.
    expect(p.reactionWrites.flat()).toStrictEqual([
      {
        userId: "u1",
        emoji: "🔥",
        cell: 0,
        count: 20,
        afterSeq: 3,
        at: new Date(T0 + 1000).toISOString(),
      },
      {
        userId: "u1",
        emoji: "🔥",
        cell: 1,
        count: 1,
        afterSeq: 3,
        at: new Date(T0 + 599_999).toISOString(),
      },
    ]);
  });

  it("records nothing while the room's replay plays, and records again once it pauses", async () => {
    const p = new RecordingPersistence();
    const clock = { now: T0 };
    const actor = makeActor(p, clock);
    const a = conn("u1");
    actor.addConnection(a);
    await actor.submit(a, finish);
    const press = (state: "playing" | "paused", nonce: string) =>
      actor.movePlayback(
        a,
        {
          type: "movePlayback",
          fp: "3-0badf00d",
          row: 0,
          state,
          via: "press",
          nonce,
        },
        async () => true,
      );
    await press("playing", "n1");
    actor.react(a, react(4));
    await press("paused", "n2");
    clock.now = T0 + 2000;
    actor.react(a, react(2));
    await actor.drain();
    expect(p.reactionWrites.flat().map((r) => r.count)).toEqual([2]);
  });

  it("holds the caps across passivation with the counts read on hydrate", async () => {
    const p = new RecordingPersistence();
    const actor = makeActor(p, { now: T0 }, { rows: 10, byUser: { u1: 300 } });
    const a = conn("u1");
    const b = conn("u2");
    actor.addConnection(a);
    actor.addConnection(b);
    actor.react(a, react());
    actor.react(b, react());
    await actor.drain();
    expect(p.reactionWrites.flat().map((r) => r.userId)).toEqual(["u2"]);
    // Still relayed: a cap shapes the log, never the room.
    expect(b.frames).toHaveLength(1);
  });

  it("drops a reaction batch whose write fails, and the letters' flush is untouched", async () => {
    const p = new RecordingPersistence();
    p.failReactions = true;
    const actor = makeActor(p, { now: T0 });
    const a = conn("u1");
    actor.addConnection(a);
    actor.react(a, react());
    await actor.drain();
    p.failReactions = false;
    await actor.drain();
    expect(p.reactionWrites).toEqual([]);
    await actor.submit(a, {
      type: "placeLetter",
      commandId: "c-letter",
      cell: 1,
      value: "Z",
    });
    await actor.drain();
    expect(p.flushes).toBe(1);
  });

  it("writes closed records on its own timer, with no letter to flush", async () => {
    const p = new RecordingPersistence();
    const clock = { now: T0 };
    const actor = makeActor(p, clock, undefined, { reactionFlushMs: 20 });
    const a = conn("u1");
    actor.addConnection(a);
    actor.react(a, react());
    clock.now = T0 + 1500;
    await waitFor(() => expect(p.reactionWrites.flat()).toHaveLength(1));
    expect(p.flushes).toBe(0);
  });
});
