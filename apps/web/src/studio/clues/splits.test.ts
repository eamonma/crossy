// An answer in more than one entry: what a clue says about it, and "See 17-Across" written for the
// rest without touching a clue somebody wrote.
import {
  linkReferences,
  numberLookup,
  plainText,
  restIn,
  restOf,
  seeClue,
  seeIn,
} from "@crossy/clues";
import { describe, expect, it } from "vitest";
import { parseClueRefs } from "../../ui/clueRefs";
import { drawn, fakeStudio, newIds } from "../contracts/fakes";
import { writeSee } from "@crossy/studio-desk";

// 1A STAR, 5A TOES, 6A ODDS, 7A ARMS, and 1D to 4D.
const ROWS = ["STAR", "TOES", "ODDS", "ARMS"];
const open = () => {
  const studio = fakeStudio(drawn(ROWS));
  const entry = (letters: string) =>
    studio.read().view.entries.find((e) => e.letters === letters)!;
  const parts = (text: string) =>
    linkReferences([{ t: text }], studio.read().view.entries, []);
  let ids = 0;
  const write = (letters: string, text: string) =>
    studio.run({
      type: "addClue",
      letters,
      clue: { id: `w${++ids}`, parts: parts(text), source: "maker" },
    });
  const says = (letters: string) => entry(letters).clue?.text;
  return { studio, entry, parts, write, says };
};
const numbers = (text: string, read: typeof restIn) => {
  const { studio, parts } = open();
  const number = numberLookup(studio.read().view.entries);
  return read(parts(text)).map(({ ref }) => number(ref));
};

describe("what a clue says about the rest of its answer", () => {
  it.each([
    ["With 5-Across, a night sky", [5]],
    ["With 5 Across, a night sky", [5]],
    ["with 5-Across: a night sky", [5]],
    ["*With 5-Across, a night sky", [5]],
    ["With 5- and 6-Across, a night sky", [5, 6]],
    ["With 5-, 6- and 7-Across, a night sky", [5, 6, 7]],
    ["With 5-Across and 2-Down, a night sky", [5, 2]],
    ["A night sky, with 5-Across", [5]],
    ["Hint to 7-Across, with 5-Across", [5]],
    ["With 5-Across", [5]],
    ["Goes well with 5-Across", []],
    ["With 5-Across in it, a shoe", []],
    ["See 5-Across", []],
    ["Withers near 5-Across", []],
  ])("%s", (text, rest) => expect(numbers(text, restIn)).toEqual(rest));

  it.each([
    ["See 5-Across", [5]],
    ["See 5 Across.", [5]],
    ["See 5- and 6-Across", [5, 6]],
    ["See 5-Across for a hint", []],
    ["Oversee 5-Across", []],
  ])("%s", (text, to) => expect(numbers(text, seeIn)).toEqual(to));
});

describe("See 1-Across", () => {
  it("is written for every other part in one step, as a solver's board reads it", () => {
    const { studio, entry, parts, says } = open();
    const clue = parts("With 5- and 7-Across, a long answer");
    writeSee(studio, entry("STAR"), clue, newIds());
    expect(says("TOES")).toBe("See 1-Across");
    expect(says("ARMS")).toBe("See 1-Across");
    expect(says("ODDS")).toBeUndefined();
    expect(parseClueRefs(says("TOES"))).toEqual([
      { number: 1, direction: "across" },
    ]);
    studio.undo();
    expect(studio.read().document.answers).toEqual({});
  });

  it("never replaces a clue somebody wrote, nor waits in one that is not filled", () => {
    const { studio, entry, parts, write, says } = open();
    write("TOES", "Digits");
    const clue = parts("With 5- and 7-Across, a long answer");
    const { entries } = studio.read().view;
    const { answers } = studio.read().document;
    expect(restOf(entries, answers, entry("STAR"), clue)).toEqual({
      noClue: [entry("ARMS")],
      clued: [entry("TOES")],
    });
    studio.run({ type: "clear", squares: [15] });
    writeSee(studio, entry("STAR"), clue, newIds());
    expect(says("TOES")).toBe("Digits");
    expect(studio.read().document.answers["ARMS"]).toBeUndefined();
  });

  it("follows its entry when the numbers move", () => {
    const { studio, entry } = open();
    const text = plainText(seeClue(entry("TOES")), () => 9);
    expect(text).toBe("See 9-Across");
    expect(studio.read().canUndo).toBe(false);
  });
});
