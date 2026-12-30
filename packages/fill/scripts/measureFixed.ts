// How often a 15 by 15 is built round theme entries that are in the grid already, on this machine:
//   pnpm --filter @crossy/fill measure:fixed [seeds [budgetMs]]
// The same three to five theme entries are asked for five ways: free to go anywhere, fixed in
// ordinary symmetrical rows with the black squares that end them, and fixed there with 10, 20 and 30
// black squares more. Those are part of a complete pattern that every entry has words in, and that
// nobody knows to have a fill, as when a person draws one. One line of JSON a build, then the sums.
import { BuildJob } from "../src/build";
import { withPartners } from "../src/grid";
import { mulberry } from "../src/random";
import type { BuildResult } from "../src/types";
import { shippedList } from "./shippedList";

const N = 15;
const WORDS: Record<number, string[]> = {
  8: ["ELEPHANT", "UMBRELLA", "NOTEBOOK", "HEDGEHOG", "SANDWICH"],
  9: ["NIGHTOWLS", "EARLYBIRD", "SNOWFLAKE", "LIMESTONE", "PINEAPPLE"],
  10: ["SUNGLASSES", "CHOPSTICKS", "TABLECLOTH", "STRAWBERRY"],
  11: ["HONEYMOONER", "MARSHMALLOW", "TOUCHTYPIST", "LOSTLUGGAGE"],
  13: ["MIDNIGHTSNACK", "COFFEEANDCAKE", "SUNDAYDRIVING", "BIRTHDAYCARDS"],
  15: ["CIRCADIANRHYTHM", "SATURDAYMORNING", "LATEFORTHETRAIN"],
};
/** Lengths and rows, from the top. Rows pair up, and so do the lengths in them. */
const THEMES: [number[], number[]][] = [
  [
    [9, 15, 9],
    [3, 7, 11],
  ],
  [
    [11, 13, 11],
    [3, 7, 11],
  ],
  [
    [10, 8, 8, 10],
    [2, 5, 9, 12],
  ],
  [
    [13, 11, 11, 13],
    [2, 5, 9, 12],
  ],
  [
    [9, 8, 15, 8, 9],
    [2, 4, 7, 10, 12],
  ],
  [
    [10, 9, 11, 9, 10],
    [2, 4, 7, 10, 12],
  ],
];
const WAYS = ["free", "fixed", "10 more", "20 more", "30 more"] as const;

const [seeds, budget] = process.argv.slice(2).map(Number);
const { lexicon } = shippedList();
const clock = () => performance.now();
const base = {
  requestId: "m",
  size: N,
  symmetry: "rotational",
  wordLists: [],
  minScore: 50,
  excluded: [],
  ownWords: 0,
} as const;

function finish(job: BuildJob): BuildResult {
  for (;;)
    for (const said of job.step(1000)) if (said.type === "result") return said;
}

/** The entries in their rows: one to the left, the next to the right, and the middle one in the
 * middle. */
function inRows(words: string[], rows: number[]): string[] {
  const squares = Array<string>(N * N).fill(".");
  words.forEach((word, i) => {
    const row = rows[i]!;
    const room = N - word.length;
    const left = i % 2 === 0 ? 0 : room;
    const col =
      row === 7 ? room / 2 : row < 7 ? left : N - word.length - startOf(i);
    function startOf(k: number): number {
      return (words.length - 1 - k) % 2 === 0 ? 0 : room;
    }
    [...word].forEach((v, k) => (squares[row * N + col + k] = v));
    if (col > 0) squares[row * N + col - 1] = "#";
    if (col + word.length < N) squares[row * N + col + word.length] = "#";
  });
  return rowsOf(squares);
}
const rowsOf = (squares: string[]) =>
  Array.from({ length: N }, (_, r) =>
    squares.slice(r * N, (r + 1) * N).join(""),
  );

/** `pattern` with about this many more black squares, a pair at a time. */
function drawMore(
  pattern: string[],
  most: number,
  seed: number,
): string[] | null {
  const whole = finish(
    new BuildJob(
      lexicon,
      { ...base, pattern, themeEntries: [], budgetMs: 20_000, seed },
      clock,
      "pattern",
    ),
  ).pattern;
  if (whole === null) return null;
  const squares = [...pattern.join("")];
  const rand = mulberry(seed);
  const more = [...whole.join("")]
    .flatMap((v, q) => (v === "#" && squares[q] !== "#" ? [q] : []))
    .map((q) => ({ q, at: rand() }))
    .sort((a, b) => a.at - b.at);
  let left = most;
  for (const { q } of more) {
    if (left <= 0) break;
    for (const p of withPartners(q, N, N, "rotational"))
      if (squares[p] !== "#") {
        squares[p] = "#";
        left--;
      }
  }
  return rowsOf(squares);
}

const sums = new Map<string, number[]>();
for (let seed = 1; seed <= (seeds || 6); seed++)
  for (const [lengths, rows] of THEMES) {
    const used = new Map<number, number>();
    const words = lengths.map((L) => {
      const k = used.get(L) ?? 0;
      used.set(L, k + 1);
      return WORDS[L]![(seed + k) % WORDS[L]!.length]!;
    });
    const placed = inRows(words, rows);
    for (const way of WAYS) {
      const pattern =
        way === "free"
          ? undefined
          : way === "fixed"
            ? placed
            : drawMore(placed, parseInt(way), seed);
      if (pattern === null) {
        console.log(JSON.stringify({ way, lengths, seed, ending: "undrawn" }));
        continue;
      }
      const { ending, ms, patterns, blockedBy } = finish(
        new BuildJob(
          lexicon,
          {
            ...base,
            ...(pattern && { pattern }),
            themeEntries: pattern ? [] : words,
            budgetMs: budget || 30_000,
            seed,
          },
          clock,
        ),
      );
      console.log(
        JSON.stringify({
          way,
          lengths,
          seed,
          ending,
          blockedBy,
          ms: Math.round(ms),
          patterns,
          black: pattern?.join("").replace(/[^#]/g, "").length,
        }),
      );
      const key = `${way}, ${lengths.length} entries`;
      sums.set(key, [
        ...(sums.get(key) ?? []),
        ending === "filled" ? ms : Infinity,
      ]);
    }
  }
for (const way of WAYS)
  for (const n of [3, 4, 5]) {
    const all = (sums.get(`${way}, ${n} entries`) ?? []).sort((a, b) => a - b);
    const built = all.filter((ms) => ms < Infinity).length;
    const middle = all[Math.floor(all.length / 2)]!;
    console.log(
      `${way}, ${n} entries: ${built} of ${all.length} built, middle time ${middle < Infinity ? `${Math.round(middle)} ms` : "none"}`,
    );
  }
