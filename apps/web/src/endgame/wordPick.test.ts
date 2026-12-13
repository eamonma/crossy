// Which word a tap on the board opens at rest or paused (ENDGAME-SURFACE.md 2.7), ported from
// iOS's EndgameWordPick and its tests:
//
//   0 1 2      1A 0 1 2   1D 0 3 6
//   3 4 5      4A 3 4 5   2D 1 4 7
//   6 7 8      5A 6 7 8   3D 2 5 8
import { describe, expect, it } from "vitest";
import type { GridWord, LogRow } from "./logRows";
import type { ClueRef } from "./wire";
import { pickWord } from "./wordPick";

const a = (number: number): ClueRef => ({ number, direction: "across" });
const d = (number: number): ClueRef => ({ number, direction: "down" });
const words: GridWord[] = [
  { ...a(1), cells: [0, 1, 2] },
  { ...a(4), cells: [3, 4, 5] },
  { ...a(5), cells: [6, 7, 8] },
  { ...d(1), cells: [0, 3, 6] },
  { ...d(2), cells: [1, 4, 7] },
  { ...d(3), cells: [2, 5, 8] },
];
const cells = (c: ClueRef) =>
  words.find((w) => w.number === c.number && w.direction === c.direction)!
    .cells;
const finished = (event: number, ...clues: ClueRef[]): LogRow => ({
  kind: "word",
  t: event,
  event,
  words: clues.map((clue) => ({ clue, cells: cells(clue), chips: [] })),
});
const pick = (lit: number[], clues: ClueRef[]): LogRow => ({
  kind: "pick",
  t: 1,
  pick: {
    pick: {
      slot: "s",
      kind: "k",
      atSeconds: 1,
      playFromSeconds: 0,
      cells: lit,
      sentences: [],
    },
    parts: [],
    text: "",
    clues,
  },
});
const tap = (
  cell: number,
  o: {
    rows?: LogRow[];
    line?: LogRow | null;
    open?: ClueRef | null;
    tapped?: number | null;
  } = {},
) => {
  const w = pickWord(
    cell,
    words,
    o.rows ?? [],
    o.line ?? null,
    o.open ?? null,
    o.tapped ?? null,
  );
  return w === null ? null : { number: w.number, direction: w.direction };
};

describe("the board-tap rule (ENDGAME-SURFACE.md 2.7)", () => {
  it("1. the same square again, while its word is open, opens the crossing word", () => {
    expect(tap(4, { open: d(2), tapped: 4 })).toEqual(a(4));
    // Checked first, so the line's word can still reach its crossing.
    expect(tap(4, { open: a(4), tapped: 4, line: finished(3, a(4)) })).toEqual(
      d(2),
    );
  });

  it("2. a square of the word under the line opens that word", () => {
    expect(tap(4, { line: finished(3, d(2)) })).toEqual(d(2));
    expect(tap(4, { line: pick([4, 7], [d(2)]) })).toEqual(d(2));
    // A square the line's sentence does not light falls through.
    expect(tap(0, { line: pick([4, 7], [d(2)]) })).toEqual(a(1));
  });

  it("3. a word open keeps its direction", () => {
    expect(tap(5, { open: d(2), tapped: 4 })).toEqual(d(3));
    // The line's word comes before the kept direction.
    expect(tap(4, { open: d(1), tapped: 0, line: finished(3, a(4)) })).toEqual(
      a(4),
    );
  });

  it("4. first touch opens the word that finished first, otherwise Across", () => {
    const rows = [finished(2, d(2)), finished(5, a(4))];
    expect(tap(4, { rows })).toEqual(d(2));
    expect(tap(4, { rows: [finished(2, a(4), d(2))] })).toEqual(a(4));
    expect(tap(4)).toEqual(a(4));
    expect(tap(4, { rows: [finished(2, d(2))] })).toEqual(d(2));
  });
});
