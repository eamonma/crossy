// Stays through the actor (DESIGN.md §9, D41): when a real GameActor opens and ends one, over recording
// connections and a recording port. The recorder's own rules are in stays/recorder.test.ts, and the row in
// Postgres, the dropped socket and the deploy are in session.integration.test.ts.

import { describe, expect, it, vi } from "vitest";
import { waitFor } from "@crossy/waits";
import type {
  PlaceLetterMessage,
  ServerMessage,
  Stats,
} from "@crossy/protocol";
import { GameActor } from "./actor";
import type { Connection } from "./actor";
import { hydrateGame } from "./hydrate";
import type { GameStateRow } from "./hydrate";
import type { Stay } from "./stays/recorder";
import type { GamePersistence, StateSnapshot } from "./writer";

const T0 = Date.parse("2026-12-26T21:00:00.000Z");
const MIN = 60_000;

class Port implements GamePersistence {
  flushes = 0;
  writes: Stay[][] = [];
  /** What a write of stays waits for before it settles. */
  gate: Promise<void> = Promise.resolve();
  fail = false;

  async flush(): Promise<void> {
    this.flushes += 1;
  }

  async flushTerminal(
    ...args: Parameters<GamePersistence["flushTerminal"]>
  ): Promise<Stats> {
    this.flushes += 1;
    const built: { snap: StateSnapshot; stats: Stats } = args[4](1, []);
    return built.stats;
  }

  async writeStays(_gameId: string, stays: readonly Stay[]): Promise<void> {
    await this.gate;
    if (this.fail) throw new Error("stay write refused");
    this.writes.push([...stays]);
  }

  /** Each stay as it was last written, in the order they opened. */
  rows(): Stay[] {
    const rows = new Map<string, Stay>();
    for (const s of this.writes.flat()) rows.set(`${s.userId} ${s.cameAt}`, s);
    return [...rows.values()];
  }
}

const ONGOING: GameStateRow = {
  status: "ongoing",
  board: [
    { v: "A", by: "ana" },
    { v: null, by: null },
  ],
  lastSeq: 1,
  firstFillAt: "2026-12-26T20:59:00.000Z",
  completedAt: null,
  abandonedAt: null,
  stats: null,
  recentCommandIds: [],
};

/** A 1x2 game with its first letter in, so B at cell 1 finishes it. */
function room(state: Partial<GameStateRow> = {}) {
  const port = new Port();
  const clock = { now: T0 };
  const actor = new GameActor(
    "game-1",
    hydrateGame(
      {
        rows: 1,
        cols: 2,
        blocks: [],
        clues: {
          across: [{ number: 1, text: "Two letters", cellIndices: [0, 1] }],
          down: [],
        },
        solution: ["A", "B"],
      },
      { ...ONGOING, ...state },
    ),
    port,
    () => new Date(clock.now),
    { flushIntervalMs: 600_000, stayFlushMs: 5 },
  );
  return { port, clock, actor };
}

interface Rec extends Connection {
  readonly frames: ServerMessage[];
}
function socket(userId: string, role: Connection["role"] = "solver"): Rec {
  const frames: ServerMessage[] = [];
  return { userId, role, frames, send: (f) => void frames.push(f) };
}

const finish: PlaceLetterMessage = {
  type: "placeLetter",
  commandId: "c-finish",
  cell: 1,
  value: "B",
};
const stay = (userId: string, came: number, went: number | null): Stay => ({
  userId,
  cameAt: T0 + came,
  seenAt: T0 + (went ?? came),
  wentAt: went === null ? null : T0 + went,
  utcOffsetMinutes: null,
});

describe("GameActor stays (D41)", () => {
  it("one person on two devices is one stay, from the first in to the last out", async () => {
    const { port, clock, actor } = room();
    const phone = socket("ana");
    const laptop = socket("ana");
    actor.addConnection(phone);
    clock.now = T0 + 1000;
    actor.addConnection(laptop);
    clock.now = T0 + 2000;
    actor.heard(phone);
    actor.removeConnection(phone);
    clock.now = T0 + 9000;
    actor.heard(laptop);
    actor.removeConnection(laptop);
    await actor.writeStays();
    expect(port.rows()).toEqual([stay("ana", 0, 9000)]);
  });

  it("D42: a stay has the clock of the device it began on, whatever a second one says", async () => {
    const { port, actor } = room();
    actor.addConnection(socket("ana"), 780);
    actor.addConnection(socket("ana"), -300);
    actor.addConnection(socket("bo"));
    await actor.writeStays();
    expect(port.rows()).toEqual([
      { ...stay("ana", 0, null), utcOffsetMinutes: 780 },
      stay("bo", 0, null),
    ]);
  });

  it("somebody who only watches has one, and a screen has none", async () => {
    const { port, actor } = room();
    actor.addConnection(socket("dad", "spectator"));
    actor.addSeat(
      {
        seatId: "tv",
        socketId: "tv-1",
        send: () => undefined,
        close: () => undefined,
        reread: async () => undefined,
      },
      true,
    );
    await actor.endStays();
    expect(port.rows().map((s) => s.userId)).toEqual(["dad"]);
  });

  it("runs on for ten minutes after the finish and ends there, with its person still in the room", async () => {
    const { port, clock, actor } = room();
    const ana = socket("ana");
    actor.addConnection(ana);
    clock.now = T0 + MIN;
    await actor.submit(ana, finish);
    clock.now = T0 + 11 * MIN - 1;
    actor.addConnection(socket("bo"));
    actor.heard(ana);
    clock.now = T0 + 11 * MIN;
    actor.addConnection(socket("cy"));
    clock.now = T0 + 30 * MIN;
    actor.heard(ana);
    await waitFor(() =>
      expect(port.rows()).toEqual([
        stay("ana", 0, 11 * MIN),
        stay("bo", 11 * MIN - 1, 11 * MIN - 1),
      ]),
    );
  });

  it("keeps no visit to a finished board after its ten minutes, or to an abandoned one", async () => {
    for (const state of [
      {
        status: "completed",
        completedAt: new Date(T0 - 10 * MIN).toISOString(),
      },
      { status: "abandoned", abandonedAt: new Date(T0 - 1000).toISOString() },
    ] as const) {
      const { port, actor } = room(state);
      const ana = socket("ana");
      actor.addConnection(ana);
      actor.removeConnection(ana);
      await actor.endStays();
      expect(port.writes).toEqual([]);
    }
  });

  it("a room opened again inside its ten minutes still ends stays at their end", async () => {
    const { port, clock, actor } = room({
      status: "completed",
      completedAt: new Date(T0 - 9 * MIN).toISOString(),
    });
    const ana = socket("ana");
    actor.addConnection(ana);
    clock.now = T0 + 5 * MIN;
    actor.heard(ana);
    await waitFor(() => expect(port.rows()).toEqual([stay("ana", 0, MIN)]));
  });

  it("ends when the game is abandoned", async () => {
    const { port, clock, actor } = room();
    const ana = socket("ana");
    actor.addConnection(ana);
    clock.now = T0 + 5000;
    actor.heard(ana);
    await actor.abandon("ana");
    clock.now = T0 + 60_000;
    actor.heard(ana);
    actor.removeConnection(ana);
    await actor.writeStays();
    expect(port.rows()).toEqual([stay("ana", 0, 5000)]);
  });

  it("ends for somebody who is taken out of the room", async () => {
    const { port, clock, actor } = room();
    actor.addConnection(socket("ana"));
    clock.now = T0 + 5000;
    actor.disconnectUser("ana", "removed");
    await actor.writeStays();
    expect(port.rows()).toEqual([stay("ana", 0, 0)]);
  });

  it("a server that stops ends every stay; an idle room put to sleep does not end one that began meanwhile", async () => {
    const { port, clock, actor } = room();
    const ana = socket("ana");
    actor.addConnection(ana);
    await actor.writeStays();
    expect(port.rows()).toEqual([stay("ana", 0, null)]);
    clock.now = T0 + 7000;
    actor.heard(ana);
    await actor.endStays();
    expect(port.rows()).toEqual([stay("ana", 0, 7000)]);
    // The sockets close after this, and say nothing more.
    const writes = port.writes.length;
    clock.now = T0 + 8000;
    actor.heard(ana);
    actor.removeConnection(ana);
    await actor.writeStays();
    expect(port.writes).toHaveLength(writes);
  });

  it("a write that hangs holds up nobody: people come in, letters land and go to the database", async () => {
    const { port, actor } = room();
    let open = (): void => undefined;
    port.gate = new Promise((resolve) => (open = resolve));
    const writing = vi.spyOn(port, "writeStays");
    const ana = socket("ana");
    expect(actor.addConnection(ana)).toEqual({
      attached: true,
      firstForUser: true,
    });
    await waitFor(() => expect(writing).toHaveBeenCalled());
    expect(actor.addConnection(socket("bo"))).toMatchObject({ attached: true });
    await actor.submit(ana, finish);
    expect(ana.frames.map((f) => f.type)).toEqual(["cellSet", "gameCompleted"]);
    expect(port.flushes).toBe(1);
    expect(port.writes).toEqual([]);
    open();
    await waitFor(() => expect(port.rows()).toHaveLength(2));
  });

  it("a write that fails is tried again with what has happened since, and the room goes on", async () => {
    const { port, clock, actor } = room();
    const said = vi.spyOn(console, "error").mockImplementation(() => undefined);
    port.fail = true;
    const ana = socket("ana");
    actor.addConnection(ana);
    await waitFor(() => expect(said).toHaveBeenCalled());
    await actor.submit(ana, { ...finish, commandId: "c1", value: "Z" });
    expect(ana.frames.map((f) => f.type)).toEqual(["cellSet"]);
    clock.now = T0 + 4000;
    actor.heard(ana);
    actor.removeConnection(ana);
    port.fail = false;
    await waitFor(() => expect(port.rows()).toEqual([stay("ana", 0, 4000)]));
    said.mockRestore();
  });

  it("INV-6 and D41: nothing about a stay is in any frame or snapshot", async () => {
    const { actor } = room();
    const ana = socket("ana");
    const bo = socket("bo");
    actor.addConnection(ana, 345);
    actor.addConnection(bo, -300);
    await actor.submit(ana, finish);
    actor.removeConnection(ana);
    const sent = JSON.stringify([
      ana.frames,
      bo.frames,
      actor.snapshotBoard([]),
    ]);
    expect(sent).not.toMatch(/stay|came|went|seenAt|offset|345|-300/i);
  });
});
