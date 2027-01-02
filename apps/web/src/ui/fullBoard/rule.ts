// When somebody solving is told that the board is full and wrong (PROTOCOL.md §6; vectors/full-board/says.json).
// Pure: it is given the room as it reads now, each time something happens in it.
import type { GameStatus } from "@crossy/protocol";

export interface FullBoardReading {
  readonly status: GameStatus;
  /** Every square has a letter, with what this person has typed on top. */
  readonly full: boolean;
  /** Whether the last letter left the board full and wrong. Null: none has come since a snapshot. */
  readonly lastLetter: boolean | null;
  /** Something this person typed has not been taken by the room yet. */
  readonly waiting: boolean;
  readonly vote: boolean;
  /** Squares that a check found wrong are marked. */
  readonly marks: boolean;
}

/** `over`: it has been said of this full board, or has no need to be. */
export type FullBoard = "quiet" | "says" | "over";

export function readFullBoard(
  was: FullBoard,
  { status, full, lastLetter, waiting, vote, marks }: FullBoardReading,
): FullBoard {
  if (status !== "ongoing" || !full) return "quiet";
  if (vote || marks || was === "over") return "over";
  // A full board that the game goes on with is wrong, unless a letter since has not said so.
  if (lastLetter === false) return was === "says" ? "over" : "quiet";
  return was === "quiet" && waiting ? "quiet" : "says";
}
