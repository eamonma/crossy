import { Looks, apply } from "@crossy/studio";
import { describe, expect, it } from "vitest";
import { drawn } from "../contracts/fakes";
import type { Command, StudioDocument } from "../contracts";
import { differences } from "./differences";

const run = (document: StudioDocument, ...commands: Command[]) =>
  commands.reduce(apply, document);
const clue = (letters: string, id: string, text: string): Command => ({
  type: "addClue",
  letters,
  clue: { id, parts: [{ t: text }], source: "maker" },
});
const BASE = run(drawn(["CAT", "ORE"]), clue("CAT", "a", "A pet"));
const none = {
  squares: new Set(),
  clues: [],
  title: null,
  byline: null,
  size: false,
  look: false,
};

describe("what differs between a version and the puzzle", () => {
  it("nothing, for the same puzzle, whatever is private in it", () => {
    const now = run(
      BASE,
      { type: "setNotes", notes: "x" },
      { type: "lock", squares: [0, 1] },
      { type: "setAnswer", letters: "CAT", fields: { note: "x" } },
    );
    expect(differences(BASE, now)).toEqual(none);
  });

  it("how the puzzle is dressed, and not what its maker calls a thing", () => {
    const look = Looks.dress(undefined, "current");
    const then = run(BASE, { type: "setLook", look });
    expect(differences(BASE, then)).toEqual({ ...none, look: true });
    const named = Looks.nameThing(look, "river", "The Thames");
    const now = run(then, { type: "setLook", look: named });
    expect(differences(then, now)).toEqual(none);
  });

  it("a black square that was a suggestion and is not now", () => {
    const then = run(drawn(["...", "...", "..."]), {
      type: "suggest",
      squares: [],
      values: [],
      blocks: [4],
    });
    const now = run(then, { type: "accept", squares: [4] });
    expect([...differences(then, now).squares]).toEqual([4]);
  });

  it("the squares: letters, black squares and marks, where the version has them", () => {
    const now = run(
      BASE,
      { type: "fill", squares: [0], values: ["B"] },
      { type: "setCircle", squares: [1], on: true },
      { type: "addBlock", squares: [5], alone: true },
      { type: "clear", squares: [3] },
    );
    expect([...differences(BASE, now).squares]).toEqual([0, 1, 3, 5]);
  });

  it("the squares by row and column when the grid's size changed", () => {
    const now = run(BASE, { type: "resize", rows: 2, cols: 2 });
    const found = differences(BASE, now);
    expect(found.size).toBe(true);
    // The third column is only in the version.
    expect([...found.squares]).toEqual([2, 5]);
    expect([...differences(now, BASE).squares]).toEqual([]);
  });

  it("the clues, by the version's entries, with both texts", () => {
    const now = run(
      BASE,
      {
        type: "editClue",
        letters: "CAT",
        clueId: "a",
        parts: [{ t: "It purrs" }],
      },
      clue("ORE", "b", "It is mined"),
    );
    expect(differences(BASE, now).clues).toEqual([
      {
        place: { dir: "across", row: 0, col: 0 },
        number: 1,
        then: "A pet",
        now: "It purrs",
      },
      {
        place: { dir: "across", row: 1, col: 0 },
        number: 4,
        then: null,
        now: "It is mined",
      },
    ]);
    // A clue whose entry is another word now is that entry's difference, not this clue's.
    const moved = run(BASE, { type: "fill", squares: [2], values: ["B"] });
    expect(differences(moved, BASE).clues).toEqual([]);
  });

  it("the title and the byline", () => {
    const now = run(BASE, { type: "setMeta", meta: { title: "Pets" } });
    expect(differences(BASE, now)).toEqual({
      ...none,
      title: { then: "", now: "Pets" },
    });
  });
});
