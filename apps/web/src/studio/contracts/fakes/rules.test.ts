// The stand-in rules, held to the laws the real ones keep, so a screen built on them does not
// learn something untrue.
import { describe, expect, it } from "vitest";
import type { Command } from "../commands";
import { drawing, drawn, fakeRules as rules, lettersOf } from "./index";

const run = (document: ReturnType<typeof drawn>, ...commands: Command[]) =>
  commands.reduce(rules.apply, document);
const TENNIS = drawn(["TEN", "O#O", "NET"]);

describe("the stand-in document rules", () => {
  it("numbers entries of two or more squares, across then down", () => {
    const { entries, slices } = rules.derive(drawn(["AB#", "C#D", "EFG"]));
    expect(entries.map((e) => [e.number, e.dir, e.letters])).toEqual([
      [1, "across", "AB"],
      [3, "across", "EFG"],
      [1, "down", "ACE"],
      [2, "down", "DG"],
    ]);
    expect(slices.structure.entryAt(1, "down")).toBeUndefined();
    expect(entries[0]!.crossings).toEqual([2]);
  });

  it("INV-S1: a clue shows with its exact letters, waits, and comes back", () => {
    const clue: Command = {
      type: "addClue",
      letters: "TEN",
      clue: { id: "c1", parts: [{ t: "Net gain" }], source: "maker" },
      at: { dir: "across", row: 0, col: 0 },
    };
    const clued = run(TENNIS, clue);
    const first = (d: typeof clued) => rules.derive(d).entries[0]!;
    expect(first(clued).clue?.text).toBe("Net gain");
    const changed = run(clued, { type: "fill", squares: [2], values: ["d"] });
    expect(first(changed)).toMatchObject({
      letters: "TED",
      clue: null,
      offers: ["TEN"],
    });
    expect(changed.answers).toBe(clued.answers); // INV-S2
    const back = run(changed, { type: "fill", squares: [2], values: ["N"] });
    expect(first(back).clue?.text).toBe("Net gain");
  });

  it("adds a black square with its partner, and takes both out", () => {
    const document = drawn(["....", "....", "...."], {
      symmetry: "rotational",
    });
    const added = run(document, { type: "addBlock", squares: [1] });
    expect(drawing(added)).toEqual([".#..", "....", "..#."]);
    expect(drawing(run(added, { type: "removeBlock", squares: [10] }))).toEqual(
      ["....", "....", "...."],
    );
  });

  it("never changes a locked letter, and autofill never the maker's", () => {
    const locked = run(TENNIS, { type: "lock", squares: [0] });
    expect(run(locked, { type: "clear", squares: [0] })).toBe(locked);
    const filled = run(locked, {
      type: "acceptAutofill",
      squares: [0, 1],
      values: ["X", "X"],
      run: {
        at: "2026-12-21T00:00:00Z",
        engine: "none",
        seed: 1,
        wordLists: [],
        minScore: 50,
        ownWords: 0,
      },
    });
    expect(filled).toBe(locked);
  });

  it("INV-S5: changes go in and back out to the same document", () => {
    const after = run(
      TENNIS,
      { type: "clear", squares: [0, 1] },
      { type: "addThemeEntry", answer: "ice cream" },
      { type: "setMeta", meta: { title: "Deuce" } },
    );
    const changes = rules.diff(TENNIS, after);
    expect(rules.patch(after, changes, true)).toStrictEqual(TENNIS);
    expect(rules.diff(after, rules.patch(TENNIS, changes))).toEqual([]);
    expect(() => rules.patch(after, changes)).toThrow();
  });

  it("keeps the identity of every slice a letter does not touch", () => {
    const before = rules.derive(TENNIS);
    const after = rules.derive(
      run(TENNIS, { type: "fill", squares: [0], values: ["B"] }),
      before,
    );
    expect(after.slices.letters).not.toBe(before.slices.letters);
    for (const slice of ["shape", "pattern", "structure", "circled"] as const)
      expect(after.slices[slice]).toBe(before.slices[slice]);
  });

  it("INV-1: reads letters by ASCII alone", () => {
    expect(lettersOf("ice-cream ı É 7")).toBe("ICECREAM7");
  });
});
