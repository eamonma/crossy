// A full board in a game that goes on is a wrong one, in every snapshot too (PROTOCOL.md §6, §10): the
// status changes with the letter that makes the board right and is never behind it, neither while the
// finish is being written down nor after a restart in the middle of that.

import { describe, expect, it } from "vitest";
import type { Board, Stats } from "@crossy/protocol";
import { GameActor } from "./actor";
import type { Connection } from "./actor";
import { hydrateGame } from "./hydrate";
import type { GameStateRow } from "./hydrate";
import type { GamePersistence } from "./writer";

const PUZZLE = { cols: 3, rows: 1, blocks: [], solution: ["C", "A", "T"] };
const START: GameStateRow = {
  status: "ongoing",
  board: Array.from({ length: 3 }, () => ({ v: null, by: null })),
  lastSeq: 0,
  firstFillAt: null,
  completedAt: null,
  abandonedAt: null,
  stats: null,
  recentCommandIds: [],
};
const me: Connection = { userId: "u1", role: "solver", send: () => {} };

/** A game of CAT whose finish is written down only when `finish` says so. What is saved is a database row,
 * as a new session would read it. */
function room(finish: () => Promise<void>) {
  let saved = START;
  const persistence: GamePersistence = {
    flush(_id, _events, _checks, _votes, snap) {
      saved = snap as unknown as GameStateRow;
      return Promise.resolve();
    },
    async flushTerminal(_id, _events, _checks, _votes, build): Promise<Stats> {
      const { snap, stats } = build(1, []);
      await finish();
      saved = snap as unknown as GameStateRow;
      return stats;
    },
  };
  const open = (): GameActor => {
    const actor = new GameActor(
      "game-full",
      hydrateGame(PUZZLE, saved),
      persistence,
      () => new Date("2027-01-01T00:10:00.000Z"),
      { flushEventThreshold: 1, flushIntervalMs: 600_000 },
    );
    actor.addConnection(me);
    return actor;
  };
  return open;
}
let typed = 0;
const type = (actor: GameActor, cell: number, value: string): Promise<void> =>
  actor.submit(me, {
    type: "placeLetter",
    cell,
    value,
    commandId: `c${++typed}`,
  });
const letters = (board: Board): string =>
  board.cells.map(({ v }) => v ?? ".").join("");

describe("a full board in a snapshot (PROTOCOL.md §6, §10)", () => {
  it("is ongoing when it is wrong, before a restart and after", async () => {
    const open = room(() => Promise.resolve());
    const before = open();
    for (const [cell, value] of ["C", "A", "B"].entries())
      await type(before, cell, value);
    for (const actor of [before, open()]) {
      const board = actor.snapshotBoard([]);
      expect([letters(board), board.status]).toEqual(["CAB", "ongoing"]);
    }
  });

  it("INV-3: is never ongoing when it is right, as the finish is written down", async () => {
    let write = (): void => {};
    const open = room(() => new Promise((resolve) => (write = resolve)));
    const actor = open();
    await type(actor, 0, "C");
    await type(actor, 1, "A");
    const last = type(actor, 2, "T");
    await expect
      .poll(() => letters(actor.snapshotBoard([])), { timeout: 5_000 })
      .toBe("CAT");
    expect(actor.snapshotBoard([]).status).toBe("completed");
    write();
    await last;
    expect(actor.snapshotBoard([]).status).toBe("completed");
  });

  it("INV-5: is not full after a restart between the last letter and the finish", async () => {
    const open = room(() => Promise.reject(new Error("the session stopped")));
    const actor = open();
    await type(actor, 0, "C");
    await type(actor, 1, "A");
    await expect(type(actor, 2, "T")).rejects.toThrow("the session stopped");
    // The letter went with the finish, which are saved together or not at all.
    const board = open().snapshotBoard([]);
    expect([letters(board), board.status]).toEqual(["CA.", "ongoing"]);
  });
});
