import { numberGrid } from "@crossy/engine";
import { describe, expect, it } from "vitest";
import { crosswordOf } from "./crossword";
import type { Crossword, Word } from "./crossword";

const GROUPS = {
  playing: ["JOIN", "INVITE", "REBUS", "PENCIL", "CHECK", "CREW", "SCREEN"],
  slop: ["SLOP"],
  studio: ["FIRST", "STUCK", "EDIT"],
  account: ["FULL", "ROOM", "FILE", "DELETE", "HELLO"],
};
/** The words of some groups. The first of each leads it. */
const wordsOf = (...groups: (keyof typeof GROUPS)[]): Word[] =>
  groups.flatMap((group) =>
    GROUPS[group].map((letters, i) => ({
      slug: letters.toLowerCase(),
      letters,
      group,
      leads: i === 0,
    })),
  );
const ALL = wordsOf("playing", "slop", "studio", "account");

const lettersOn = (
  { cols, letters }: Crossword,
  squares: readonly number[],
) => {
  expect(cols).toBeGreaterThan(0);
  return squares.map((at) => letters[at]).join("");
};

/** How many pieces the crossword is in, where squares side by side are one. */
function piecesOf({ cols, letters }: Crossword): number {
  const left = new Set(Object.keys(letters).map(Number));
  let pieces = 0;
  while (left.size > 0) {
    pieces += 1;
    const reached = [[...left][0]!];
    for (const at of reached) {
      if (!left.delete(at)) continue;
      const beside = [at - cols, at + cols];
      if (at % cols > 0) beside.push(at - 1);
      if (at % cols < cols - 1) beside.push(at + 1);
      reached.push(...beside.filter((one) => left.has(one)));
    }
  }
  return pieces;
}

describe.each([
  ["every article", ALL],
  ["without the Studio", wordsOf("playing", "slop", "account")],
  ["without Slop", wordsOf("playing", "studio", "account")],
  ["without either", wordsOf("playing", "account")],
  ["one without crews", ALL.filter((one) => one.letters !== "CREW")],
  [
    "a few",
    ALL.filter((one) => ["JOIN", "REBUS", "FIRST"].includes(one.letters)),
  ],
])("the crossword of %s", (_name, words) => {
  const crossword = crosswordOf(words);
  const { cols, rows, entries } = crossword;

  it("has each word once, letter by letter, and no other run of letters", () => {
    expect(
      entries.map((entry) => lettersOn(crossword, entry.squares)).sort(),
    ).toEqual(words.map((one) => one.letters).sort());
    const blocks = new Set(
      Array.from({ length: cols * rows }, (_, at) => at).filter(
        (at) => !(at in crossword.letters),
      ),
    );
    const { across, down } = numberGrid({ cols, rows, blocks });
    expect(across.length + down.length).toBe(words.length);
  });

  it("is in one piece, and no larger than a page", () => {
    expect(piecesOf(crossword)).toBe(1);
    expect(cols).toBeLessThanOrEqual(12);
    expect(rows).toBeLessThanOrEqual(15);
  });

  it("is numbered as it is read, from 1, and none is left out", () => {
    const starts = entries.map((entry) => entry.squares[0]!);
    expect(starts).toEqual([...starts].sort((a, b) => a - b));
    const numbers = entries.map((entry) => entry.number);
    expect(new Set(numbers).size).toBe(new Set(starts).size);
    expect(numbers[0]).toBe(1);
    expect(Math.max(...numbers)).toBe(new Set(starts).size);
  });

  it("gives each group's lead its group's first number", () => {
    const numberOf = (slug: string) =>
      entries.find((entry) => entry.slug === slug)!.number;
    for (const lead of words.filter((one) => one.leads))
      for (const other of words.filter((one) => one.group === lead.group))
        expect(numberOf(lead.slug)).toBeLessThanOrEqual(numberOf(other.slug));
  });
});

describe("the crossword", () => {
  it("is the same for the same words, in whatever order they come", () => {
    expect(crosswordOf([...ALL].reverse())).toEqual(crosswordOf(ALL));
  });

  it("is made for its words, and keeps no place for one that is not there", () => {
    const without = crosswordOf(wordsOf("playing", "slop", "account"));
    const all = crosswordOf(ALL);
    const places = ({ entries }: Crossword) =>
      Object.fromEntries(entries.map((one) => [one.slug, one.squares]));
    expect(places(all)).not.toMatchObject(places(without));
  });

  it("stands words with no letter in common apart", () => {
    const words = ["ABC", "DEF"].map((letters) => ({
      slug: letters,
      letters,
      group: "a",
      leads: false,
    }));
    const crossword = crosswordOf(words);
    expect(crossword.entries).toHaveLength(2);
    expect(piecesOf(crossword)).toBe(2);
  });

  it("is empty for no words", () => {
    expect(crosswordOf([])).toEqual({
      cols: 0,
      rows: 0,
      letters: {},
      entries: [],
    });
  });
});
