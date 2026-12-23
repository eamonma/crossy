// A clue's text: styled runs and references that follow their entries.
import { describe, expect, it } from "vitest";
import {
  asksForEntry,
  insertedRange,
  linkReferences,
  numberLookup,
  plainText,
  runsOf,
  setStyle,
  tidyParts,
  unlinkedReferences,
} from "./clueText";
import type { CluePart } from "./model";
import { entriesOf } from "./testGrid";

// 1A ABC, 4A DEF, 5A GHI; 1D ADG, 2D BEH, 3D CFI
const entries = entriesOf(["ABC", "DEF", "GHI"]);
const numbers = numberLookup(entries);
const link = (text: string, previous: readonly CluePart[] = []): CluePart[] =>
  linkReferences([{ t: text }], entries, previous);

describe("references", () => {
  it("make a typed entry's number follow it, and keep the answer it was written for", () => {
    expect(link("See 4-Across.")).toEqual([
      { t: "See " },
      { ref: { dir: "across", row: 1, col: 0 }, was: "DEF", short: true },
      { t: "-Across." },
    ]);
  });

  it("read with today's number, and leave the maker's own spelling of the name", () => {
    const moved = numberLookup(entriesOf(["#BC", "DEF", "GHI"]));
    for (const name of ["-Across", "-across", " Across"]) {
      const parts = link(`See 4${name}`);
      expect(plainText(parts, numbers)).toBe(`See 4${name}`);
      expect(plainText(parts, moved)).toBe(`See 3${name}`);
    }
  });

  it("take their direction from the next one: 1-, 4- and 5-Across", () => {
    const parts = link("1-, 4- and 5-Across");
    expect(parts.filter((part) => "ref" in part)).toHaveLength(3);
    expect(parts[2]).toMatchObject({ ref: { dir: "across", row: 1 } });
    expect(plainText(parts, numbers)).toBe("1-, 4- and 5-Across");
  });

  it("leave a year, a score, a count and an entry that is not in the grid as text", () => {
    for (const text of [
      "Since 1999-",
      "A 4-1 win",
      "1 down, 2 to go",
      "See 71-Across",
    ])
      expect(link(text)).toEqual([{ t: text }]);
    expect(unlinkedReferences(link("See 71-across"))).toEqual([
      { number: 71, dir: "across" },
    ]);
  });

  it("keep one whose entry has gone through an edit elsewhere in the clue", () => {
    const gone: CluePart = {
      ref: { dir: "down", row: 9, col: 9 },
      was: "OLD",
      short: true,
    };
    const parts: CluePart[] = [{ t: "See " }, gone, { t: "-Down" }];
    expect(plainText(parts, numbers)).toBe("See ?-Down");
    expect(link("Or see ?-Down", parts)).toEqual([
      { t: "Or see " },
      gone,
      { t: "-Down" },
    ]);
  });
});

describe("styled runs", () => {
  const rocky: CluePart[] = [
    { t: "See " },
    { t: "Rocky", s: ["i"] },
    { t: " for one" },
  ];

  it("survive the trip through the field", () => {
    expect(linkReferences(runsOf(rocky, numbers), entries, [])).toEqual(rocky);
  });

  it("put italics on a range, and take them off", () => {
    const on = setStyle([{ t: "See Rocky for one" }], 4, 9, "i");
    expect(on).toEqual(rocky);
    expect(setStyle(on, 4, 9, "i")).toEqual([{ t: "See Rocky for one" }]);
  });

  it("make the whole range italic when part of it is", () => {
    expect(setStyle(rocky as { t: string }[], 0, 9, "i")).toEqual([
      { t: "See Rocky", s: ["i"] },
      { t: " for one" },
    ]);
  });

  it("find what was typed", () => {
    expect(insertedRange("See ", "See R", 5)).toEqual([4, 5]);
    expect(insertedRange("aa", "aaa", 2)).toEqual([1, 2]);
    expect(insertedRange("See R", "See ", 4)).toBeNull();
  });
});

describe("tidying when the maker leaves the field", () => {
  it("trims the ends, joins runs and collapses spaces", () => {
    expect(
      tidyParts([
        { t: "  See   " },
        { t: " Rocky ", s: ["i"] },
        { t: "" },
        { t: "  " },
      ]),
    ).toEqual([{ t: "See " }, { t: "Rocky", s: ["i"] }]);
  });

  it("keeps the space beside a reference", () => {
    const parts = link(" See 4-Across  ");
    expect(plainText(tidyParts(parts), numbers)).toBe("See 4-Across");
  });

  it("leaves nothing of a clue that is only spaces", () => {
    expect(tidyParts([{ t: "   " }])).toEqual([]);
  });
});

describe("words that wait for an entry's name", () => {
  it.each([
    "See ",
    "With ",
    "*With ",
    "Night light (see ",
    "A night sky, with ",
    "With 5-Across and ",
    "With 5- and ",
    "With 5-, ",
    "With 5-Across & ",
  ])("%s", (text) => expect(asksForEntry(text)).toBe(true));
  it.each([
    "",
    "See",
    "Oversee ",
    "Goes well with ",
    "With 5-Across, ",
    "Salt and ",
    "Class of 1999 and ",
    "See the ",
  ])("not %s", (text) => expect(asksForEntry(text)).toBe(false));
});
