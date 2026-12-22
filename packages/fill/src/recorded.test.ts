// The same answers as the filler this package was ported from. fixtures/recorded.json holds what
// that one did on the shipped list: the grid it found, how many choices it took, a digest of
// every step of its trace, and for the builds, the same under a clock that moves by a fixed amount
// each time it is read. A change in the search that is meant to change answers records them again.
import { createHash } from "node:crypto";
import { describe, expect, test } from "vitest";
import recorded from "../fixtures/recorded.json";
import { shippedList } from "../scripts/shippedList";
import { BuildJob } from "./build";
import { CandidatesJob } from "./candidates";
import { changes, FixesJob } from "./fixes";
import { toRows, type Place } from "./grid";
import { wordAt } from "./lexicon";
import { Search } from "./search";
import { setUp, stuckEntry, survey } from "./survey";
import type { FillRequest } from "./types";

const lex = shippedList().lexicon;
const grids = recorded.grids as Record<string, string[]>;
const request = (
  grid: string,
  minScore: number,
  excluded: string[] = [],
): FillRequest => ({
  requestId: "r",
  pattern: grids[grid]!,
  locked: [],
  wordLists: [],
  minScore,
  excluded,
  ownWords: 0,
  // The recordings were made before crude words were set apart.
  crude: true,
});
const digest = (data: Int32Array | string) =>
  createHash("sha256").update(data).digest("hex").slice(0, 16);
/** The recorded form of a place: "row,column,A". */
const key = (p: Place) => `${p.row},${p.col},${p.dir === "across" ? "A" : "D"}`;
const place = (k: string): Place => {
  const [row, col, d] = k.split(",");
  return {
    dir: d === "A" ? "across" : "down",
    row: Number(row),
    col: Number(col),
  };
};
const wallClock = () => performance.now();

describe("autofill", () => {
  for (const c of recorded.fill) {
    if (c.nodes === 0) continue; // settled without a search: survey covers it
    test(`${c.grid}, seed ${c.seed}, minimum score ${c.minScore}`, () => {
      for (const trace of [true, false]) {
        const { grid, problem } = setUp(request(c.grid, c.minScore), lex);
        expect(problem.init()).toBeNull();
        const search = new Search(problem, { seed: c.seed, trace });
        // The recording stopped the long ones part way: stop at the same record.
        if (c.steps && !trace) continue;
        search.run(() => !!c.steps && search.traceLength >= c.numbers);
        expect({
          status:
            { filled: "ok", none: "unsat" }[
              search.status as "filled" | "none"
            ] ?? search.status,
          nodes: search.nodes,
          restarts: search.restarts,
        }).toEqual({ status: c.status, nodes: c.nodes, restarts: c.restarts });
        expect(
          search
            .hardest(6)
            .map((i) => [key(grid.slots[i]!), problem.weight[i]! - 1]),
        ).toEqual(c.hot);
        const rows = (words: Int32Array) => {
          const squares = [...grid.squares];
          grid.slots.forEach((s, i) => {
            if (words[i]! < 0) return;
            const w = wordAt(problem.table(i), words[i]!);
            s.squares.forEach((q, k) => (squares[q] = w[k]!));
          });
          return toRows(squares, grid.cols);
        };
        if (c.filled) expect(rows(search.words())).toEqual(c.filled);
        else if (c.bestGrid)
          expect(rows(search.bestWords!)).toEqual(c.bestGrid);
        if (!trace) continue;
        const { records, words } = search.take();
        expect(records.length).toBe(c.numbers);
        expect(digest(records)).toBe(c.trace);
        expect(digest(words.join(","))).toBe(c.words);
      }
    });
  }
});

describe("survey", () => {
  for (const c of recorded.survey)
    test(`${c.grid}, minimum score ${c.minScore}`, () => {
      const s = survey(lex, request(c.grid, c.minScore, c.excluded));
      expect(s.entries.map((e) => key(e.place))).toEqual(c.keys);
      expect(s.entries.map((e) => e.wordsThatFit)).toEqual(c.raw);
      expect(s.entries.map((e) => e.remaining)).toEqual(
        c.n ?? c.raw.map(() => null),
      );
      const open = (v: number, i: number) =>
        grids[c.grid]!.join("")[i] === "." ? v : null;
      expect(s.letters.map(open)).toEqual((c.cells ?? c.cells0).map(open));
      expect(
        Object.fromEntries(
          s.entries.filter((e) => e.only).map((e) => [key(e.place), e.only]),
        ),
      ).toEqual((c as { forced?: object }).forced ?? {});
      if (!c.reason) return expect(s.trouble).toBeNull();
      expect(s.fillable).toBe("no");
      const kinds = {
        dead_slot: "noWords",
        duplicate: "repeated",
        dead_crossing: "crossing",
      };
      // An entry with no words of its own is named before any crossing: it is the plainer answer,
      // and the filler this came from named whichever its queue met first.
      const first = c.raw.indexOf(0);
      if (first >= 0) {
        expect(s.trouble!.kind).toBe("noWords");
        return expect(key(s.stuck!)).toBe(c.keys[first]);
      }
      expect(s.trouble!.kind).toBe(kinds[c.reason.kind as keyof typeof kinds]);
      expect(key(stuckEntry(s.trouble!))).toBe(c.reason.slot);
      if (s.trouble!.kind === "crossing")
        expect(s.trouble!.takes).toEqual(
          (c.reason as { takes?: number[] }).takes,
        );
    });
});

describe("candidates", () => {
  for (const c of recorded.examine)
    test(`${c.grid} at ${c.slot}`, () => {
      const job = new CandidatesJob(
        lex,
        { ...request(c.grid, 50), entry: place(c.slot), limit: c.limit },
        wallClock,
      );
      const got = [];
      while (!job.done) got.push(...job.step(1000));
      expect(job.total).toBe(c.total);
      expect(job.remaining).toBe(c.live);
      expect(got.map((w) => [w.word, w.score, w.works])).toEqual(
        c.rows.map(([w, s, st]) => [w, s, st === "pass" ? "notSure" : "no"]),
      );
      expect(got.map((w) => (w.stuck ? key(w.stuck) : null))).toEqual(
        c.rows.map((r) => r[3]),
      );
    });
});

describe("fixes", () => {
  const kinds: Record<string, string> = {
    word: "clearEntry",
    letter: "clearSquare",
    area: "clearArea",
    lay: "addBlackSquares",
    unlay: "removeBlackSquares",
  };
  for (const c of recorded.units)
    test(`changes to ${c.grid}`, () => {
      const near = c.near.map(place);
      const got = changes(
        { ...request(c.grid, 50), symmetry: "rotational" },
        near,
      );
      expect(
        got.map((u) => ({
          kind: u.change,
          cells: [...u.squares].sort((a, b) => a - b),
          slot: key(u.entry!),
          word: u.word,
        })),
      ).toEqual(c.units.map((u) => ({ ...u, kind: kinds[u.kind] })));
    });
  for (const c of recorded.ways)
    test(`verdicts on ${c.grid}`, () => {
      const job = new FixesJob(
        lex,
        {
          ...request(c.grid, 50),
          near: c.near.map(place),
          symmetry: "rotational",
          eachMs: 20000,
          budgetMs: 1e9,
        },
        wallClock,
      );
      const got = [];
      while (!job.done) got.push(...job.step(1000));
      expect(job.verdicts).toEqual(
        c.verdicts.map(([v]) => ({ fills: "yes", stuck: "no" })[v as string]),
      );
      expect(got.map((f) => f.wordsThatFit)).toEqual(
        c.verdicts.filter(([v]) => v !== "stuck").map((v) => v[1]),
      );
    });
});

describe("buildAround", () => {
  for (const c of recorded.build)
    test(`${c.seeds.join(", ")} at ${c.size}, ${c.symmetry}, ${c.by}`, () => {
      const run = (trace: boolean) => {
        let now = 0;
        const job = new BuildJob(
          lex,
          {
            requestId: "r",
            size: c.size,
            themeEntries: c.seeds,
            symmetry: c.symmetry === "rot" ? "rotational" : "none",
            wordLists: [],
            minScore: 50,
            excluded: [],
            ownWords: 0,
            crude: true,
            budgetMs: c.timeoutMs,
            seed: c.seed,
            trace,
          },
          () => (now += c.by),
        );
        const result = job.step(Infinity).at(-1)!;
        if (result.type !== "result") throw new Error("not finished");
        return result;
      };
      const plain = run(false);
      expect({
        status: {
          filled: "ok",
          cannotBeFilled: "unsat",
          ranOutOfTime: "timeout",
        }[plain.ending as "filled"],
        filled: plain.pattern,
        arrangements: plain.arrangements,
        patterns: plain.patterns,
      }).toEqual({
        status: c.status,
        filled: c.filled,
        arrangements: c.arrangements,
        patterns: c.patterns,
      });
      // The trace changes nothing the build decides.
      const { trace, ...traced } = run(true);
      expect({ ...traced, ms: 0 }).toEqual({ ...plain, ms: 0 });
      expect(trace!.records.length).toBeGreaterThan(0);
    });
});
