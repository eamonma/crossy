import { describe, expect, it } from "vitest";
import { derive } from "@crossy/studio";
import { drawn } from "../contracts/fakes";
import { scoresOf, statisticsOf } from "./statisticsOf";

const of = (...rows: string[]) => statisticsOf(derive(drawn(rows)));

describe("statistics", () => {
  it("counts entries by length, with the gaps between them", () => {
    // Across: 4 and 2. Down: four of 2.
    const { lengths, averageLength } = of("CATS", "..#.");
    expect(lengths).toEqual([
      { length: 2, count: 4 },
      { length: 3, count: 0 },
      { length: 4, count: 1 },
    ]);
    expect(averageLength).toBe(2.4);
  });

  it("counts letters, with the ones not used", () => {
    const { letters } = of("ABA", "...");
    expect(letters.slice(0, 3)).toEqual([
      { letter: "A", count: 2 },
      { letter: "B", count: 1 },
      { letter: "C", count: 0 },
    ]);
    expect(letters.filter(({ count }) => count === 0)).toHaveLength(24);
  });

  it("has nothing to say about a grid with no entries", () => {
    expect(of("#")).toMatchObject({ averageLength: null, lengths: [] });
  });
});

it("scores: the lowest first, unlisted words before them, theme entries not judged", () => {
  const view = derive(
    drawn(["CAT", "###", "QXZ", "###", "WED", "###", "SUN"], {
      themeEntries: ["sun"],
    }),
  );
  const { average, lowest } = scoresOf(
    view.entries,
    new Map<string, number | null>([
      ["CAT", 60],
      ["QXZ", null],
      ["WED", 51],
      ["SUN", 90],
    ]),
  );
  expect(lowest.map(({ entry, score }) => [entry.letters, score])).toEqual([
    ["QXZ", null],
    ["WED", 51],
    ["CAT", 60],
  ]);
  expect(average).toBe(56);
});
