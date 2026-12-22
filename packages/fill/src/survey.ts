import {
  isWhole,
  placeOf,
  readGrid,
  shownPattern,
  type Grid,
  type Slot,
} from "./grid";
import { wordAt, type Lexicon } from "./lexicon";
import { Problem, type Failure } from "./problem";
import type { FillRequest, Survey, Trouble } from "./types";

export const ALL_LETTERS = 0x3ffffff;

type Asked = Pick<
  FillRequest,
  "pattern" | "rebus" | "minScore" | "excluded" | "crude"
>;

/** The grid and its problem, before anything is carried out. */
export function setUp(
  req: Asked,
  lex: Lexicon,
): { grid: Grid; problem: Problem } {
  const grid = readGrid(req.pattern, req.rebus);
  const problem = Problem.of(grid.slots, lex, {
    minScore: req.minScore,
    excluded: req.excluded,
    crude: req.crude ?? false,
  });
  return { grid, problem };
}

/** Slots no word of the list matches, before any crossing is considered. */
export function emptySlots(problem: Problem): number[] {
  return problem.slots.map((s) => s.id).filter((i) => problem.count(i) === 0);
}

const noWords = (s: Slot): Trouble => ({
  kind: "noWords",
  entry: placeOf(s),
  letters: shownPattern(s.letters),
});

/** Say what a failure means. Call it before undoing: it reads the words as they stood. */
export function explain(grid: Grid, P: Problem, f: Failure): Trouble {
  const slot = grid.slots[f.slot]!;
  if (f.via < 0) return noWords(slot);
  const via = grid.slots[f.via]!;
  const entries: Trouble & { entries: unknown } = f.repeated
    ? {
        kind: "repeated",
        entries: [placeOf(via), placeOf(slot)],
        word: wordAt(P.table(f.via), P.first(f.via)),
      }
    : {
        kind: "crossing",
        entries: [placeOf(via), placeOf(slot)],
        square: f.square,
        takes: null,
      };
  if (entries.kind === "crossing") {
    const x = via.cross.find((c) => c.square === f.square);
    const before = P.lastCut(f.slot);
    if (x && before)
      entries.takes = [P.masks(f.via)[x.p]!, P.masks(f.slot, before)[x.q]!];
  }
  return entries;
}

/** The entry a trouble leaves without words. */
export function stuckEntry(t: Trouble) {
  return t.kind === "noWords" || t.kind === "tried" ? t.entry : t.entries[1];
}

/**
 * Bring a problem into step. When an entry has no words by its own letters that is the answer,
 * whichever crossing would have failed first.
 */
export function begin(grid: Grid, P: Problem): Trouble | null {
  const empty = emptySlots(P);
  if (empty.length) return noWords(grid.slots[empty[0]!]!);
  const f = P.init();
  return f && explain(grid, P, f);
}

function squareLetters(grid: Grid, P: Problem): number[] {
  const m = grid.squares.map((v) =>
    v === "#" ? 0 : v === "." ? ALL_LETTERS : held(v),
  );
  grid.slots.forEach((s, i) => {
    const none = !P.dom[i]!.length;
    const ms = none ? null : P.masks(i);
    s.squares.forEach((q, k) => {
      if (grid.squares[q] === ".") m[q]! &= ms ? ms[s.offsets[k]!]! : 0;
    });
  });
  return m;
}

/** The letter a filled square holds. A rebus or a digit reads as none. */
const held = (v: string): number =>
  /^[A-Z]$/.test(v) ? 1 << (v.charCodeAt(0) - 65) : 0;

/** Read a grid without searching: a few milliseconds for a 15 by 15. */
export function survey(lex: Lexicon, req: FillRequest): Survey {
  const { grid, problem: P } = setUp(req, lex);
  const fit = grid.slots.map((_, i) => P.count(i));
  const before = squareLetters(grid, P);
  const trouble = begin(grid, P);
  const entries = grid.slots.map((s, i) => {
    const remaining = trouble ? null : P.count(i);
    return {
      place: placeOf(s),
      squares: s.squares,
      wordsThatFit: fit[i]!,
      remaining,
      only:
        remaining === 1 && !isWhole(s) ? wordAt(P.table(i), P.first(i)) : null,
    };
  });
  return {
    requestId: req.requestId,
    entries,
    letters: trouble ? before : squareLetters(grid, P),
    fillable: trouble
      ? "no"
      : grid.squares.includes(".") && !entries.every((e) => e.remaining === 1)
        ? "notSure"
        : "yes",
    stuck: trouble && stuckEntry(trouble),
    trouble,
  };
}
