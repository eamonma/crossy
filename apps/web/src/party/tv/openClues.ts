// Open clues (owner ruling 2026-12-19): the clues that still have an empty square, Across then
// Down, which take the TV's screen during a stall (phase.ts) or while the room's option is on
// (PROTOCOL.md §9b), and hand the board back once typing picks up again after a stall (phase.ts).
// The list shrinks as the room goes. Pure.
import type { Clue, Puzzle } from "../../domain/types";
import type { TvPhase } from "./phase";

/** The clues with an empty square, Across then Down, each in the puzzle's own order. */
export function openClues(
  puzzle: Pick<Puzzle, "acrossClues" | "downClues">,
  fills: ReadonlyMap<number, string>,
): Clue[] {
  const open = (c: Clue) => c.cells.some((cell) => !fills.has(cell));
  return [...puzzle.acrossClues.filter(open), ...puzzle.downClues.filter(open)];
}

/**
 * What the solve screen shows: the roll beside the board, or the open clues as a clue view with no
 * board (clueView.ts). A stall or the room's option hands the screen to the open clues; a vote keeps the
 * roll, whose faces are its ballot, and so does a full board, which has no open clue. Null outside the solve (the lobby, the finish, the rest).
 */
export function solveMode(
  phase: TvPhase,
  option: boolean,
  full = false,
): "roll" | "open" | null {
  switch (phase) {
    case "solving":
      return option && !full ? "open" : "roll";
    case "stall":
      return full ? "roll" : "open";
    case "vote":
      return "roll";
    default:
      return null;
  }
}
