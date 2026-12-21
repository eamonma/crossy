// The shared 5 by 4 fixture (PROTOCOL.md section 13, black squares 2, 6 and 13) as a client puzzle
// with clue text, for the flare's tests. Test support only.
import { computeLayout } from "../domain/layout";
import type { Clue, Puzzle } from "../domain/types";

const TEXT: Record<string, string> = {
  "1-across": "Giver, no strings",
  "2-across": "Up",
  "4-across": "Harbor sight at dawn",
  "5-across": "Talk in circles",
  "7-across": "What a full room makes",
  "1-down": "The one who waits up",
  "2-down": "Hello, briefly",
  "3-down": "Lamp's place",
  "4-down": "Moonlit thing",
  "6-down": "Odd one",
};

export function fixturePuzzle(): Puzzle {
  const blocks = new Set([2, 6, 13]);
  const { numbers, acrossClues, downClues } = computeLayout(5, 4, blocks);
  const withText = (clues: Clue[]): Clue[] =>
    clues.map((c) => {
      const text = TEXT[`${c.number}-${c.direction}`];
      return text === undefined ? c : { ...c, text };
    });
  return {
    cols: 5,
    rows: 4,
    blocks,
    numbers,
    circles: new Set(),
    wrong: new Set(),
    acrossClues: withText(acrossClues),
    downClues: withText(downClues),
  };
}
