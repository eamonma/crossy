// The game view's puzzle (ClientPuzzle, INV-6) as the TV draws it: numbering from the grid's own
// geometry, which is authoritative and matches ingestion, and each clue's prose from the payload.
// The same reading LiveApp gives a member's view; the TV cannot import LiveApp
// (party-tv-reads-the-endgame-stage-only), so it reads the view here.
import { computeLayout } from "../../domain/layout";
import type { Clue, Puzzle } from "../../domain/types";
import type { ViewClue, ViewPuzzle } from "./seatApi";

export function tvPuzzle(cp: ViewPuzzle): Puzzle {
  const blocks = new Set(cp.blocks);
  const { numbers, acrossClues, downClues } = computeLayout(
    cp.cols,
    cp.rows,
    blocks,
  );
  const withText = (
    clues: Clue[],
    list: readonly ViewClue[] | undefined,
  ): Clue[] =>
    clues.map((c) => {
      const found = list?.find((x) => x.number === c.number);
      if (found === undefined) return c;
      return found.runs === undefined
        ? { ...c, text: found.text }
        : { ...c, text: found.text, runs: found.runs };
    });
  return {
    cols: cp.cols,
    rows: cp.rows,
    blocks,
    numbers,
    circles: new Set(cp.circles ?? []),
    wrong: new Set(),
    acrossClues: withText(acrossClues, cp.clues?.across),
    downClues: withText(downClues, cp.clues?.down),
  };
}
