// Times and sizes, on this machine: pnpm --filter @crossy/fill measure
import { gunzipSync } from "node:zlib";
import recorded from "../fixtures/recorded.json";
import { AutofillJob } from "../src/autofill";
import { BuildJob } from "../src/build";
import { survey } from "../src/survey";
import type { BuildResult, FillResult, Job } from "../src/types";
import { decodeWordList } from "../src/wordList";
import { listBytes } from "./shippedList";

const clock = () => performance.now();
const middle = (xs: number[]) => xs.sort((a, b) => a - b)[xs.length >> 1]!;
const ms = (x: number) => `${x.toFixed(1)} ms`;
const timed = (n: number, f: () => unknown) =>
  middle(
    Array.from({ length: n }, () => {
      const from = clock();
      f();
      return clock() - from;
    }),
  );

const bytes = listBytes();
const plain = gunzipSync(bytes);
const { lexicon } = decodeWordList(plain);
let memory = 0;
for (const t of lexicon.tables.values())
  memory +=
    t.letters.byteLength +
    t.scores.byteLength +
    t.bits.byteLength +
    t.all.byteLength;
console.log(`word list: ${bytes.length} bytes, ${plain.length} unzipped`);
console.log(`  unzip ${ms(timed(9, () => gunzipSync(bytes)))}`);
console.log(`  read and index ${ms(timed(9, () => decodeWordList(plain)))}`);
console.log(`  index in memory ${(memory / 1e6).toFixed(1)} MB`);

const ask = (grid: string, minScore: number) => ({
  requestId: "m",
  pattern: (recorded.grids as Record<string, string[]>)[grid]!,
  locked: [],
  wordLists: [],
  minScore,
  excluded: [],
  ownWords: 0,
});
const drain = <T>(job: Job<T>) => {
  const out: T[] = [];
  while (!job.done) out.push(...job.step(8));
  return out;
};
const numbers = (said: { trace?: { records: Int32Array } }[]) =>
  said.reduce((n, s) => n + (s.trace?.records.length ?? 0), 0);

console.log("\nsurvey");
for (const g of ["themed15", "g21"])
  console.log(`  ${g} ${ms(timed(21, () => survey(lexicon, ask(g, 50))))}`);

console.log("\nautofill: ending, time without and with the trace, its size");
for (const [g, minScore, budgetMs] of [
  ["mini5", 50, 10000],
  ["nine", 50, 10000],
  ["tight15", 50, 10000],
  ["themed15", 50, 10000],
  ["themed15", 60, 10000],
  ["open15", 50, 5000],
  ["g21", 60, 5000],
] as const) {
  const go = (trace: boolean) => {
    const job = new AutofillJob(
      lexicon,
      { ...ask(g, minScore), budgetMs, seed: 1, trace },
      clock,
    );
    return { said: drain(job), job };
  };
  const times: [number[], number[]] = [[], []];
  let last = go(true);
  for (let i = 0; i < (budgetMs === 5000 ? 0 : 15); i++)
    for (const trace of [false, true]) {
      last = go(trace);
      times[trace ? 1 : 0].push(last.job.ms);
    }
  const r = last.said.at(-1) as FillResult;
  const cost = times[0].length
    ? `${ms(middle(times[0]))} and ${ms(middle(times[1]))}`
    : `${ms(r.ms)}, ${r.filled} of ${r.entries}`;
  console.log(
    `  ${g} at ${minScore}: ${r.ending}, ${cost}, ${numbers(last.said) * 4} bytes`,
  );
}

console.log("\nbuildAround: ending, time without and with the trace, its size");
const NINE = ["BRISTOL", "GNOCCHI", "MARGO", "OSCAR"];
const FIFTEEN = ["EARLYBIRD", "CIRCADIANRHYTHM", "NIGHTOWLS"];
for (const [size, themeEntries, most, budgetMs] of [
  [9, NINE, 24, 10000],
  [11, ["EARLYBIRD", "NIGHTOWLS", "SUNRISE"], 36, 10000],
  [15, FIFTEEN, 67, 20000],
  [15, FIFTEEN, 42, 20000],
  [9, ["BIRDING", "UKULELE", "VERMONT", "ARCHIE", "PORTO"], 24, 5000],
] as const)
  for (const seed of [1, 2]) {
    const [off, on] = [false, true].map((trace) => {
      const said = drain(
        new BuildJob(
          lexicon,
          {
            requestId: "m",
            size,
            themeEntries,
            symmetry: "rotational",
            wordLists: [],
            minScore: 50,
            excluded: [],
            ownWords: 0,
            maxBlackSquares: most,
            budgetMs,
            seed,
            trace,
          },
          clock,
        ),
      );
      return { said, r: said.at(-1) as BuildResult };
    });
    const { r } = on!;
    console.log(
      `  ${size} by ${size}, ${themeEntries.length} theme entries, ${most} black at most, seed ${seed}: ${off!.r.ending} ${ms(off!.r.ms)}, ${r.ending} ${ms(r.ms)}, ${r.arrangements} arrangements, ${r.patterns} patterns, ${numbers(on!.said) * 4} bytes`,
    );
    if (r.pattern && seed === 1) console.log(`    ${r.pattern.join("/")}`);
  }
