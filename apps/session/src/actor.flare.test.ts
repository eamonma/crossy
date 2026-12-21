// Flares through the actor (PROTOCOL.md §9). Unit tests over a real GameActor with recording
// connections: what vectors/flare/relay.json leaves to the session. A flare moves no cursor and
// never rides a snapshot, it is ordered behind the completing letter in the mailbox, and the role
// it reads is the socket's current one. The gate, the limit and the fan-out are the vectors'
// (flare.vectors.test.ts).

import { describe, expect, it } from "vitest";
import type { CellSet } from "@crossy/engine";
import type {
  FlareMessage,
  PlaceLetterMessage,
  ServerMessage,
  Stats,
} from "@crossy/protocol";
import { GameActor } from "./actor";
import type { Connection } from "./actor";
import { hydrateGame } from "./hydrate";
import type {
  CheckEventRow,
  GamePersistence,
  StateSnapshot,
  VoteEventRow,
} from "./writer";

class NoPersistence implements GamePersistence {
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

function conn(userId: string, role: Connection["role"] = "solver"): Rec {
  const frames: ServerMessage[] = [];
  return { userId, role, frames, send: (f) => frames.push(f) };
}

const T0 = Date.parse("2026-12-20T12:00:00.000Z");

/** A 1x3 game (cell 2 black) at seq 1 with cell 0 filled, so B at cell 1 completes it. */
function makeActor(clock: { now: number }): GameActor {
  return new GameActor(
    "game-1",
    hydrateGame(
      { rows: 1, cols: 3, blocks: [2], solution: ["A", "B", null] },
      {
        status: "ongoing",
        board: [
          { v: "A", by: "u1" },
          { v: null, by: null },
          { v: null, by: null },
        ],
        lastSeq: 1,
        firstFillAt: "2026-12-20T11:59:00.000Z",
        completedAt: null,
        abandonedAt: null,
        stats: null,
        recentCommandIds: [],
      },
    ),
    new NoPersistence(),
    () => new Date(clock.now),
    { flushEventThreshold: 100, flushIntervalMs: 600_000 },
  );
}

const flare = (cell: number): FlareMessage => ({
  type: "flare",
  cell,
  direction: "across",
});

const flaresOf = (frames: readonly ServerMessage[]) =>
  frames.filter((f) => f.type === "flare");

describe("GameActor flare (PROTOCOL.md §9)", () => {
  it("never moves or records the sender's cursor", async () => {
    const actor = makeActor({ now: T0 });
    const a = conn("u1");
    const b = conn("u2");
    actor.addConnection(a);
    actor.addConnection(b);
    actor.setCursor("u1", 0, "down");
    await actor.flare(a, flare(1));
    expect(flaresOf(b.frames)).toHaveLength(1);
    expect(b.frames.some((f) => f.type === "cursor")).toBe(false);
    expect(actor.snapshotBoard([]).cursors).toStrictEqual([
      { userId: "u1", cell: 0, direction: "down" },
    ]);
  });

  it("never appears in a welcome or sync snapshot: fan-out, then gone", async () => {
    const actor = makeActor({ now: T0 });
    const a = conn("u1");
    actor.addConnection(a);
    actor.addConnection(conn("u2"));
    await actor.flare(a, flare(1));
    const board = JSON.stringify(actor.snapshotBoard([]));
    expect(board).not.toContain("flare");
  });

  it("a flare sent after the completing letter meets a completed game and is dropped", async () => {
    const actor = makeActor({ now: T0 });
    const a = conn("u1");
    const b = conn("u2");
    actor.addConnection(a);
    actor.addConnection(b);
    const finish: PlaceLetterMessage = {
      type: "placeLetter",
      commandId: "c-finish",
      cell: 1,
      value: "B",
    };
    // Not awaited, as the server sends them: the mailbox keeps the socket's order.
    const done = actor.submit(a, finish);
    const flared = actor.flare(a, flare(1));
    await Promise.all([done, flared]);
    expect(b.frames.some((f) => f.type === "gameCompleted")).toBe(true);
    expect(flaresOf(b.frames)).toEqual([]);
  });

  it("reads the socket's current role: a solver made a spectator can no longer flare", async () => {
    const actor = makeActor({ now: T0 });
    const a = conn("u1");
    const b = conn("u2");
    actor.addConnection(a);
    actor.addConnection(b);
    actor.setUserRole("u1", "spectator");
    await actor.flare(a, flare(1));
    expect(flaresOf(b.frames)).toEqual([]);
  });

  it("keeps a user's window across a reconnect: the limit is the user's, not the socket's", async () => {
    const clock = { now: T0 };
    const actor = makeActor(clock);
    const first = conn("u1");
    const b = conn("u2");
    actor.addConnection(first);
    actor.addConnection(b);
    await actor.flare(first, flare(0));
    actor.removeConnection(first);
    const second = conn("u1");
    actor.addConnection(second);
    clock.now = T0 + 1000;
    await actor.flare(second, flare(1));
    expect(flaresOf(b.frames)).toStrictEqual([
      { type: "flare", userId: "u1", cell: 0, direction: "across" },
    ]);
  });
});
