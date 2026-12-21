// The open clues as a clue view: each open clue carries its own row of squares with the room's
// current fill, as the TV's board would draw those cells, and the view sizes its type, its columns
// and its squares so every clue stands whole. Pure. No fill here ever comes from an answer (INV-6):
// the squares read the letters as they stand on the board and nothing else.
import { describe, expect, it } from "vitest";
import type { Clue } from "../../domain/types";
import {
  CLUE_SIZES,
  GUTTER_EM,
  LETTER_PER_SQUARE,
  SQUARE_MIN,
  ROW_SLACK,
  SQUARE_PER_TYPE,
  clueSquares,
  fitLadder,
  gutterEm,
  seatsOn,
  squareSide,
} from "./clueView";
import type { LitClue } from "./roll";
import type { NewestWord } from "./words";

const clue = (
  number: number,
  direction: Clue["direction"],
  cells: number[],
): Clue => ({ number, direction, cells, text: "x" });

const NONE: ReadonlySet<number> = new Set();
const NOBODY: ReadonlyMap<number, string> = new Map();

describe("clueSquares (INV-6: the room's fill, never an answer)", () => {
  const c = clue(1, "across", [10, 11, 12, 13]);

  it("one square per cell of the answer, in order, each with the letter that stands there or none", () => {
    const fills = new Map([
      [10, "S"],
      [12, "A"],
    ]);
    const squares = clueSquares(
      c,
      fills,
      { pencil: NONE, wrong: NONE },
      NOBODY,
    );
    expect(squares.map((s) => s.cell)).toEqual([10, 11, 12, 13]);
    expect(squares.map((s) => s.letter)).toEqual(["S", null, "A", null]);
  });

  it("a crossing word's letter shows: the square reads the board's cell, not the clue's own typing", () => {
    // Cell 11 was written through its down; the across square shows it all the same.
    const fills = new Map([[11, "K"]]);
    const squares = clueSquares(
      c,
      fills,
      { pencil: NONE, wrong: NONE },
      NOBODY,
    );
    expect(squares[1]?.letter).toBe("K");
  });

  it("a pencil letter is pencilled, and an empty square never is (D33)", () => {
    const fills = new Map([[10, "S"]]);
    const squares = clueSquares(
      c,
      fills,
      { pencil: new Set([10, 11]), wrong: NONE },
      NOBODY,
    );
    expect(squares.map((s) => s.pencil)).toEqual([true, false, false, false]);
  });

  it("a square the room check flagged reads wrong, as the board's cell does", () => {
    const fills = new Map([
      [10, "S"],
      [13, "Q"],
    ]);
    const squares = clueSquares(
      c,
      fills,
      { pencil: NONE, wrong: new Set([13]) },
      NOBODY,
    );
    expect(squares.map((s) => s.wrong)).toEqual([false, false, false, true]);
  });

  it("carries who stands on each square", () => {
    const squares = clueSquares(
      c,
      new Map(),
      { pencil: NONE, wrong: NONE },
      new Map([[12, "sena"]]),
    );
    expect(squares.map((s) => s.who)).toEqual([null, null, "sena", null]);
  });
});

describe("seatsOn: where the people on a lit clue stand in it", () => {
  const c = clue(18, "across", [20, 21, 22, 23]);
  const lit = (people: string[]): LitClue => ({
    key: "18A",
    clue: c,
    people: people.map((userId) => ({ userId, name: userId, color: "#000" })),
    resting: false,
  });
  const word = (userId: string, cell: number, cells = c.cells): NewestWord => ({
    userId,
    cells,
    cell,
    inset: 0,
  });

  it("each person on the clue lights their square", () => {
    const seats = seatsOn(
      lit(["sena", "bart"]),
      [word("sena", 21), word("bart", 23)],
      new Set(),
    );
    expect([...seats]).toEqual([
      [21, "sena"],
      [23, "bart"],
    ]);
  });

  it("two on one square: the newest person on the clue holds it", () => {
    const seats = seatsOn(
      lit(["bart", "sena"]),
      [word("sena", 22), word("bart", 22)],
      new Set(),
    );
    expect([...seats]).toEqual([[22, "bart"]]);
  });

  it("a resting person's square goes out, as their lit square does on the board", () => {
    const seats = seatsOn(
      lit(["sena", "bart"]),
      [word("sena", 21), word("bart", 23)],
      new Set(["bart"]),
    );
    expect([...seats]).toEqual([[21, "sena"]]);
  });

  it("someone whose word is a different clue through the same square lights nothing here", () => {
    const seats = seatsOn(
      lit(["sena"]),
      [word("sena", 21, [1, 21, 41])],
      new Set(),
    );
    expect(seats.size).toBe(0);
  });

  it("an unlit clue has nobody on it", () => {
    expect(seatsOn(undefined, [word("sena", 21)], new Set()).size).toBe(0);
  });
});

describe("the clue view's fit: type, columns and squares", () => {
  const W = 113;

  it("the squares follow the type, never bigger than its step", () => {
    expect(squareSide(2.6, 2, W, 5)).toBeCloseTo(2.6 * SQUARE_PER_TYPE);
  });

  it("a long answer shrinks every square on the screen alike, and its row and outline still fit its column", () => {
    const s = squareSide(2.6, 2, W, 21);
    expect(s).not.toBeNull();
    const col = (W - 3) / 2;
    expect(
      (s as number) * 21 + gutterEm(99) * 2.6 + ROW_SLACK,
    ).toBeLessThanOrEqual(col + 1e-9);
  });

  it("the gutter holds the screen's widest clue number: a 21 by 21's three digits never touch the text", () => {
    expect(gutterEm(110)).toBeGreaterThan(gutterEm(99));
    expect(gutterEm(9)).toBe(gutterEm(99));
    // A three-digit number in the number's own type (0.85em) clears its gap.
    expect(gutterEm(110) - GUTTER_EM).toBeGreaterThanOrEqual(1.52);
  });

  it("no square is drawn below the TV's floor: its letter stays at 1.4 units or more", () => {
    expect(SQUARE_MIN * LETTER_PER_SQUARE).toBeGreaterThanOrEqual(1.4);
    // A 21-letter answer cannot take three columns at any size.
    for (const size of CLUE_SIZES)
      expect(squareSide(size, 3, W, 21)).toBeNull();
  });

  it("a daily's 15-letter answer still allows three columns at the floor", () => {
    expect(squareSide(2.25, 3, W, 15)).not.toBeNull();
  });

  it("tries the largest type first, the fewest columns first at each size", () => {
    const ladder = fitLadder(W, 5);
    expect(ladder[0]).toMatchObject({ size: CLUE_SIZES[0], cols: 1 });
    for (let i = 1; i < ladder.length; i += 1) {
      const a = ladder[i - 1]!;
      const b = ladder[i]!;
      expect(b.size < a.size || (b.size === a.size && b.cols > a.cols)).toBe(
        true,
      );
    }
  });

  it("ends at the floor with the most columns its answers allow, where the clues page", () => {
    const daily = fitLadder(W, 15);
    expect(daily[daily.length - 1]).toMatchObject({ size: 2.25, cols: 3 });
    const big = fitLadder(W, 21);
    expect(big[big.length - 1]).toMatchObject({ size: 2.25, cols: 2 });
  });

  it("every rung's rows of squares fit their column whole, outline and all", () => {
    for (const [longest, number] of [
      [3, 66],
      [10, 66],
      [15, 72],
      [21, 140],
    ] as const) {
      for (const f of fitLadder(W, longest, number)) {
        const col = (W - 3 * (f.cols - 1)) / f.cols;
        expect(
          f.square * longest + gutterEm(number) * f.size + ROW_SLACK,
        ).toBeLessThanOrEqual(col + 1e-9);
        expect(f.square).toBeGreaterThanOrEqual(SQUARE_MIN);
      }
    }
  });

  it("a narrower room (the join code's rail) gives up columns before it shrinks a square below the floor", () => {
    const ladder = fitLadder(97, 15);
    expect(ladder[ladder.length - 1]?.cols).toBe(2);
  });
});
