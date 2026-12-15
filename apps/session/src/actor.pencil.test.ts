// Pencil through the actor (PROTOCOL.md §4, §6; DESIGN.md §9; D33). Pure unit tests over a real
// GameActor with recording connections and a recording persistence port: a pencil placeLetter is
// broadcast with `pencil: true`, buffered for cell_events with its flag, and persisted in the board
// snapshot as `p: true`; inking the same letter drops all three. The integration suite proves the
// same end to end over real sockets and Postgres.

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
  snapshot: StateSnapshot | null = null;
  readonly events: CellSet[] = [];

  async flush(
    _gameId: string,
    events: readonly CellSet[],
    _checks: readonly CheckEventRow[],
    _voteEvents: readonly VoteEventRow[],
    snap: StateSnapshot,
  ): Promise<void> {
    this.events.push(...events);
    this.snapshot = snap;
  }

  async flushTerminal(
    _gameId: string,
    events: readonly CellSet[],
    _checks: readonly CheckEventRow[],
    _voteEvents: readonly VoteEventRow[],
    build: (
      participantCount: number,
      eventAtMs: readonly number[],
    ) => { snap: StateSnapshot; stats: Stats },
  ): Promise<Stats> {
    this.events.push(...events);
    const { snap, stats } = build(1, []);
    this.snapshot = snap;
    return stats;
  }
}

interface Rec extends Connection {
  frames: ServerMessage[];
}

function conn(userId: string): Rec {
  const frames: ServerMessage[] = [];
  return { userId, role: "solver", frames, send: (f) => frames.push(f) };
}

function makeActor(p: RecordingPersistence, c: Rec): GameActor {
  const actor = new GameActor(
    "game-1",
    hydrateGame(
      { rows: 1, cols: 3, blocks: [], solution: ["A", "B", "C"] },
      null,
    ),
    p,
    () => new Date("2026-12-15T00:00:00.000Z"),
    { flushEventThreshold: 1, flushIntervalMs: 600_000 },
  );
  actor.addConnection(c);
  return actor;
}

const cellSets = (c: Rec) =>
  c.frames.filter(
    (f): f is Extract<ServerMessage, { type: "cellSet" }> =>
      f.type === "cellSet",
  );

describe("a pencil placeLetter through the actor (PROTOCOL.md §6; D33; INV-5)", () => {
  it("broadcasts pencil, buffers the flag for cell_events, and persists p in the board", async () => {
    const p = new RecordingPersistence();
    const u1 = conn("u1");
    const actor = makeActor(p, u1);

    await actor.submit(u1, {
      type: "placeLetter",
      commandId: "c1",
      cell: 0,
      value: "A",
      pencil: true,
    });

    expect(cellSets(u1)).toHaveLength(1);
    expect(cellSets(u1)[0]).toMatchObject({ seq: 1, value: "A", pencil: true });
    expect(p.events).toHaveLength(1);
    expect(p.events[0]).toMatchObject({ seq: 1, pencil: true });
    expect(p.snapshot?.board.cells[0]).toEqual({ v: "A", by: "u1", p: true });
    expect(actor.snapshotBoard([]).cells[0]).toEqual({
      v: "A",
      by: "u1",
      p: true,
    });
  });

  it("inking the same letter emits a new cellSet without pencil and drops p (D33)", async () => {
    const p = new RecordingPersistence();
    const u1 = conn("u1");
    const actor = makeActor(p, u1);

    await actor.submit(u1, {
      type: "placeLetter",
      commandId: "c1",
      cell: 0,
      value: "A",
      pencil: true,
    });
    await actor.submit(u1, {
      type: "placeLetter",
      commandId: "c2",
      cell: 0,
      value: "A",
    });

    const sets = cellSets(u1);
    expect(sets).toHaveLength(2);
    expect(sets[1]).toMatchObject({ seq: 2, value: "A" });
    expect(sets[1]).not.toHaveProperty("pencil");
    expect(p.events.map((e) => e.pencil === true)).toEqual([true, false]);
    expect(p.snapshot?.board.cells[0]).toEqual({ v: "A", by: "u1" });
  });
});
