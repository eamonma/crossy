// How well a grid is built in each symmetry, on this machine:
//   pnpm --filter @crossy/fill measure:build [symmetry,... [size,... [seed,... [budgetMs]]]]
// One line of JSON a build. Themes are lengths, so every symmetry is asked for the same words:
// some pair up as makers pair them, some do not.
import { BuildJob } from "../src/build";
import { readGrid, type Symmetry } from "../src/grid";
import type { BuildResult } from "../src/types";
import { shippedList } from "./shippedList";

const WORDS: Record<number, string[]> = {
  3: ["OWL", "JAM", "FOX"],
  4: ["PEAR", "MOON", "KITE", "LAMP", "SWAN"],
  5: ["PIANO", "TULIP", "RIVER", "HONEY", "CLOUD"],
  6: ["VIOLIN", "WALNUT", "PEPPER", "CANYON", "SPIDER"],
  7: ["BICYCLE", "PENGUIN", "LANTERN", "CUSTARD", "THUNDER"],
  8: ["ELEPHANT", "UMBRELLA", "NOTEBOOK", "HEDGEHOG", "SANDWICH"],
  9: ["NIGHTOWLS", "EARLYBIRD", "SNOWFLAKE", "LIMESTONE", "PINEAPPLE"],
  10: ["SUNGLASSES", "CHOPSTICKS", "TABLECLOTH", "STRAWBERRY"],
  11: ["HONEYMOONER", "MARSHMALLOW", "TOUCHTYPIST", "LOSTLUGGAGE"],
  12: ["LIGHTSLEEPER", "SWIMMINGPOOL", "KITCHENTABLE", "WINTERGARDEN"],
  13: ["MIDNIGHTSNACK", "COFFEEANDCAKE", "SUNDAYDRIVING", "BIRTHDAYCARDS"],
  15: [
    "CIRCADIANRHYTHM",
    "SATURDAYMORNING",
    "LATEFORTHETRAIN",
    "AROOMWITHAPIANO",
  ],
  19: ["ALETTERFROMMYMOTHER", "THELONGWAYHOMEAGAIN"],
  21: ["EVERYBODYLOVESAPARADE"],
};
const THEMES: Record<number, number[][]> = {
  5: [[], [5], [5, 4], [5, 3], [5, 5]],
  7: [[], [7], [5, 5], [6, 4], [7, 5, 4]],
  9: [[], [9], [7, 7], [8, 5], [7, 6, 5], [6, 6, 4, 4], [9, 7, 7]],
  11: [[], [11], [9, 9], [8, 5], [8, 8], [7, 11, 7], [9, 8, 5], [6, 6, 6, 6]],
  13: [[], [13], [11, 11], [10, 7], [9, 13, 9], [9, 8, 7], [8, 8, 8, 8]],
  15: [
    [],
    [15],
    [13, 13],
    [11, 8],
    [9, 15, 9],
    [10, 15, 10],
    [12, 9, 7],
    [13, 11, 11, 13],
    [8, 8, 8, 8],
  ],
  21: [[], [21], [15, 15], [12, 9, 7], [11, 11, 9, 9], [19, 21, 19]],
};
const ALL: Symmetry[] = [
  "rotational",
  "none",
  "leftRight",
  "upDown",
  "diagonal",
  "antiDiagonal",
  "quarterTurn",
];

const [symmetries, sizes, seeds, budgetMs] = process.argv.slice(2);
const { lexicon } = shippedList();
const clock = () => performance.now();

/** The theme's words: a different set of them for each seed. */
function themeOf(lengths: readonly number[], seed: number): string[] {
  const used = new Map<number, number>();
  return lengths.map((L) => {
    const k = used.get(L) ?? 0;
    used.set(L, k + 1);
    return WORDS[L]![(seed + k) % WORDS[L]!.length]!;
  });
}

for (const seed of (seeds ?? "1,2,3").split(",").map(Number))
  for (const size of (sizes ?? "5,9,11,13,15,21").split(",").map(Number))
    for (const lengths of THEMES[size]!)
      for (const symmetry of symmetries ? symmetries.split(",") : ALL) {
        const themeEntries = themeOf(lengths, seed);
        const job = new BuildJob(
          lexicon,
          {
            requestId: "m",
            size,
            themeEntries,
            symmetry: symmetry as Symmetry,
            otherSymmetries: ALL.filter((s) => s !== "quarterTurn"),
            wordLists: [],
            minScore: 50,
            excluded: [],
            ownWords: 0,
            budgetMs: Number(budgetMs ?? 30_000),
            seed,
          },
          clock,
        );
        let r: BuildResult | null = null;
        while (!job.done)
          for (const said of job.step(8)) if (said.type === "result") r = said;
        const {
          ending,
          fitsWith,
          ms,
          arrangements,
          patterns,
          pattern,
          places,
        } = r!;
        const slots = pattern ? readGrid(pattern).slots : [];
        const scores = slots
          .map((s) => s.letters)
          .filter((w) => !themeEntries.includes(w))
          .map((w) => lexicon.scoreOf(w)!);
        console.log(
          JSON.stringify({
            symmetry,
            size,
            lengths,
            seed,
            ending,
            fitsWith,
            ms: Math.round(ms),
            arrangements,
            patterns,
            words: slots.length,
            black: pattern?.join("").replace(/[^#]/g, "").length ?? 0,
            threes: slots.filter((s) => s.L === 3).length,
            score: scores.reduce((a, b) => a + b, 0) / scores.length || 0,
            low: scores.filter((x) => x < 60).length,
            pattern,
            places,
          }),
        );
      }
