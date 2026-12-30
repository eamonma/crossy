import { describe, expect, test } from "vitest";
import { shippedList } from "../scripts/shippedList";
import { BuildJob, type BuildAroundRequest } from "./build";
import {
  BuildCode,
  BuildRecorder,
  BuildTracePlayer,
  GaveUp,
} from "./buildTrace";
import { BuildHistory } from "./buildHistory";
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

/** A grid with nothing in it but these: words by row, column and direction, and black squares. */
const drawn = (
  size: number,
  words: readonly (readonly [string, number, number, "across" | "down"])[],
  black: readonly (readonly [number, number])[] = [],
): string[] => {
  const squares = Array<string>(size * size).fill(".");
  for (const [word, row, col, dir] of words)
    [...word].forEach((v, k) => {
      const at = dir === "across" ? [row, col + k] : [row + k, col];
      squares[at[0]! * size + at[1]!] = v;
    });
  for (const [r, c] of black) squares[r * size + c] = "#";
  return toRows(squares, size);
};
/** Every fixed square of `pattern` is as it was in `rows`. */
const keeps = (rows: readonly string[], pattern: readonly string[]) =>
  pattern.forEach((row, r) =>
    [...row].forEach((v, c) => {
      if (v !== ".") expect(rows[r]![c], `${r},${c}`).toBe(v);
    }),
  );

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

  describe("a grid that is part made", () => {
    const LONG = ["EARLYBIRD", "CIRCADIANRHYTHM", "NIGHTOWLS"];
    const inRows = drawn(
      15,
      [
        ["EARLYBIRD", 3, 0, "across"],
        ["CIRCADIANRHYTHM", 7, 0, "across"],
        ["NIGHTOWLS", 11, 6, "across"],
      ],
      [
        [3, 9],
        [11, 5],
      ],
    );

    test("keeps every fixed square, whatever the seed", () => {
      for (const seed of [1, 2, 3]) {
        const { result } = run(lexicon, {
          size: 15,
          pattern: inRows,
          budgetMs: 30_000,
          seed,
        });
        expect(result).toMatchObject({ ending: "filled", places: [] });
        expect(result.fixed).toBe(35);
        expect(result).not.toHaveProperty("blockedBy");
        keeps(result.pattern!, inRows);
        const words = readGrid(result.pattern!).slots.map((s) => s.letters);
        expect(words).toEqual(expect.arrayContaining(LONG));
        expect(new Set(words).size).toBe(words.length);
      }
    });

    test.each(SYMMETRIES)(
      "has its symmetry made up, and theme entries that are not in it found places: %s",
      (symmetry) => {
        const pattern = drawn(11, [["OSCAR", 0, 0, "across"]], [[0, 5]]);
        const { result } = run(lexicon, {
          size: 11,
          pattern,
          themeEntries: ["EARLYBIRD"],
          symmetry,
          budgetMs: 30_000,
        });
        expect(result.ending).toBe("filled");
        keeps(result.pattern!, pattern);
        const { squares, slots } = readGrid(result.pattern!);
        squares.forEach((v, i) => {
          for (const p of withPartners(i, 11, 11, symmetry))
            expect(squares[p] === "#").toBe(v === "#");
        });
        const { dir, row, col } = result.places![0]!;
        expect(
          slots.find((s) => s.dir === dir && s.row === row && s.col === col)
            ?.letters,
        ).toBe("EARLYBIRD");
      },
      20_000,
    );

    test("letters that are no word yet become part of one", () => {
      const pattern = drawn(9, [
        ["QU", 2, 3, "across"],
        ["Z", 6, 6, "down"],
      ]);
      const { result } = run(lexicon, { pattern, themeEntries: ["BRISTOL"] });
      expect(result.ending).toBe("filled");
      keeps(result.pattern!, pattern);
      for (const { letters } of readGrid(result.pattern!).slots)
        if (letters !== "BRISTOL") expect(lexicon.has(letters)).toBe(true);
    });

    test("a fixed word may be any letters, but only once its ends are closed", () => {
      const asked = { symmetry: "none", budgetMs: 30_000 } as const;
      const { result } = run(lexicon, {
        ...asked,
        size: 5,
        pattern: drawn(5, [["OOXTZ", 2, 0, "across"]]),
      });
      expect(lexicon.has("OOXTZ")).toBe(false);
      expect(result.pattern![2]).toBe("OOXTZ");
      // With room after it, it would have to be the start of a word.
      const pattern = drawn(9, [["OOXTZ", 2, 0, "across"]]);
      expect(run(lexicon, { ...asked, pattern }).result).toMatchObject({
        ending: "cannotBeFilled",
        blockedBy: "fixedSquares",
      });
    });

    test("with nothing in it, a seed gives the grid it always gave", () => {
      for (const size of [9, 15]) {
        const asked = { size, themeEntries: THEME, budgetMs: 20_000 };
        const { result } = run(lexicon, asked);
        const pattern = drawn(size, []);
        expect(run(lexicon, { ...asked, pattern }).result).toEqual(result);
      }
    });

    test("more black squares than are allowed may be fixed, and what they need", () => {
      const { result: full } = run(lexicon, { size: 9, seed: 4 });
      const pattern = full.pattern!.map((row) => row.replace(/[A-Z]/g, "."));
      const { result } = run(lexicon, { pattern, maxBlackSquares: 2 });
      expect(result.ending).toBe("filled");
      keeps(result.pattern!, pattern);
    });

    test("nothing fixed is moved to find a grid: it is said to be in the way", () => {
      // Turned halfway round, the black square after EARLYBIRD is a letter of NIGHTOWLS.
      const pattern = drawn(
        15,
        [
          ["EARLYBIRD", 3, 0, "across"],
          ["NIGHTOWLS", 11, 3, "across"],
        ],
        [
          [3, 9],
          [11, 2],
          [11, 12],
        ],
      );
      const asked = { size: 15, pattern, budgetMs: 30_000 };
      for (const themeEntries of [[], ["CIRCADIANRHYTHM"]]) {
        const { result } = run(lexicon, {
          ...asked,
          themeEntries,
          otherSymmetries: ["leftRight", "none"],
        });
        expect(result).toMatchObject({
          ending: "cannotBeFilled",
          pattern: null,
          places: null,
          blockedBy: "fixedSquares",
          ...(themeEntries.length === 0 && { fitsWith: "none" }),
        });
        expect(result.ms).toBeLessThan(10_000);
      }
      // The other symmetry was looked at with the same squares fixed.
      const { result: there } = run(lexicon, { ...asked, symmetry: "none" });
      expect(there.ending).toBe("filled");
      keeps(there.pattern!, pattern);
    });

    test("black squares that no grid holds are named by themselves", () => {
      // The top row of three is cut off from the rest, and neither side may go black.
      const wall = Array.from({ length: 9 }, (_, c) => [4, c] as const);
      const { result } = run(lexicon, {
        pattern: drawn(9, [["CAT", 0, 0, "across"]], wall),
        budgetMs: 30_000,
      });
      expect(result).toMatchObject({
        ending: "cannotBeFilled",
        blockedBy: "blackSquares",
      });
    });

    test("fixed squares that leave a grid are not blamed for theme entries that won't go in", () => {
      const { result } = run(lexicon, {
        size: 5,
        pattern: drawn(5, [["PIANO", 0, 0, "across"]]),
        themeEntries: ["OCEAN", "TULIP", "RIVER", "HONEY", "CLOUD"],
        budgetMs: 30_000,
      });
      expect(result.ending).toBe("cannotBeFilled");
      expect(result).not.toHaveProperty("blockedBy");
    });

    test("running out of time proves nothing against them", () => {
      const { result } = run(lexicon, {
        size: 15,
        pattern: inRows,
        minScore: 90,
        budgetMs: 300,
      });
      expect(result).toMatchObject({ ending: "ranOutOfTime", fixed: 35 });
      expect(result).not.toHaveProperty("blockedBy");
    });

    test("must be as large as asked, and spelled one letter a square", () => {
      for (const pattern of [["..."], drawn(9, [["9", 0, 0, "across"]])])
        expect(() => run(lexicon, { pattern })).toThrow();
      const pattern = drawn(9, [["A", 0, 0, "across"]]);
      expect(() => run(lexicon, { pattern, rebus: [[0, "AB"]] })).toThrow();
      const { result } = run(lexicon, { pattern, rebus: [], locked: [0] });
      expect(result.ending).toBe("filled");
    });

    test("may have free squares that must stay open", () => {
      const { result: before } = run(lexicon, { themeEntries: THEME });
      const black = [...before.pattern!.join("")].flatMap((v, q) =>
        v === "#" ? [q] : [],
      );
      const open = black.slice(0, 2);
      const asked = { themeEntries: THEME.slice(0, 2), open };
      const { result } = run(lexicon, asked);
      expect(result).toMatchObject({ ending: "filled", fixed: 2 });
      for (const q of open)
        expect(result.pattern!.join("")[q]).toMatch(/[A-Z]/);
      // The black square that ends a word may not go on one.
      const pattern = drawn(9, [["OSCAR", 0, 0, "across"]], [[0, 5]]);
      expect(run(lexicon, { pattern, open: [75] }).result).toMatchObject({
        ending: "cannotBeFilled",
        blockedBy: "fixedSquares",
      });
      expect(() => run(lexicon, { open: [81] })).toThrow();
    });

    test("stands still while a trace of the build is played", () => {
      const pattern = drawn(
        15,
        [["EARLYBIRD", 3, 0, "across"]],
        [
          [3, 9],
          [11, 5],
        ],
      );
      const { said, result } = run(lexicon, {
        size: 15,
        pattern,
        themeEntries: ["NIGHTOWLS"],
        budgetMs: 30_000,
        trace: true,
      });
      expect(result.ending).toBe("filled");
      const chunks = said.map(({ trace }) => trace!);
      expect(chunks[0]!.open!.pattern).toEqual(pattern);
      const player = new BuildTracePlayer(chunks[0]!.open!);
      const still = () => {
        expect([player.black[54], player.black[170]]).toEqual([1, 1]);
        for (let q = 45; q < 54; q++) expect(player.black[q]).toBe(0);
      };
      still();
      for (const { records } of chunks)
        for (let i = 0; i < records.length; still())
          i = player.apply(records, i);
      expect(player.chosen).toBe(true);
      const history = new BuildHistory(chunks);
      expect(history.stateAfter(0).blacks).toBe(2);
      const ends = history.stateAfter(history.steps);
      expect([...ends.black]).toEqual([...player.black]);
      expect(ends.blacks).toBe(player.black.reduce((a, b) => a + b, 0));
    });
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
  const possible = (
    theme: string[],
    most: number,
    symmetry: Symmetry,
    fixed: string[],
    open: readonly number[],
  ) =>
    patterns.some((rows) => {
      const { squares, slots } = readGrid(rows);
      if (squares.filter((v) => v === "#").length > most) return false;
      const matches = squares.every((v, i) =>
        withPartners(i, n, n, symmetry).every(
          (p) => (squares[p] === "#") === (v === "#"),
        ),
      );
      if (!matches || open.some((q) => squares[q] === "#")) return false;
      const begun = squares.map((v, i) => {
        const f = fixed[i]!;
        return f === "." ? v : (f === "#") === (v === "#") ? f : null;
      });
      if (begun.includes(null)) return false;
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
      return seat(0, begun as string[], []);
    });
  const rand = mulberry(7);
  const seen = { filled: 0, cannotBeFilled: 0 };
  const held = { filled: 0, cannotBeFilled: 0 };
  const empty = Array<string>(n * n).fill(".");
  for (let t = 0; t < 120; t++) {
    const theme = new Set<string>();
    while (theme.size < 1 + (t % 2))
      theme.add(words[Math.floor(rand() * words.length)]!);
    const most = [4, 6, 7, 16][Math.floor(rand() * 4)]!;
    const symmetry = SYMMETRIES[t % SYMMETRIES.length]!;
    const agrees = (fixed: string[], open: readonly number[] = []) => {
      const { result } = run(
        lex,
        {
          size: n,
          themeEntries: [...theme],
          ...(fixed !== empty && { pattern: toRows(fixed, n), open }),
          maxBlackSquares: most,
          symmetry,
          budgetMs: 1e6,
          minScore: 0,
        },
        { slice: 1e6 },
      );
      const label = `${[...theme]} within ${most}, ${symmetry}, ${toRows(fixed, n)}, open ${open}`;
      expect(result.ending, label).toBe(
        possible([...theme], most, symmetry, fixed, open)
          ? "filled"
          : "cannotBeFilled",
      );
      if (result.pattern) keeps(result.pattern, toRows(fixed, n));
      (fixed === empty ? seen : held)[result.ending as "filled"]++;
      return result.pattern;
    };
    const grid = agrees(empty);
    if (!grid) continue;
    // Parts of that grid are fixed, and then parts of it with one square changed.
    for (let k = 0; k < 6; k++) {
      const part = [...grid.join("")].map((v) => (rand() < 0.4 ? v : "."));
      // Only what is within the limit: more than that raises it.
      agrees(part);
      const at = Math.floor(rand() * part.length);
      agrees(part, [at]);
      if (part[at] !== "#") part[at] = "AEST"[Math.floor(rand() * 4)]!;
      agrees(part);
    }
  }
  expect(held.filled).toBeGreaterThan(20);
  expect(held.cannotBeFilled).toBeGreaterThan(5);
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
