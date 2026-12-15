// Each person's newest word, outlined on the TV's board in their colour: where their cursor sits,
// else where their last letter landed, so a room with no live cursors still lights up.
import { describe, expect, it } from "vitest";
import type { Cursor } from "@crossy/protocol";
import type { Clue } from "../../domain/types";
import { EMPTY_MEMORY, newestWords, noteFill } from "./words";
import type { WordPuzzle } from "./words";

// A 3x3 with no blocks: rows are the across words, columns the down words.
//   0 1 2
//   3 4 5
//   6 7 8
const across: Clue[] = [
  { number: 1, direction: "across", cells: [0, 1, 2] },
  { number: 4, direction: "across", cells: [3, 4, 5] },
  { number: 5, direction: "across", cells: [6, 7, 8] },
];
const down: Clue[] = [
  { number: 1, direction: "down", cells: [0, 3, 6] },
  { number: 2, direction: "down", cells: [1, 4, 7] },
  { number: 3, direction: "down", cells: [2, 5, 8] },
];
const puzzle: WordPuzzle = { cols: 3, acrossClues: across, downClues: down };

const cursor = (
  userId: string,
  cell: number,
  direction: "across" | "down",
): Cursor => ({ userId, cell, direction });

describe("noteFill (the room's newest letters, from live fills)", () => {
  it("remembers each writer's newest letters and when the last one landed", () => {
    let m = noteFill(EMPTY_MEMORY, { cell: 0, by: "ada", filled: true }, 10);
    m = noteFill(m, { cell: 1, by: "ada", filled: true }, 20);
    m = noteFill(m, { cell: 8, by: "bo", filled: true }, 30);
    expect(m.recent.get("ada")).toEqual([0, 1]);
    expect(m.recent.get("bo")).toEqual([8]);
    expect(m.lastAt).toBe(30);
  });

  it("keeps only the newest two, the most a direction needs", () => {
    let m = EMPTY_MEMORY;
    for (const cell of [0, 1, 2, 5])
      m = noteFill(m, { cell, by: "ada", filled: true }, cell);
    expect(m.recent.get("ada")).toEqual([2, 5]);
  });

  it("counts an erasure as activity but moves nobody's word", () => {
    let m = noteFill(EMPTY_MEMORY, { cell: 4, by: "ada", filled: true }, 10);
    m = noteFill(m, { cell: 4, by: null, filled: false }, 50);
    expect(m.recent.get("ada")).toEqual([4]);
    expect(m.lastAt).toBe(50);
  });
});

describe("newestWords", () => {
  it("outlines the word a live cursor sits in, in its direction", () => {
    const words = newestWords(
      puzzle,
      ["ada"],
      new Map([["ada", cursor("ada", 4, "down")]]),
      EMPTY_MEMORY,
    );
    expect(words).toEqual([
      { userId: "ada", cells: [1, 4, 7], cell: 4, inset: 0 },
    ]);
  });

  it("with no live cursor, outlines the word of the newest letter, its direction read from the one before", () => {
    let m = noteFill(EMPTY_MEMORY, { cell: 2, by: "ada", filled: true }, 1);
    m = noteFill(m, { cell: 5, by: "ada", filled: true }, 2);
    expect(newestWords(puzzle, ["ada"], new Map(), m)).toEqual([
      { userId: "ada", cells: [2, 5, 8], cell: 5, inset: 0 },
    ]);
    m = noteFill(m, { cell: 4, by: "ada", filled: true }, 3);
    expect(newestWords(puzzle, ["ada"], new Map(), m)).toEqual([
      { userId: "ada", cells: [3, 4, 5], cell: 4, inset: 0 },
    ]);
  });

  it("reads a lone letter as across, the board's first direction", () => {
    const m = noteFill(EMPTY_MEMORY, { cell: 7, by: "bo", filled: true }, 1);
    expect(newestWords(puzzle, ["bo"], new Map(), m)[0]?.cells).toEqual([
      6, 7, 8,
    ]);
  });

  it("falls back to the other direction where a square has no word one way", () => {
    // Square 0's across word is missing here; its down word stands.
    const sparse: WordPuzzle = { cols: 3, acrossClues: [], downClues: down };
    const words = newestWords(
      sparse,
      ["ada"],
      new Map([["ada", cursor("ada", 0, "across")]]),
      EMPTY_MEMORY,
    );
    expect(words[0]?.cells).toEqual([0, 3, 6]);
  });

  it("outlines only the people asked about, in their order", () => {
    let m = noteFill(EMPTY_MEMORY, { cell: 0, by: "gone", filled: true }, 1);
    m = noteFill(m, { cell: 8, by: "bo", filled: true }, 2);
    const words = newestWords(
      puzzle,
      ["bo", "ada"],
      new Map([["ada", cursor("ada", 3, "across")]]),
      m,
    );
    expect(words.map((w) => w.userId)).toEqual(["bo", "ada"]);
  });

  it("sets a second person on the same word inside the first", () => {
    const words = newestWords(
      puzzle,
      ["ada", "bo", "cy"],
      new Map([
        ["ada", cursor("ada", 0, "across")],
        ["bo", cursor("bo", 2, "across")],
        ["cy", cursor("cy", 2, "down")],
      ]),
      EMPTY_MEMORY,
    );
    expect(words.map((w) => w.inset)).toEqual([0, 1, 0]);
  });

  it("outlines nothing for someone with no cursor and no letter yet", () => {
    expect(newestWords(puzzle, ["ada"], new Map(), EMPTY_MEMORY)).toEqual([]);
  });
});
