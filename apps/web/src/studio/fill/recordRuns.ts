// Records the runs in studio/motion/recorded: real ones, on the shipped word list. Run it by hand,
// from apps/web, after a change to the filler: npx tsx src/studio/fill/recordRuns.ts
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { gunzipSync } from "node:zlib";
import {
  AutofillJob,
  BuildJob,
  decodeWordList,
  WORD_LISTS,
} from "@crossy/fill";
import { packRun } from "../motion/recorded/format";
import type { RecordedRun } from "../motion/recorded/format";

const require = createRequire(import.meta.url);
const { lexicon } = decodeWordList(
  gunzipSync(
    readFileSync(require.resolve("@crossy/fill/words/cwl-2024-01-07.words")),
  ),
);
const clock = () => performance.now();
const base = {
  requestId: "recorded",
  wordLists: WORD_LISTS.map(({ id, version }) => ({ id, version })),
  minScore: 50,
  excluded: [],
  ownWords: 0,
  trace: true,
};

type Said = { trace?: RecordedRun["chunks"][number]["chunk"] };
function run(
  name: string,
  job: { done: boolean; ms: number; step(ms: number): unknown[] },
  pattern: string[],
  themeEntries: string[] = [],
): void {
  const chunks: { at: number; chunk: NonNullable<Said["trace"]> }[] = [];
  let result: unknown;
  while (!job.done)
    for (const said of job.step(8) as (Said & object)[]) {
      const { trace, ...rest } = said;
      if (trace) chunks.push({ at: Math.round(job.ms), chunk: trace });
      result = rest;
    }
  const packed = packRun({
    pattern,
    themeEntries,
    chunks,
    result: result as RecordedRun["result"],
  });
  const text = JSON.stringify(packed);
  writeFileSync(
    new URL(`../motion/recorded/${name}.json`, import.meta.url),
    `${text}\n`,
  );
  const { ending, ms } = result as RecordedRun["result"];
  console.log(`${name}: ${ending}, ${Math.round(ms)} ms, ${text.length} bytes`);
}

const fill = (name: string, pattern: string[], seed: number, minScore = 50) =>
  run(
    name,
    new AutofillJob(
      lexicon,
      { ...base, pattern, locked: [], minScore, seed, budgetMs: 20_000 },
      clock,
    ),
    pattern,
  );
const build = (
  name: string,
  size: number,
  themeEntries: string[],
  seed: number,
) =>
  run(
    name,
    new BuildJob(
      lexicon,
      {
        ...base,
        size,
        themeEntries,
        symmetry: "rotational",
        seed,
        budgetMs: 20_000,
      },
      clock,
    ),
    Array.from({ length: size }, () => ".".repeat(size)),
    themeEntries,
  );

const FIFTEEN = [
  "....#.....#....",
  "....#.....#....",
  "....#.....#....",
  ".........#.....",
  "####...##......",
  "......#....#...",
  "....##......###",
  "...............",
  "###......##....",
  "...#....#......",
  "......##...####",
  ".....#.........",
  "....#.....#....",
  "....#.....#....",
  "....#.....#....",
];
const TWENTY_ONE = [
  "....######...#...#...",
  "......####...#...#...",
  "......#......#.......",
  "##.........#...##...#",
  "...#......#.....#....",
  "....##......#........",
  ".........#.......#...",
  "#.....#....#.......##",
  "###....#.....#.......",
  "...............#.....",
  "....##....#....##....",
  ".....#...............",
  ".......#.....#....###",
  "##.......#....#.....#",
  "...#.......#.........",
  "........#......##....",
  "....#.....#......#...",
  "#...##...#.........##",
  ".......#......#......",
  "...#...#...####......",
  "...#...#...######....",
];
fill("small", ["#...#", ".....", ".....", ".....", "#...#"], 1);
fill("fifteen", FIFTEEN, 6);
fill("twentyOne", TWENTY_ONE, 2);
build("buildEleven", 11, ["EARLYBIRD", "NIGHTOWLS", "SUNRISE"], 3);
build("buildFifteen", 15, ["EARLYBIRD", "CIRCADIANRHYTHM", "NIGHTOWLS"], 3);
