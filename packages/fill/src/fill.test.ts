// What each job promises, on the shipped list and on small ones where the answer can be seen.
import { describe, expect, test } from "vitest";
import { shippedList } from "../scripts/shippedList";
import { AutofillJob, type AutofillRequest } from "./autofill";
import { CandidatesJob } from "./candidates";
import { FixesJob, type FixesRequest } from "./fixes";
import { readGrid, toRows } from "./grid";
import { Lexicon } from "./lexicon";
import { Search } from "./search";
import { setUp, survey } from "./survey";
import { TracePlayer } from "./trace";
import type {
  FilledSquares,
  FillRequest,
  FillResult,
  Job,
  SuggestedFix,
} from "./types";

const { lexicon } = shippedList();
/** The squares CAT ORE WED: COW ARE TED reads it down. */
const small = Lexicon.fromEntries(
  ["CAT", "ORE", "WED", "COW", "ARE", "TED"].map((w) => [w, 60] as const),
);
const OPEN3 = ["...", "...", "..."];
const THEMED = [
  "....#.....#....",
  "....#.....#....",
  "....#.....#....",
  "EARLYBIRD#.....",
  "####...##......",
  "......#....#...",
  "....##......###",
  "CIRCADIANRHYTHM",
  "###......##....",
  "...#....#......",
  "......##...####",
  ".....#NIGHTOWLS",
  "....#.....#....",
  "....#.....#....",
  "....#.....#....",
];
/** Too open to fill in any time a test has. */
const WIDE = Array.from({ length: 15 }, () => ".".repeat(15));

const ask = (
  pattern: string[],
  more: Partial<FillRequest> = {},
): FillRequest => ({
  requestId: "r",
  pattern,
  locked: [],
  wordLists: [],
  minScore: 50,
  excluded: [],
  ownWords: 0,
  ...more,
});
/** Moves a tick each time it is read, so a budget is a number of steps. */
const ticking = (by = 1) => {
  let now = 0;
  return () => (now += by);
};
const drain = <T>(job: Job<T>, ms = 1000): T[] => {
  const out: T[] = [];
  while (!job.done) out.push(...job.step(ms));
  return out;
};
const autofill = (
  lex: Lexicon,
  req: FillRequest & Partial<AutofillRequest>,
  clock = ticking(),
  slice = 1000,
) => {
  const job = new AutofillJob(lex, { budgetMs: 1e6, seed: 1, ...req }, clock);
  const said = drain(job, slice);
  return { job, said, result: said.at(-1) as FillResult };
};
const written = (rows: string[], squares: FilledSquares) => {
  const grid = rows.join("").split("");
  for (const [i, v] of squares) grid[i] = v;
  return toRows(grid, rows[0]!.length);
};
const wordsOf = (rows: string[]) => readGrid(rows).slots.map((s) => s.letters);

describe("autofill", () => {
  test("filled: every entry is a word of the list, none twice, and the maker's stay", () => {
    const { result } = autofill(lexicon, ask(THEMED));
    expect(result.ending).toBe("filled");
    const rows = written(THEMED, result.squares);
    const words = wordsOf(rows);
    expect(rows.join("")).not.toContain(".");
    expect(new Set(words).size).toBe(words.length);
    expect(rows[3]!.slice(0, 9)).toBe("EARLYBIRD");
    const own = new Set(["EARLYBIRD", "CIRCADIANRHYTHM", "NIGHTOWLS"]);
    for (const w of words)
      if (!own.has(w))
        expect(lexicon.scoreOf(w) ?? 0, w).toBeGreaterThanOrEqual(50);
    expect(result.filled).toBe(result.entries);
    expect(result.trouble).toBeNull();
  });

  test("the same seed gives the same fill, another seed another", () => {
    // How fast the clock runs does not matter.
    const fill = (seed: number, by: number) =>
      autofill(lexicon, { ...ask(THEMED), seed }, ticking(by)).result.squares;
    expect(fill(3, 1)).toEqual(fill(3, 7));
    expect(fill(3, 1)).not.toEqual(fill(4, 1));
  });

  test("cannot be filled: only when every possibility was tried", () => {
    // Every entry starts with words, and no set of them agrees.
    const lex = Lexicon.fromEntries(
      ["CAT", "ORE", "WED", "COW", "ARE", "TUD"].map((w) => [w, 60] as const),
    );
    const { result } = autofill(lex, ask(OPEN3));
    expect(result.ending).toBe("cannotBeFilled");
    expect(result.squares).toEqual([]);
    expect(result.trouble).not.toBeNull();
  });

  test("cannot be filled, before any search, names an entry with no words", () => {
    const { result } = autofill(lexicon, ask(["QX.", "...", "..."]));
    expect(result.ending).toBe("cannotBeFilled");
    expect(result.trouble).toEqual({
      kind: "noWords",
      entry: { dir: "across", row: 0, col: 0 },
      letters: "QX?",
    });
  });

  test("ran out of time: keeps the best it reached, says it proved nothing, and can go on", () => {
    const { job, said, result } = autofill(
      lexicon,
      {
        ...ask(WIDE),
        budgetMs: 600,
        everyMs: 50,
      },
      ticking(),
      60,
    );
    expect(result.ending).toBe("ranOutOfTime");
    expect(result.trouble).toBeNull();
    expect(result.filled).toBeGreaterThan(0);
    expect(result.filled).toBeLessThan(result.entries);
    expect(result.squares.length).toBeGreaterThan(0);
    expect(said.length).toBeGreaterThan(1);
    const best = said.map((s) => s.filled);
    expect(best).toEqual([...best].sort((a, b) => a - b));
    const nodes = job.search!.nodes;
    expect(job.resume(600)).toBe(true);
    const more = drain(job).at(-1) as FillResult;
    expect(more.ending).toBe("ranOutOfTime");
    expect(job.search!.nodes).toBeGreaterThan(nodes);
    expect(more.filled).toBeGreaterThanOrEqual(result.filled);
  });

  test("stopped: one slice at most, and it keeps what it had", () => {
    const job = new AutofillJob(
      lexicon,
      { ...ask(WIDE), budgetMs: 1e6, seed: 1 },
      ticking(),
    );
    job.step(200);
    const [result] = job.stop() as FillResult[];
    expect(result!.ending).toBe("stopped");
    expect(result!.squares.length).toBeGreaterThan(0);
    expect(job.done).toBe(true);
    expect(job.stop()).toEqual([]);
  });

  test("an area: only its squares are filled, and the entries through them are words", () => {
    const squares = [0, 1, 2, 3, 15, 16, 17, 18, 30, 31, 32, 33];
    const { result } = autofill(lexicon, { ...ask(THEMED), squares });
    expect(result.ending).toBe("filled");
    expect(result.squares.map(([i]) => i)).toEqual(squares);
    const after = survey(lexicon, ask(written(THEMED, result.squares)));
    expect(after.fillable).not.toBe("no");
  });

  test("locked squares stay as they are, letters or none", () => {
    const { result } = autofill(lexicon, ask(THEMED, { locked: [0, 1] }));
    expect(result.squares.some(([i]) => i === 0 || i === 1)).toBe(false);
  });

  test("an excluded word is not used, unless the maker put it there", () => {
    const { result } = autofill(small, ask(OPEN3, { excluded: ["ORE"] }));
    expect(result.ending).toBe("cannotBeFilled");
    const own = autofill(
      small,
      ask(["...", "ORE", "..."], { excluded: ["ORE"] }),
    );
    expect(own.result.ending).toBe("filled");
    expect(written(["...", "ORE", "..."], own.result.squares)).toEqual([
      "CAT",
      "ORE",
      "WED",
    ]);
  });

  test("an entry the list lacks stands when the maker filled it, whatever the minimum score", () => {
    const rows = ["XAT", "ORE", "WED"];
    const s = survey(small, ask(rows, { minScore: 90 }));
    expect(s.fillable).toBe("yes");
  });

  test("a rebus square is part of both words", () => {
    const lex = Lexicon.fromEntries(
      ["HEART", "BEARD", "HOB", "TAD", "OXA"].map((w) => [w, 60] as const),
    );
    // H[EAR]T over B[EAR]D would need more letters down: the rebus stands in the middle row.
    const rows = ["...", "#E#", "#.#"];
    const g = survey(lex, ask(rows, { rebus: [[4, "EAR"]] }));
    expect(g.entries[1]).toMatchObject({ wordsThatFit: 2 });
  });
});

describe("the trace", () => {
  test("a player fed the trace holds what the search holds, at every pause", () => {
    for (const [rows, seed] of [
      [THEMED, 1],
      [WIDE, 2],
    ] as const) {
      const { grid, problem } = setUp(ask(rows), lexicon);
      problem.init();
      const search = new Search(problem, { seed, trace: true });
      const player = new TracePlayer(search.opening(grid));
      let steps = 0;
      let checked = 0;
      while (player.ended < 0 && steps < 1500) {
        search.run(() => ++steps % 7 === 0);
        player.feed(search.take());
        // Between a failed word and its undoing the search is half way through a step.
        if (search.betweenSteps) {
          checked++;
          grid.slots.forEach((_, i) => {
            const n = problem.count(i);
            if (player.counts[i] !== n) throw new Error(`count of ${i}`);
            if (player.fails[i] !== problem.weight[i]! - 1)
              throw new Error(`fails of ${i}`);
          });
          expect(player.settled).toBe(search.settledNow());
        }
      }
      expect(checked).toBeGreaterThan(5);
    }
  });

  test("the player's letters are the fill, and the trace arrives with every progress", () => {
    const { said, result } = autofill(lexicon, {
      ...ask(THEMED),
      trace: true,
      everyMs: 0,
    });
    const job = new AutofillJob(
      lexicon,
      { ...ask(THEMED), budgetMs: 1e6, seed: 1, trace: true, everyMs: 0 },
      ticking(),
    );
    const pieces = drain(job, 20);
    expect(pieces.length).toBeGreaterThan(3);
    for (const list of [said, pieces]) {
      const player = new TracePlayer(list[0]!.trace!.open!);
      for (const p of list) player.feed(p.trace!);
      expect(player.ended).toBe(0);
      for (const [i, v] of result.squares) expect(player.letterAt(i)).toBe(v);
    }
  });
});

describe("candidates", () => {
  const entry = { dir: "across", row: 0, col: 0 } as const;

  test("yes is a fill found, no is a proof, and a later report replaces an earlier one", () => {
    const lex = Lexicon.fromEntries(
      ["CAT", "COT", "ORE", "WED", "COW", "ARE", "TED"].map(
        (w) => [w, 60] as const,
      ),
    );
    const job = new CandidatesJob(
      lex,
      { ...ask(OPEN3), entry, limit: 10, proveMs: 1e5 },
      ticking(),
    );
    const last = new Map(drain(job).map((c) => [c.word, c]));
    expect(last.get("CAT")!.works).toBe("yes");
    expect(last.get("COW")!.works).toBe("yes"); // the same grid on its side
    expect(last.get("COT")).toMatchObject({ works: "no" });
    expect(last.get("COT")!.stuck).toBeDefined();
    expect([...last.values()].some((c) => c.works === "notSure")).toBe(false);
  });

  test("without time to prove, a word that is not ruled out is not sure", () => {
    const job = new CandidatesJob(
      lexicon,
      { ...ask(THEMED), entry, limit: 12 },
      ticking(),
    );
    const got = drain(job);
    expect(got.filter((c) => c.works === "notSure")).toHaveLength(12);
    expect(got.some((c) => c.works === "yes")).toBe(false);
    for (const c of got) if (c.works === "no") expect(c.trouble).toBeDefined();
  });

  test("a grid that is stuck already judges no word", () => {
    const rows = THEMED.map((r, i) => (i === 14 ? "QX" + r.slice(2) : r));
    const job = new CandidatesJob(
      lexicon,
      { ...ask(rows), entry, limit: 5, proveMs: 50 },
      ticking(),
    );
    expect(job.trouble!.kind).toBe("noWords");
    expect(drain(job).every((c) => c.works !== "yes")).toBe(true);
  });
});

describe("suggested fixes", () => {
  const fixes = (lex: Lexicon, req: FillRequest & Partial<FixesRequest>) =>
    drain<SuggestedFix>(
      new FixesJob(lex, { eachMs: 1e5, budgetMs: 1e9, ...req }, ticking()),
    );

  test("each one, made, leaves a grid that can be filled when it says so", () => {
    const rows = ["CAT", "O.X", "..."];
    const got = fixes(small, ask(rows));
    expect(got.length).toBeGreaterThan(0);
    for (const f of got) {
      const grid = rows.join("").split("");
      for (const i of f.squares) grid[i] = ".";
      const after = autofill(small, ask(toRows(grid, 3))).result.ending;
      expect(after).toBe(f.works === "yes" ? "filled" : "ranOutOfTime");
    }
    expect(got.some((f) => f.squares.includes(5))).toBe(true);
  });

  test("a locked square is never cleared, or turned to or from black", () => {
    const rows = ["CAT", "O.X", "..."];
    expect(fixes(small, ask(rows, { locked: [5] }))).toEqual([]);
  });

  test("a lower minimum score is tried first, and says how many words then fit", () => {
    const lex = Lexicon.fromEntries([
      ["CAT", 60],
      ["ORE", 60],
      ["WED", 60],
      ["COW", 60],
      ["ARE", 60],
      ["TED", 51],
    ]);
    const [first] = fixes(lex, {
      ...ask(["CAT", "...", "..."], { minScore: 60 }),
      minScores: [55, 50, 70],
    });
    expect(first).toMatchObject({
      change: "lowerMinScore",
      minScore: 50,
      works: "yes",
      wordsThatFit: 1,
    });
  });
});

describe("crude words", () => {
  const words = [
    ["CAT", 60],
    ["CUT", 90],
    ["COT", 60],
  ] as const;
  const lex = Lexicon.fromEntries(words, new Set(["CUT"]));
  const row = (more: Partial<FillRequest> = {}) => {
    const job = new CandidatesJob(
      lex,
      {
        ...ask(["C?T".replace("?", ".")], more),
        entry: { dir: "across", row: 0, col: 0 },
        limit: 9,
      },
      () => 0,
    );
    const out: string[] = [];
    while (!job.done) out.push(...job.step(10).map((c) => c.word));
    return out.sort();
  };

  test("are not suggested or counted unless the request allows them", () => {
    expect(row()).toEqual(["CAT", "COT"]);
    expect(row({ crude: true })).toEqual(["CAT", "COT", "CUT"]);
    expect(survey(lex, ask(["C.T"])).entries[0]!.wordsThatFit).toBe(2);
  });

  test("stand when the maker typed one", () => {
    expect(survey(lex, ask(["CUT"])).fillable).toBe("yes");
  });
});

describe("words that fit an entry", () => {
  const entry = { dir: "across" as const, row: 0, col: 0 };
  const list = (more: { like?: string } = {}) => {
    const job = new CandidatesJob(
      small,
      { ...ask(OPEN3), entry, limit: 9, ...more },
      () => 0,
    );
    const out = [];
    while (!job.done) out.push(...job.step(10));
    return out;
  };

  test("each says which crossing entry it leaves with the fewest words", () => {
    const cat = list().find((c) => c.word === "CAT")!;
    expect(cat.leaves).toMatchObject({ words: 1 });
    expect(["COW", "ARE", "TED"]).toContain(cat.leaves!.only);
  });

  test("can be narrowed to a pattern", () => {
    expect(list({ like: "?O?" }).map((c) => c.word)).toEqual(["COW"]);
  });
});
