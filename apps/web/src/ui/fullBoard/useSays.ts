// Whether the words about a full board that is wrong stand in a room (rule.ts), for a page somebody solves on and for
// the room's TV.
import { useEffect, useState } from "react";
import type { Puzzle } from "../../domain/types";
import type { GameStore } from "../../store/gameStore";
import { emptyPlayableCount } from "../roomActions";
import { readFullBoard } from "./rule";
import type { FullBoardReading } from "./rule";

export type Squares = Pick<Puzzle, "cols" | "rows" | "blocks">;

const readingOf = (
  store: GameStore,
  { cols, rows, blocks }: Squares,
): FullBoardReading => ({
  status: store.status,
  // A square this person has just cleared is empty before the room says so.
  full:
    emptyPlayableCount(cols * rows, blocks, (cell) =>
      store.renderValue(cell) === null ? null : store.sequencedValue(cell),
    ) === 0,
  lastLetter: store.lastLetterFullButWrong,
  waiting: store.overlay.length > 0,
  vote: store.checkVote !== null,
  marks: store.checkedWrongCells.size > 0,
});

/** Read at every event: a square cleared and filled between two paints counts. */
export function useSays(store: GameStore, puzzle: Squares): boolean {
  const [says, setSays] = useState(
    () => readFullBoard("quiet", readingOf(store, puzzle)) === "says",
  );
  useEffect(() => {
    let now = readFullBoard("quiet", readingOf(store, puzzle));
    const tell = (): void => setSays(now === "says");
    tell();
    return store.subscribe(() => {
      now = readFullBoard(now, readingOf(store, puzzle));
      tell();
    });
  }, [store, puzzle]);
  return says;
}
