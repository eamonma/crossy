// A whole grid around theme entries, and around whatever squares of it are fixed: where the entries go,
// where the black squares go, and every other word. A fixed square is a letter or a black square that is
// never changed. Every pass starts from those.
//
// Three passes. A short random one that forbids open areas, quick when the entries leave room. Then
// every arrangement and every pattern in turn, which finds a grid or proves there is none within
// the black square limit. It stops at 80% of the time, because with few entries it can spend
// it all on one wide arrangement. Then random restarts with what is left.
//
// In the symmetries that came later the quick pass ends sooner when it is getting nowhere, and at 11
// a side the second has less of the time.
//
// Theme entries that this symmetry won't hold are found out early: every arrangement fails, or a
// third of the time goes by without one complete pattern. Then the other symmetries asked about are looked at.
//
// A grid over 11 a side is never gone through in full. It gets a moment to find out that the
// entries can't be placed at all, and the rest of the time goes to random patterns.
import { BuildRecorder, GaveUp, LONGEST_FILL, type Placed } from "./buildTrace";
import { placeOf, readGrid, type Place, type Symmetry } from "./grid";
import { isWord, wordAt, type Lexicon } from "./lexicon";
import {
  Arrangement,
  Board,
  complete,
  SMALL_WEIGHTS,
  WordChecks,
  type PlaceWeights,
} from "./pattern";
import { Problem } from "./problem";
import { mulberry } from "./random";
import { Search } from "./search";
import type { TraceChunk } from "./trace";
import type {
  BuildProgress,
  BuildRequest,
  BuildResult,
  Clock,
  Job,
} from "./types";

const QUICK_MS = 1000;
const QUICK_SHARE = 0.1;
const EVERY_SHARE = 0.8;
/** The same at 11 a side, where one arrangement can take it all. */
const EVERY_SHARE_LAST = 0.15;
/** Starts of the quick pass with no pattern to show, before it is over. */
const FRUITLESS = 200;

const EVERY_FILL_MS = 100;
const BIG_PROOF_MS = 200;
/** With not one pattern in this share of the time, the others are looked at, for this long each. A
 * grid past 15 a side may take longer than the first to show one. */
const HARDLY_FITS = 1 / 3;
const HARDLY_FITS_PAST_15 = 2 / 3;
const ELSEWHERE_MS = 2000;
const ELSEWHERE_SLICE_MS = 8;
/** Patterns whose fill ran out of time, kept to try again for longer. */
const MOST_DEFERRED = 500;

/** How a random pass spends its time. */
interface Pace {
  /** Arrangements tried before starting afresh. The next differs from the last by one entry. */
  arrangements: number;
  /** States looked at per pattern, before trying another. */
  nodes: number;
  /** Patterns begun round one arrangement, and finished ones tried from each. */
  patterns: number;
  fills: number;
  /** The time one fill gets, and the most it grows to. */
  fillMs: number;
  mostFillMs: number;
  /** Taken in turn, one each time it starts afresh. */
  weights: readonly PlaceWeights[];
  /** Black squares aimed for, as a share of the grid. */
  share: readonly [number, number];
}
const SMALL: Pace = {
  arrangements: 8,
  nodes: 1500,
  patterns: 2,
  fills: 3,
  fillMs: 60,
  mostFillMs: 2000,
  weights: [SMALL_WEIGHTS],
  share: [0.12, 0.3],
};
// A big grid has too many patterns to try them all, and one that went wrong early is not worth
// finishing: begin many, leave each one soon, and lay entries of one length where symmetry pairs
// them, as makers do.
const BIG: Pace = {
  arrangements: 1,
  nodes: 200,
  patterns: 2,
  fills: 1,
  fillMs: 120,
  mostFillMs: 1000,
  weights: [{ cross: 2, beside: 2, mirror: 6, middle: 0 }],
  share: [0.18, 0.22],
};
// With a mirror down the middle or across it, half the starts lay an entry across that line, in the
// middle of its row, which is how makers use it. Long ones take a pair of black squares each there,
// and a grid soon has no more to give. So the other half leave it to the pairs: two of one length
// in one row, one above the other, or in matching columns.
const LINED: Pace = {
  ...BIG,
  nodes: 100,
  weights: [
    { cross: 2, beside: 2, mirror: 6, middle: 6 },
    { cross: 2, beside: 2, mirror: 6, middle: 0 },
  ],
};
// Past 15 a side there are more squares to settle than that many states, and a fill takes longer.
const PAST_15: Partial<Pace> = { nodes: 500, fillMs: 240 };
const PACES: Record<Symmetry, Pace> = {
  none: BIG,
  rotational: BIG,
  leftRight: LINED,
  upDown: LINED,
  diagonal: BIG,
  antiDiagonal: BIG,
  quarterTurn: BIG,
};
const BIGGEST_SMALL = 11;

type Widest = readonly [number, number] | undefined;
const NO_OPEN_AREAS: Widest[] = [[3, 5]];
const MIXED: Widest[] = [[3, 5], undefined];

export interface BuildAroundRequest extends BuildRequest {
  budgetMs: number;
  seed: number;
  /** Send what it does as it goes (buildTrace.ts). */
  trace?: boolean;
  everyMs?: number;
}

/** A complete pattern and the arrangement it came from. */
interface Pattern {
  rows: string[];
  state: Int8Array;
  placed: Placed[];
}

class OutOfTime extends Error {}

export class BuildJob implements Job<BuildProgress | BuildResult> {
  done = false;
  /** Its own running time, not counting time between slices. */
  ms = 0;
  arrangements = 0;
  patterns = 0;

  private readonly board: Board;
  private readonly lex: Lexicon;
  private readonly checks: WordChecks;
  /** Theme entries and fixed words: they may be any letters. */
  private readonly given: ReadonlySet<string>;
  private readonly rand: () => number;
  private readonly recorder: BuildRecorder | null;
  private readonly work: Generator<void, BuildResult["ending"]>;
  private found: { rows: string[]; placed: Placed[] } | null = null;
  private sliceFrom = 0;
  private sliceEnd = Infinity;
  private said = 0;
  private restarts = 0;
  /** How the last fill of the arrangement in hand ended short. */
  private leftUnsettled = false;
  /** A half turn or none. These go as they always went, so a seed still gives the grid it gave. */
  private readonly usual: boolean;
  /** The fixed squares leave no pattern without an open area. */
  private openArea = false;
  private blockedBy: BuildResult["blockedBy"];
  private elsewhereLooked = false;
  private fitsWith: Symmetry | null = null;

  constructor(
    lex: Lexicon,
    private readonly req: BuildAroundRequest,
    private readonly clock: Clock,
    /** A look on behalf of another build, at whether there is a complete pattern or a filled grid. It
     * looks no further itself. */
    private readonly lookingFor: "pattern" | "grid" | null = null,
  ) {
    const { size, themeEntries, pattern, open = [], rebus = [] } = req;
    if (
      pattern &&
      (pattern.length !== size ||
        pattern.some((row) => row.length !== size || !/^[A-Z.#]*$/.test(row)))
    )
      throw new Error("The grid is as large as asked, of A to Z, # and dots.");
    if (rebus.length)
      throw new Error("A grid is built with one letter in a square.");
    if (!open.every((q) => q >= 0 && q < size * size))
      throw new Error("No such square to keep open.");
    if (!themeEntries.every(isWord))
      throw new Error("Theme entries are letters, A to Z.");
    this.usual = req.symmetry === "rotational" || req.symmetry === "none";
    this.board = new Board(
      size,
      req.symmetry,
      req.maxBlackSquares ??
        Math.floor(size * size * (size > BIGGEST_SMALL ? 0.2 : 0.3)),
      pattern,
      open,
    );
    const given = [...themeEntries, ...this.board.words.map((w) => w.word)];
    this.lex = lex.withWords(given, req.minScore);
    this.checks = new WordChecks(this.board, this.lex);
    this.given = new Set(given);
    this.rand = mulberry(req.seed);
    this.recorder = req.trace
      ? new BuildRecorder(
          size,
          themeEntries,
          this.board.fixed ? pattern : undefined,
        )
      : null;
    this.work = this.build();
  }

  /** Running time so far. One reading of the clock. */
  private readonly time = () => this.ms + (this.clock() - this.sliceFrom);
  private readonly pause = () =>
    this.sliceEnd !== Infinity && this.clock() > this.sliceEnd;

  // ---- the passes

  private *build(): Generator<void, BuildResult["ending"]> {
    const ending = yield* this.passes();
    if (ending === "filled" || this.lookingFor) return ending;
    if (ending !== "cannotBeFilled" && this.patterns) return ending;
    if (this.board.fixed) yield* this.lookAtFixed(ending);
    yield* this.lookElsewhere();
    // Squares that have no grid by themselves have none with theme entries added.
    return this.blockedBy ? "cannotBeFilled" : ending;
  }

  /** Whether the fixed squares can be proved to have no grid, whatever theme entries are left to place:
   * first the black squares alone, then all of them. */
  private *lookAtFixed(ending: BuildResult["ending"]): Generator<void, void> {
    const { board, req } = this;
    const bare = { themeEntries: [], maxBlackSquares: board.maxBlack };
    if (board.blacks.length) {
      const pattern = req.pattern!.map((row) => row.replace(/[A-Z]/g, "."));
      const alone = yield* this.look({ ...bare, pattern, open: [] });
      if (alone === "cannotBeFilled") this.blockedBy = "blackSquares";
    }
    if (this.blockedBy) return;
    const together = req.themeEntries.length ? yield* this.look(bare) : ending;
    if (together === "cannotBeFilled") this.blockedBy = "fixedSquares";
  }

  /** The same grid with something else asked for, for a moment. */
  private *look(
    change: Partial<BuildAroundRequest>,
  ): Generator<void, BuildResult["ending"]> {
    const there = new BuildJob(
      this.lex,
      { ...this.req, ...change, trace: false, budgetMs: ELSEWHERE_MS },
      this.clock,
      // A pattern is more than was found here, or a filled grid is.
      this.patterns ? "grid" : "pattern",
    );
    let ending: BuildResult["ending"] = "stopped";
    while (!there.done) {
      for (const said of there.step(ELSEWHERE_SLICE_MS))
        if (said.type === "result") ({ ending } = said);
      yield;
    }
    return ending;
  }

  /** Name another symmetry that holds the theme entries, if one was asked for and does. */
  private *lookElsewhere(): Generator<void, boolean> {
    const { req } = this;
    const others = this.elsewhereLooked ? [] : (req.otherSymmetries ?? []);
    this.elsewhereLooked = true;
    // With no symmetry every grid was allowed already.
    for (const symmetry of req.symmetry === "none" ? [] : others) {
      if (symmetry === req.symmetry) continue;
      if ((yield* this.look({ symmetry })) !== "filled") continue;
      this.fitsWith = symmetry;
      return true;
    }
    return false;
  }

  /** Not one pattern in all this time, and another symmetry holds the theme entries. */
  private *hardlyFits(): Generator<void, boolean> {
    const share = this.board.n > 15 ? HARDLY_FITS_PAST_15 : HARDLY_FITS;
    return (
      !this.usual &&
      !this.patterns &&
      !this.elsewhereLooked &&
      this.time() > share * this.req.budgetMs &&
      (yield* this.lookElsewhere())
    );
  }

  private *passes(): Generator<void, BuildResult["ending"]> {
    const from = this.time();
    const deadline = from + this.req.budgetMs;
    const { first, fixed, lines } = this.board;
    if (!first) return "cannotBeFilled";
    if (fixed) {
      if (!this.fits(new Arrangement(this.board), first, lines.keys()))
        return "cannotBeFilled";
      this.openArea = !this.board.narrowEnough(first, NO_OPEN_AREAS[0]!);
    }
    if (this.board.n > BIGGEST_SMALL) {
      // Entries that can't be placed at all are found out at once.
      const proof = yield* this.every(
        from + Math.min(BIG_PROOF_MS, QUICK_SHARE * (deadline - from)),
      );
      if (proof !== "ranOutOfTime") return proof;
      const pace = {
        ...PACES[this.req.symmetry],
        ...(!this.usual && this.board.n > 15 && PAST_15),
      };
      return (yield* this.random(deadline, NO_OPEN_AREAS, pace))
        ? "filled"
        : "ranOutOfTime";
    }
    const { usual, board } = this;
    const quick = Math.min(QUICK_MS, QUICK_SHARE * (deadline - from));
    if (
      yield* this.random(
        from + quick,
        NO_OPEN_AREAS,
        SMALL,
        usual ? Infinity : FRUITLESS,
      )
    )
      return "filled";
    const all = yield* this.every(
      from +
        (usual || board.n < BIGGEST_SMALL ? EVERY_SHARE : EVERY_SHARE_LAST) *
          (deadline - from),
    );
    if (all !== "ranOutOfTime") return all;
    if (!this.fitsWith && (yield* this.random(deadline, MIXED)))
      return "filled";
    return "ranOutOfTime";
  }

  /** Some words still fit this state, in the lines that changed. */
  private fits(
    { letter }: Arrangement,
    s: Int8Array,
    changed: Iterable<number>,
  ): boolean {
    return (
      this.checks.lettersOk(s, letter, changed) &&
      this.checks.closedOk(s, letter)
    );
  }

  /** Random arrangements, a few patterns round each, until `until`. */
  private *random(
    until: number,
    modes: Widest[],
    pace: Pace = SMALL,
    /** Leave off after starting this many times with no pattern to show for it. */
    fruitless = Infinity,
  ): Generator<void, boolean> {
    const { board, rand, req, usual } = this;
    const N = board.squares;
    const left = () => until - this.time();
    const expired = () => this.time() > until;
    let slice = pace.fillMs;
    let fills = 0;
    let arrangementsLeft = 0;
    try {
      while (left() > 0) {
        if (yield* this.hardlyFits()) return false;
        const arrangement = new Arrangement(board);
        const { placed } = arrangement;
        const allowed = this.openArea ? MIXED : modes;
        const widest = allowed[this.restarts % allowed.length];
        const weights = pace.weights[this.restarts % pace.weights.length]!;
        if (this.restarts++ >= fruitless && !this.patterns) return false;
        this.recorder?.restart();
        arrangementsLeft = pace.arrangements;
        const kept = this.watch(placed);
        const ok = yield* arrangement.search(req.themeEntries, rand, {
          nodes: 3000,
          jitter: 3,
          weights,
          expired,
          pause: this.pause,
          enough: () => arrangementsLeft <= 0,
          check: (s, changed) =>
            (usual || !widest || board.narrowEnough(s, widest)) &&
            this.fits(arrangement, s, changed),
          ...(kept && { kept }),
          arranged: function* (this: BuildJob, state: Int8Array) {
            if (left() <= 0) throw new OutOfTime();
            this.arrangements++;
            arrangementsLeft--;
            for (let t = 0; t < pace.patterns; t++) {
              const [low, high] = pace.share;
              const target = Math.round(N * (low + rand() * (high - low)));
              let fillsLeft = pace.fills;
              this.leftUnsettled = false;
              const made = yield* complete(arrangement, rand, {
                checks: this.checks,
                target,
                nodes: pace.nodes,
                ...(widest && { widest }),
                enough: () => fillsLeft <= 0,
                expired,
                pause: this.pause,
                ...(kept && { kept }),
                completed: function* (
                  this: BuildJob,
                  rows: string[],
                  s: Int8Array,
                ) {
                  if (left() <= 0) throw new OutOfTime();
                  fills++;
                  fillsLeft--;
                  const ms = Math.min(slice, left());
                  const seed = Math.floor(rand() * 1e9);
                  const ended = yield* this.fill(
                    { rows, state: s, placed },
                    ms,
                    seed,
                  );
                  if (fills % 10 === 0)
                    slice = Math.min(slice * 2, pace.mostFillMs);
                  return ended === "filled";
                }.bind(this),
              });
              if (made.found) return true;
              this.setAside(made.exhausted, placed, state);
              if (!made.exhausted) continue;
              // With nothing to place, that was every pattern of the kind.
              if (
                board.fixed &&
                !req.themeEntries.length &&
                !this.leftUnsettled
              )
                this.openArea = true;
              break;
            }
            return false;
          }.bind(this),
        });
        if (ok) return true;
      }
    } catch (e) {
      if (!(e instanceof OutOfTime)) throw e;
    }
    return false;
  }

  /**
   * Every arrangement, the first entry across when a grid turned on its side is as good (one with
   * left and right alike would have top and bottom alike instead), and every pattern round it. "cannotBeFilled" is a proof: nothing was left out or left unsettled.
   */
  private *every(until: number): Generator<void, BuildResult["ending"]> {
    const { board, req } = this;
    const middle = () => 0.5;
    this.time(); // the pass begins
    const timeUp = () => this.time() > until;
    const target = Math.min(board.maxBlack, Math.round(board.squares * 0.3));
    const deferred: Pattern[] = [];
    let lost = 0;
    let finished = true;
    const arrangement = new Arrangement(board);
    const { placed } = arrangement;
    const kept = this.watch(placed);
    this.recorder?.restart();
    try {
      yield* arrangement.search(req.themeEntries, middle, {
        nodes: Infinity,
        jitter: 0,
        weights: SMALL_WEIGHTS,
        firstAcross:
          !board.fixed && !["leftRight", "upDown"].includes(req.symmetry),
        expired: () => this.time() > Infinity,
        pause: this.pause,
        check: (s, changed) => this.fits(arrangement, s, changed),
        ...(kept && { kept }),
        arranged: function* (this: BuildJob, state: Int8Array) {
          this.arrangements++;
          if (timeUp() || (yield* this.hardlyFits())) throw new OutOfTime();
          this.leftUnsettled = false;
          const made = yield* complete(arrangement, middle, {
            checks: this.checks,
            target,
            nodes: Infinity,
            expired: timeUp,
            pause: this.pause,
            ...(kept && { kept }),
            completed: function* (
              this: BuildJob,
              rows: string[],
              s: Int8Array,
            ) {
              if (timeUp()) throw new OutOfTime();
              const ms = Math.min(EVERY_FILL_MS, until - this.time());
              const ended = yield* this.fill({ rows, state: s, placed }, ms, 1);
              if (ended === "outOfTime") {
                if (deferred.length < MOST_DEFERRED)
                  deferred.push({ rows, state: s, placed: [...placed] });
                else lost++;
              }
              return ended === "filled";
            }.bind(this),
          });
          if (timeUp()) throw new OutOfTime();
          if (!made.found) this.setAside(made.exhausted, placed, state);
          return made.found;
        }.bind(this),
      });
    } catch (e) {
      if (!(e instanceof OutOfTime)) throw e;
      finished = false;
    }
    // Go back to the patterns whose fill ran out of time, for longer each round.
    let slice = EVERY_FILL_MS * 2;
    while (!this.found && finished && deferred.length && !timeUp()) {
      for (let i = 0; i < deferred.length && !this.found && !timeUp();) {
        const ms = Math.min(slice, until - this.time());
        const ended = yield* this.fill(deferred[i]!, ms, 1);
        if (ended === "none") deferred.splice(i, 1);
        else i++;
      }
      slice *= 2;
    }
    this.time(); // the pass ends
    if (this.found) return "filled";
    return finished && !deferred.length && !lost
      ? "cannotBeFilled"
      : "ranOutOfTime";
  }

  private watch(placed: readonly Placed[]) {
    const r = this.recorder;
    return r && ((s: Int8Array) => r.show(placed, s));
  }

  private setAside(exhausted: boolean, placed: Placed[], state: Int8Array) {
    this.recorder?.arrangementFailed(
      exhausted && !this.leftUnsettled ? GaveUp.NoPattern : GaveUp.MovedOn,
      placed,
      state,
    );
  }

  /** Fill one pattern, for up to `ms`. */
  private *fill(
    { rows, state, placed }: Pattern,
    ms: number,
    seed: number,
  ): Generator<void, "filled" | "none" | "outOfTime"> {
    const { recorder, req } = this;
    const until = this.time() + ms;
    this.patterns++;
    recorder?.trying(placed, state);
    const grid = readGrid(rows);
    const P = Problem.of(grid.slots, this.lex, {
      minScore: req.minScore,
      excluded: req.excluded,
      crude: req.crude ?? false,
      standing: this.given,
    });
    const gaveUp = (reason: number, slot: number | undefined) => {
      const s = slot === undefined ? null : grid.slots[slot]!;
      recorder?.patternFailed(reason, s?.squares[0] ?? -1, s?.dir ?? null);
    };
    const bad = P.init();
    if (bad) {
      gaveUp(GaveUp.CannotBeFilled, bad.slot);
      return "none";
    }
    if (this.lookingFor === "pattern") {
      this.found = { rows, placed: [...placed] };
      return "filled";
    }
    const search = new Search(P, {
      seed,
      expired: () => this.time() > until,
      ...(recorder && { trace: true }),
    });
    const open = recorder && search.opening(grid);
    while (search.run(this.pause) === "running") {
      if (search.traceLength > LONGEST_FILL) search.dropTrace();
      yield;
    }
    if (search.status === "filled") {
      const words = search.words();
      const squares = [...grid.squares];
      grid.slots.forEach((s, i) => {
        const w = wordAt(P.table(i), words[i]!);
        s.squares.forEach((q, k) => (squares[q] = w[k]!));
      });
      const n = this.board.n;
      this.found = {
        rows: rows.map((_, r) => squares.slice(r * n, (r + 1) * n).join("")),
        placed: [...placed],
      };
      let trace: TraceChunk | null = null;
      if (open && search.traceLength) trace = { open, ...search.take() };
      recorder?.chosen(placed, state, trace);
      return "filled";
    }
    const none = search.status === "none";
    if (!none) this.leftUnsettled = true;
    gaveUp(
      none ? GaveUp.CannotBeFilled : GaveUp.OutOfTime,
      search.hardest(1)[0],
    );
    return none ? "none" : "outOfTime";
  }

  // ---- the job

  private get counts() {
    return {
      requestId: this.req.requestId,
      arrangements: this.arrangements,
      patterns: this.patterns,
      ms: this.ms,
      ...(this.recorder && { trace: this.recorder.take() }),
    };
  }

  step(ms: number): (BuildProgress | BuildResult)[] {
    if (this.done) return [];
    this.sliceFrom = this.clock();
    this.sliceEnd = this.sliceFrom + ms;
    const next = this.work.next();
    this.ms += this.clock() - this.sliceFrom;
    if (next.done) return this.finish(next.value);
    if (this.ms - this.said < (this.req.everyMs ?? (this.recorder ? 50 : 100)))
      return [];
    this.said = this.ms;
    return [{ type: "progress", ...this.counts }];
  }

  private finish(ending: BuildResult["ending"]): BuildResult[] {
    this.done = true;
    const n = this.board.n;
    const places: Place[] | null =
      this.found &&
      this.req.themeEntries.map((_, i) => {
        const p = this.found!.placed.find((x) => x.entry === i)!;
        return placeOf({
          dir: p.dir,
          row: (p.square / n) | 0,
          col: p.square % n,
        });
      });
    return [
      {
        type: "result",
        ending,
        pattern: this.found?.rows ?? null,
        places,
        symmetry: this.req.symmetry,
        ...(this.fitsWith && { fitsWith: this.fitsWith }),
        ...(this.board.fixed && { fixed: this.board.fixed }),
        ...(this.blockedBy && { blockedBy: this.blockedBy }),
        ...this.counts,
      },
    ];
  }

  stop(): (BuildProgress | BuildResult)[] {
    return this.done ? [] : this.finish("stopped");
  }
}
