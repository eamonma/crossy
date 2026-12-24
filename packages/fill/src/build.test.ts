import { describe, expect, test } from "vitest";
import { shippedList } from "../scripts/shippedList";
import { BuildJob, type BuildAroundRequest } from "./build";
import {
  BuildCode,
  BuildRecorder,
  BuildTracePlayer,
  GaveUp,
} from "./buildTrace";
import {
  readGrid,
  soundPattern,
  toRows,
  withPartners,
  type Symmetry,
} from "./grid";
import { Lexicon, wordAt } from "./lexicon";
import { mulberry } from "./random";
import { Search } from "./search";
import { setUp } from "./survey";
import { TracePlayer } from "./trace";
import type { BuildResult } from "./types";

const { lexicon } = shippedList();

const run = (
  lex: Lexicon,
  req: Partial<BuildAroundRequest>,
  { slice = 50, by = 0.05 } = {},
) => {
  let now = 0;
  const job = new BuildJob(
    lex,
    {
      requestId: "b",
      size: 9,
      themeEntries: [],
      symmetry: "rotational",
      wordLists: [],
      minScore: 50,
      excluded: [],
      ownWords: 0,
      budgetMs: 8000,
      seed: 1,
      everyMs: 0,
      ...req,
    },
    () => (now += by),
  );
  const said = [];
  while (!job.done) said.push(...job.step(slice));
  return { said, result: said.at(-1) as BuildResult };
};

const THEME = ["BRISTOL", "GNOCCHI", "MARGO", "OSCAR"];
const SYMMETRIES = [
  "none",
  "rotational",
  "quarterTurn",
  "leftRight",
  "upDown",
  "diagonal",
  "antiDiagonal",
] as const;

describe("buildAround", () => {
  test("a filled grid holds every theme entry where it says, by the rules", () => {
    const { result } = run(lexicon, { themeEntries: THEME });
    expect(result.ending).toBe("filled");
    const rows = result.pattern!;
    const { slots, squares } = readGrid(rows);
    THEME.forEach((w, i) => {
      const p = result.places![i]!;
      const s = slots.find(
        (x) => x.dir === p.dir && x.row === p.row && x.col === p.col,
      );
      expect(s?.letters).toBe(w);
    });
    const words = slots.map((s) => s.letters);
    expect(new Set(words).size).toBe(words.length);
    for (const w of words)
      if (!THEME.includes(w)) expect(lexicon.has(w), w).toBe(true);
    expect(
      soundPattern(squares, 9, 9, { min: 3, uncheckedAllowed: false }),
    ).toBe(true);
    squares.forEach((v, i) => {
      if (v !== "#") return;
      for (const p of withPartners(i, 9, 9, "rotational"))
        expect(squares[p]).toBe("#");
    });
    expect(squares.filter((v) => v === "#").length).toBeLessThanOrEqual(24);
  });

  describe.each(SYMMETRIES)(
    "the grid has the symmetry asked for, and every theme entry: %s",
    (symmetry) => {
      test.each([
        [9, []],
        [9, ["BRISTOL", "GNOCCHI"]],
        [11, ["EARLYBIRD", "OSCAR"]],
        [15, ["EARLYBIRD", "NIGHTOWLS"]],
      ] as const)("size %i with %j", (size, themeEntries) => {
        const { result } = run(lexicon, {
          size,
          themeEntries,
          symmetry,
          budgetMs: 30_000,
        });
        expect(result.ending).toBe("filled");
        const { squares, slots } = readGrid(result.pattern!);
        squares.forEach((v, i) => {
          for (const p of withPartners(i, size, size, symmetry))
            expect(squares[p] === "#").toBe(v === "#");
        });
        themeEntries.forEach((w, i) => {
          const { dir, row, col } = result.places![i]!;
          const at = slots.find(
            (x) => x.dir === dir && x.row === row && x.col === col,
          );
          expect(at?.letters).toBe(w);
        });
        const rules = { min: 3, uncheckedAllowed: false };
        expect(soundPattern(squares, size, size, rules)).toBe(true);
      });
    },
  );

  test("a 15 by 15 is found from more than one start, and looks like one", () => {
    const themeEntries = ["EARLYBIRD", "CIRCADIANRHYTHM", "NIGHTOWLS"];
    for (const seed of [1, 2, 3]) {
      const { result } = run(lexicon, {
        size: 15,
        themeEntries,
        budgetMs: 20_000,
        seed,
      });
      expect(result.ending).toBe("filled");
      const { slots, squares } = readGrid(result.pattern!);
      const words = slots.map((s) => s.letters);
      for (const w of themeEntries) expect(words).toContain(w);
      expect(squares.filter((v) => v === "#").length).toBeLessThanOrEqual(45);
    }
  });

  test("a theme entry longer than the grid is found out at once", () => {
    const { result } = run(lexicon, {
      size: 13,
      themeEntries: ["CIRCADIANRHYTHM"],
      budgetMs: 1e6,
    });
    expect(result.ending).toBe("cannotBeFilled");
    expect(result.arrangements).toBe(0);
  });

  test("a mirror tells Across from Down: a grid turned on its side is not as good", () => {
    // Four letters can't lie across the middle of a row of five.
    const { result } = run(lexicon, {
      size: 5,
      themeEntries: ["PEAR"],
      symmetry: "leftRight",
    });
    expect(result.ending).toBe("filled");
    expect(result.places![0]!.dir).toBe("down");
  });

  test("when no grid has this symmetry, one that holds the theme entries is named", () => {
    const asked = {
      size: 5,
      themeEntries: ["PIANO", "PEAR"],
      symmetry: "quarterTurn",
      budgetMs: 30_000,
    } as const;
    const { result } = run(lexicon, {
      ...asked,
      otherSymmetries: ["leftRight", "rotational"],
    });
    expect(result).toMatchObject({
      ending: "cannotBeFilled",
      symmetry: "quarterTurn",
    });
    // What it names is no guess: a grid is built there.
    const { result: there } = run(lexicon, {
      ...asked,
      symmetry: result.fitsWith!,
    });
    expect(there.ending).toBe("filled");
    // Nobody asked, so nothing is looked for or said.
    expect(run(lexicon, asked).result).not.toHaveProperty("fitsWith");
    const none = run(lexicon, { ...asked, otherSymmetries: ["quarterTurn"] });
    expect(none.result).not.toHaveProperty("fitsWith");
  });

  test("a symmetry that hardly holds the theme entries is given up early for one that does", () => {
    const { result } = run(
      lexicon,
      {
        size: 13,
        themeEntries: ["LIGHTSLEEPER", "SWIMMINGPOOL", "KITCHENTABLE"],
        symmetry: "quarterTurn",
        otherSymmetries: ["rotational"],
        budgetMs: 30_000,
      },
      { by: 0.2 },
    );
    expect(result).toMatchObject({
      ending: "ranOutOfTime",
      patterns: 0,
      fitsWith: "rotational",
    });
    expect(result.ms).toBeLessThan(15_000);
  });

  test("an excluded word is not used, though a theme entry may be one", () => {
    const first = run(lexicon, { themeEntries: ["ONION"], size: 5 }).result;
    const used = readGrid(first.pattern!)
      .slots.map((s) => s.letters)
      .find((w) => w !== "ONION")!;
    const again = run(lexicon, {
      themeEntries: ["ONION"],
      size: 5,
      excluded: [used, "ONION"],
    }).result;
    expect(again.ending).toBe("filled");
    const words = readGrid(again.pattern!).slots.map((s) => s.letters);
    expect(words).toContain("ONION");
    expect(words).not.toContain(used);
  });

  test("running out of time proves nothing; stopping says so", () => {
    const short = run(lexicon, { themeEntries: THEME, budgetMs: 1 }).result;
    expect(short.ending).toBe("ranOutOfTime");
    expect(short.pattern).toBeNull();
    const job = new BuildJob(
      lexicon,
      {
        requestId: "b",
        size: 9,
        themeEntries: THEME,
        symmetry: "rotational",
        wordLists: [],
        minScore: 50,
        excluded: [],
        ownWords: 0,
        budgetMs: 1e6,
        seed: 1,
      },
      () => performance.now(),
    );
    job.step(1);
    expect(job.stop()).toMatchObject([{ type: "result", ending: "stopped" }]);
    expect(job.done).toBe(true);
  });

  test("theme entries are letters", () => {
    expect(() => run(lexicon, { themeEntries: ["HOT DOG"] })).toThrow();
  });
});

// "Can't be filled" is a proof, so every pruning rule must be sound. Held to a plain search: every
// pattern, every seating of the theme entries, and the filler on each.
test("can't be filled agrees with trying every 4 by 4 pattern", () => {
  const n = 4;
  const pick = (L: number, k: number) => {
    const t = lexicon.tables.get(L)!;
    return Array.from({ length: k }, (_, i) => wordAt(t, i * 3));
  };
  const words = [...pick(3, 220), ...pick(4, 500)];
  const lex = Lexicon.fromEntries(words.map((w) => [w, 60] as const));
  const patterns: string[][] = [];
  for (let m = 0; m < 1 << (n * n); m++) {
    const squares = Array.from({ length: n * n }, (_, i) =>
      m & (1 << i) ? "#" : ".",
    );
    if (soundPattern(squares, n, n, { min: 3, uncheckedAllowed: false }))
      patterns.push(toRows(squares, n));
  }
  const possible = (theme: string[], most: number, symmetry: Symmetry) =>
    patterns.some((rows) => {
      const { squares, slots } = readGrid(rows);
      if (squares.filter((v) => v === "#").length > most) return false;
      const matches = squares.every((v, i) =>
        withPartners(i, n, n, symmetry).every(
          (p) => (squares[p] === "#") === (v === "#"),
        ),
      );
      if (!matches) return false;
      const seat = (k: number, held: string[], used: number[]): boolean => {
        if (k === theme.length) {
          const { problem } = setUp(
            { pattern: toRows(held, n), minScore: 0, excluded: [] },
            lex,
          );
          // Letters that make a word the list lacks: the maker's own stand, others do not.
          const made = readGrid(toRows(held, n)).slots;
          if (made.some((s) => !s.letters.includes(".") && !lex.has(s.letters)))
            return false;
          return (
            !problem.init() &&
            new Search(problem, { seed: 1 }).run() === "filled"
          );
        }
        return slots.some((s) => {
          if (s.L !== theme[k]!.length || used.includes(s.id)) return false;
          const next = [...held];
          const fits = s.squares.every((q, j) => {
            const ok = next[q] === "." || next[q] === theme[k]![j];
            next[q] = theme[k]![j]!;
            return ok;
          });
          return fits && seat(k + 1, next, [...used, s.id]);
        });
      };
      return seat(0, squares, []);
    });
  const rand = mulberry(7);
  const seen = { filled: 0, cannotBeFilled: 0 };
  for (let t = 0; t < 120; t++) {
    const theme = new Set<string>();
    while (theme.size < 1 + (t % 2))
      theme.add(words[Math.floor(rand() * words.length)]!);
    const most = [4, 6, 7, 16][Math.floor(rand() * 4)]!;
    const symmetry = SYMMETRIES[t % SYMMETRIES.length]!;
    const { result } = run(
      lex,
      {
        size: n,
        themeEntries: [...theme],
        maxBlackSquares: most,
        symmetry,
        budgetMs: 1e6,
        minScore: 0,
      },
      { slice: 1e6 },
    );
    const label = `${[...theme]} within ${most}, ${symmetry}`;
    expect(result.ending, label).toBe(
      possible([...theme], most, symmetry) ? "filled" : "cannotBeFilled",
    );
    seen[result.ending as "filled"]++;
  }
  expect(seen.filled).toBeGreaterThan(3);
  expect(seen.cannotBeFilled).toBeGreaterThan(3);
});

describe("the build trace", () => {
  test("played back, it ends on the grid that was found, whatever the slices were", () => {
    const { result } = run(lexicon, { themeEntries: THEME });
    for (const slice of [2, 30, 1e6]) {
      const { said, result: traced } = run(
        lexicon,
        { themeEntries: THEME, trace: true },
        { slice },
      );
      expect(traced.pattern).toEqual(result.pattern);
      const player = new BuildTracePlayer(said[0]!.trace!.open!);
      for (const s of said) player.feed(s.trace!);
      expect(player.chosen).toBe(true);
      expect(
        player.places.map((p) => ({
          dir: p!.dir,
          row: Math.floor(p!.square / 9),
          col: p!.square % 9,
        })),
      ).toEqual(result.places);
      const rows = result.pattern!.join("");
      expect(Array.from(player.black)).toEqual(
        rows.split("").map((v) => (v === "#" ? 1 : 0)),
      );
      // Then the letters: the filler's own trace on that pattern.
      const fill = traced.trace!.fill!;
      const letters = new TracePlayer(fill.open!);
      letters.feed(fill);
      expect(letters.ended).toBe(0);
      rows.split("").forEach((v, i) => {
        if (v !== "#") expect(letters.letterAt(i)).toBe(v);
      });
    }
  });

  test.each(SYMMETRIES)(
    "black squares come with their partners, and every shown state is one the build held: %s",
    (symmetry) => {
      // Nothing 9 a side holds all four at every quarter turn.
      const theme = symmetry === "quarterTurn" ? THEME.slice(0, 2) : THEME;
      const { said, result } = run(lexicon, {
        themeEntries: theme,
        symmetry,
        trace: true,
      });
      expect(result.ending).toBe("filled");
      const player = new BuildTracePlayer(said[0]!.trace!.open!);
      let states = 0;
      for (const { trace } of said)
        for (let i = 0; i < trace!.records.length;) {
          i = player.apply(trace!.records, i);
          if (player.last.code !== BuildCode.Squares) continue;
          states++;
          for (let q = 0; q < 81; q++)
            for (const p of withPartners(q, 9, 9, symmetry))
              expect(player.black[p]).toBe(player.black[q]);
          // No theme entry lies on a black square.
          player.places.forEach((p, e) => {
            if (!p) return;
            for (let k = 0; k < theme[e]!.length; k++)
              expect(
                player.black[p.square + k * (p.dir === "across" ? 1 : 9)],
              ).toBe(0);
          });
        }
      expect(states).toBeGreaterThan(0);
      expect([...player.black]).toEqual(
        [...result.pattern!.join("")].map((v) => (v === "#" ? 1 : 0)),
      );
    },
  );

  test("its size is bounded, and what it leaves out is counted", () => {
    const { said, result } = run(
      lexicon,
      {
        themeEntries: ["BIRDING", "UKULELE", "VERMONT", "ARCHIE", "PORTO"],
        symmetry: "none",
        budgetMs: 1500,
        trace: true,
      },
      { slice: 500, by: 0.4 },
    );
    expect(result.ending).toBe("ranOutOfTime");
    for (const { trace } of said)
      expect(trace!.records.length).toBeLessThan(3000 + 300);
    const player = new BuildTracePlayer(said[0]!.trace!.open!);
    for (const s of said) player.feed(s.trace!);
    expect(player.skipped).toBeGreaterThan(0);
  });

  test("a pattern is said to be given up only when it was shown", () => {
    const r = new BuildRecorder(3, ["CAT"]);
    const s = new Int8Array(9).fill(1);
    const placed = [{ entry: 0, square: 0, dir: "across" as const }];
    r.trying(placed, s);
    r.patternFailed(GaveUp.OutOfTime, 3, "down");
    r.patternFailed(GaveUp.OutOfTime, 3, "down");
    expect(Array.from(r.take().records)).toEqual([
      BuildCode.Place,
      0,
      0,
      0,
      BuildCode.Trying,
      BuildCode.GaveUp,
      GaveUp.OutOfTime,
      3,
      1,
    ]);
  });
});
