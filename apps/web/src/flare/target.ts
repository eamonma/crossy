// What a call to the room points at, and who may make one (design/solve/FLARE.md F2, F4). Pure:
// the puzzle and the room's state arrive as data.
import type { Direction } from "@crossy/engine";
import type { GameStatus } from "@crossy/protocol";
import type { Clue, Puzzle } from "../domain/types";
import type { SyncState } from "../store/gameStore";

type Words = Pick<
  Puzzle,
  "cols" | "rows" | "blocks" | "acrossClues" | "downClues"
>;

/** Whether `cell` is a playable square of the puzzle: on the board and not a black square. */
export function playable(puzzle: Words, cell: number): boolean {
  return (
    Number.isInteger(cell) &&
    cell >= 0 &&
    cell < puzzle.cols * puzzle.rows &&
    !puzzle.blocks.has(cell)
  );
}

/**
 * The word a square and direction name (F4): the word through `cell` in `direction`, or, when no
 * word runs that way (a run of one), the word the other way, which a playable square always has.
 * Null for a square that is not playable.
 */
export function flareWord(
  puzzle: Words,
  cell: number,
  direction: Direction,
): Clue | null {
  if (!playable(puzzle, cell)) return null;
  const across = puzzle.acrossClues.find((c) => c.cells.includes(cell));
  const down = puzzle.downClues.find((c) => c.cells.includes(cell));
  const word = direction === "across" ? (across ?? down) : (down ?? across);
  return word ?? null;
}

/**
 * What a call sends (F4): the cursor's square and the direction of the word it names, which is the
 * cursor's own direction unless no word runs that way. The sender's own direction never changes.
 */
export function flareTarget(
  puzzle: Words,
  cursor: { readonly cell: number; readonly direction: Direction },
): { cell: number; direction: Direction } | null {
  const word = flareWord(puzzle, cursor.cell, cursor.direction);
  return word === null
    ? null
    : { cell: cursor.cell, direction: word.direction };
}

/**
 * Who has the call button (F2): a host or a solver, while the game is ongoing, once the first
 * snapshot has landed (before it the store sends nothing).
 */
export function mayFlare(room: {
  readonly role: "host" | "solver" | "spectator";
  readonly status: GameStatus;
  readonly sync: SyncState;
}): boolean {
  return (
    room.role !== "spectator" &&
    room.status === "ongoing" &&
    room.sync !== "connecting"
  );
}
