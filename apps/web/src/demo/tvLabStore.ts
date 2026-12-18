// A party TV on a synthetic room, for the endgame lab (`?demo=endgame&screen=tv`): the real store,
// fed in memory the frames a session would send. It opens on the room one square short, then the
// last square lands and the room completes, so the TV sees the finish live, as it would in a room.
// Fixture, never product; no networking happens here.
import type { Board as WireBoard, Cell } from "@crossy/protocol";
import { GameStore } from "../store/gameStore";
import type { EndgameFixture } from "./endgameFixtures";

export const TV_LAB_SELF = "tv-lab";

export interface TvLab {
  readonly store: GameStore;
  /** The last square lands and the room completes. */
  finish(): void;
}

export function tvLabStore(f: EndgameFixture): TvLab {
  const { puzzle } = f;
  const owner = new Map<number, string>();
  for (const ev of f.keystrokes.events)
    if (ev.first) owner.set(ev.cell, ev.userId);
  const last = f.keystrokes.events.at(-1)!;
  const now = new Date().toISOString();
  const cells: Cell[] = Array.from(
    { length: puzzle.cols * puzzle.rows },
    (_, cell) => {
      const v = f.letters.get(cell) ?? null;
      return cell === last.cell || v === null
        ? { v: null, by: null }
        : { v, by: owner.get(cell) ?? null };
    },
  );
  const board: WireBoard = {
    seq: 1,
    status: "ongoing",
    firstFillAt: now,
    completedAt: null,
    abandonedAt: null,
    cells,
    checkedWrongCells: [],
    checkCount: 0,
    participants: f.members.map((m) => ({
      userId: m.userId,
      displayName: m.name,
      avatarUrl: null,
      color: m.color,
      role: "solver" as const,
      connected: true,
    })),
    cursors: [],
    recentCommandIds: [],
    stats: null,
  };
  const store = new GameStore({ transport: { send() {} } });
  store.receive({
    type: "welcome",
    protocolVersion: 1,
    self: { userId: TV_LAB_SELF, role: "solver" },
    board,
  });
  return {
    store,
    finish() {
      const at = new Date().toISOString();
      store.receive({
        type: "cellSet",
        seq: 2,
        cell: last.cell,
        value: f.letters.get(last.cell) ?? last.value,
        by: last.userId,
        commandId: "tv-lab-last",
        at,
      });
      store.receive({
        type: "gameCompleted",
        seq: 3,
        at,
        stats: {
          solveTimeSeconds: Math.round(f.keystrokes.durationSeconds),
          totalEvents: 2,
          participantCount: f.members.length,
          checkCount: 0,
        },
      });
    },
  };
}
