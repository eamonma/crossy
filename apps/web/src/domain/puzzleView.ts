// The game view's puzzle (ClientPuzzle, INV-6) as the web's boards draw it, for a member's room and
// the party TV alike: numbering from the grid's own geometry, which is authoritative and matches
// ingestion, and each clue's prose from the payload.
import type { BoardLayer } from "@crossy/protocol/boards";
import { computeLayout } from "./layout";
import type { Clue, ClueRun, Puzzle } from "./types";

/** A structured clue as the game view carries it (PROTOCOL.md puzzle model). `runs` is the optional
 * styled form of `text`; an older payload without it draws the plain `text`. */
export interface ViewClue {
  readonly number: number;
  readonly text: string;
  readonly runs?: readonly ClueRun[];
}

/** The solution-free puzzle on the game view (ClientPuzzle, PROTOCOL.md section 12; INV-6). */
export interface ViewPuzzle {
  readonly rows: number;
  readonly cols: number;
  readonly blocks: readonly number[];
  readonly circles?: readonly number[];
  readonly shadedCircles?: readonly number[];
  readonly clues?: {
    readonly across: readonly ViewClue[];
    readonly down: readonly ViewClue[];
  };
  readonly note?: string;
  readonly copyright?: string;
  readonly art?: readonly BoardLayer[];
}

/** Attach the payload's prose to the clues the geometry gives. A clue the payload lacks is left as
 * it is. */
function withText(
  clues: readonly Clue[],
  list: readonly ViewClue[] | undefined,
): Clue[] {
  return clues.map((c) => {
    const found = list?.find((x) => x.number === c.number);
    if (found === undefined) return c;
    return found.runs === undefined
      ? { ...c, text: found.text }
      : { ...c, text: found.text, runs: found.runs };
  });
}

export function puzzleOfView(view: ViewPuzzle): Puzzle {
  const blocks = new Set(view.blocks);
  const { numbers, acrossClues, downClues } = computeLayout(
    view.cols,
    view.rows,
    blocks,
  );
  return {
    cols: view.cols,
    rows: view.rows,
    blocks,
    numbers,
    circles: new Set(view.circles ?? []),
    shadedCircles: new Set(view.shadedCircles ?? []),
    wrong: new Set(),
    acrossClues: withText(acrossClues, view.clues?.across),
    downClues: withText(downClues, view.clues?.down),
    ...(view.note !== undefined && { note: view.note }),
    ...(view.copyright !== undefined && { copyright: view.copyright }),
    ...(view.art !== undefined && { art: view.art }),
  };
}
