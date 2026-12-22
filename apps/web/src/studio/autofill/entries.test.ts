import { describe, expect, test } from "vitest";
import { apply, derive } from "@crossy/studio";
import type { Survey } from "../contracts";
import { drawing, drawn } from "../contracts/fakes";
import {
  entryAt,
  hardestEntry,
  otherWords,
  spellIn,
  squaresAround,
  squaresToClear,
  wordsLeft,
} from "./entries";

const view = derive(drawn(["CAT", ".#.", "..."]));
const survey = (remaining: (number | null)[], stuck: Survey["stuck"] = null) =>
  ({
    entries: view.entries.map(({ dir, row, col, squares }, i) => ({
      place: { dir, row, col },
      squares,
      wordsThatFit: 100 + i,
      remaining: remaining[i] ?? null,
      only: null,
    })),
    stuck,
  }) as unknown as Survey;
const named = (list: ReturnType<typeof wordsLeft>) =>
  list.map(({ entry, words }) => `${entry.number}${entry.dir[0]} ${words}`);

describe("the hardest entry", () => {
  test("is the unfilled one with the fewest words left", () => {
    expect(named(wordsLeft(survey([1, 30, 9, 12]), view))).toEqual([
      "1d 9",
      "2d 12",
      "3a 30",
    ]);
    expect(hardestEntry(survey([1, 30, 9, 12]), view)?.number).toBe(1);
  });

  test("in a grid that can't be filled is the one with no words", () => {
    const stuck = { dir: "down", row: 0, col: 2 } as const;
    expect(named(wordsLeft(survey([], stuck), view))[0]).toBe("2d 0");
  });
});

test("an entry is found through a square, across or down", () => {
  expect(entryAt(view, 3, "across")).toMatchObject({ number: 1, dir: "down" });
  expect(entryAt(view, 0, "across")).toMatchObject({ dir: "across" });
  expect(entryAt(view, 4, "across")).toBeUndefined();
});

test("around an entry: its squares and its crossing entries'", () => {
  const squares = squaresAround(view, view.entries[0]!);
  expect(squares.sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 5, 6, 8]);
});

test("clearing an entry leaves letters its filled crossing entries use", () => {
  const full = derive(drawn(["CAT", "O#.", "T.."]));
  expect(squaresToClear(full, full.entries[0]!)).toEqual([1, 2]);
});

describe("other words for a filled entry", () => {
  const run = {
    at: "",
    engine: "",
    seed: 1,
    wordLists: [],
    minScore: 50,
    ownWords: 0,
  };
  const suggest = (rows: string[], mine: string[]) => {
    const all = [...rows.join("")].map((_, i) => i);
    return apply(drawn(mine), {
      type: "acceptAutofill",
      squares: all,
      values: [...rows.join("")],
      run,
    });
  };
  const full = ["CAT", "ORE", "WED"];

  test("suggestions that cross it give way, and those the new word changes come out", () => {
    const document = suggest(full, ["...", "...", "..."]);
    const view = derive(document);
    const { without, put } = otherWords(view, view.entries[0]!);
    expect([...without].sort()).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    const after = put("COT").reduce(apply, document);
    expect(drawing(after)).toEqual(["COT", "O.E", "W.D"]);
  });

  test("a crossing suggestion gives way round a letter of the maker's", () => {
    const document = suggest(full, ["...", "...", "WED"]);
    const view = derive(document);
    const { without, put } = otherWords(view, view.entries[0]!);
    expect([...without].sort()).toEqual([0, 1, 2, 3, 4, 5]);
    expect(drawing(put("COT").reduce(apply, document))).toEqual([
      "COT",
      "O.E",
      "WED",
    ]);
  });

  test("the maker's own crossing words stay as they are", () => {
    const document = suggest(full, ["C..", "O..", "W.."]);
    const view = derive(document);
    const { without } = otherWords(view, view.entries[0]!);
    expect(without).not.toContain(0);
    expect(without).toContain(1);
  });
});

test("a word goes in one letter a square, and round a rebus", () => {
  const document = apply(drawn(["C..", "...", "..."]), {
    type: "fill",
    squares: [1],
    values: ["HAT"],
  });
  const rebus = derive(document);
  expect(spellIn(rebus, rebus.entries[0]!, "CHATS")).toEqual(["C", "HAT", "S"]);
});
