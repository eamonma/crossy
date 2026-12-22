// What a maker could change to make a stuck grid fillable, each tried for real: make the change,
// carry it out, then look for a fill. Changes that leave the grid impossible are dropped, so a
// suggestion never promises what it has not checked.
//
// The filler knows letters and squares. What a change costs the maker (a theme entry, a clue) is
// for the caller to say.
import {
  isWhole,
  placeOf,
  readGrid,
  samePlace,
  soundPattern,
  toRows,
  withPartners,
  type Grid,
  type Place,
  type Symmetry,
} from "./grid";
import type { Lexicon } from "./lexicon";
import type { Problem } from "./problem";
import { Search } from "./search";
import { begin, setUp, stuckEntry } from "./survey";
import type { Clock, FillRequest, Job, SuggestedFix } from "./types";

export interface FixesRequest extends FillRequest {
  /** Where the trouble is, worst first. Left out: where a survey finds it. After a search, pass
   * the result's `hardest`. */
  near?: readonly Place[];
  /** The last word placed. Clearing it is tried first. */
  last?: readonly number[];
  /** Suggested letters. Clearing all of them at once is tried near the end. */
  suggested?: readonly number[];
  /** Try black squares too, keeping this symmetry. Left out: do not. */
  symmetry?: Symmetry;
  minEntryLength?: number;
  uncheckedAllowed?: boolean;
  /** Lower minimum scores to try. */
  minScores?: readonly number[];
  /** Longest look for a fill with each change, and for the lot. */
  eachMs?: number;
  budgetMs?: number;
}

export type Change = Pick<
  SuggestedFix,
  "change" | "squares" | "entry" | "word" | "minScore"
>;

const FAR = 99;

/** The changes worth trying, nearest the trouble first. */
export function changes(req: FixesRequest, near: readonly Place[]): Change[] {
  const grid = readGrid(req.pattern, req.rebus);
  const { slots, squares, rows, cols, across, down } = grid;
  const locked = new Set(req.locked);
  const whole = slots.map((s) => s.squares.length >= 3 && isWhole(s));
  const troubled = near
    .map((p) => slots.findIndex((s) => samePlace(s, p)))
    .filter((i) => i >= 0);
  const away = crossingsAway(grid, troubled);
  const key = (list: readonly number[]) =>
    [...list].sort((a, b) => a - b).join(",");
  const slotAt = (i: number) => [across[i]!, down[i]!].filter((x) => x >= 0);
  const inWhole = (i: number) => slotAt(i).some((x) => whole[x]);
  const lettered = (i: number) => squares[i] !== "." && squares[i] !== "#";

  type Unit = Change & { d: number };
  const units: Unit[] = [];
  const seen = new Set<string>();

  // A whole entry: clear the letters no other whole entry holds.
  slots.forEach((s, i) => {
    if (!whole[i]) return;
    const own = s.squares.filter(
      (q) => !locked.has(q) && !slotAt(q).some((x) => x !== i && whole[x]),
    );
    if (!own.length || seen.has(key(own))) return;
    seen.add(key(own));
    units.push({
      change: "clearEntry",
      squares: own,
      entry: placeOf(s),
      word: s.letters,
      minScore: null,
      d: away[i]!,
    });
  });
  // A letter in no whole entry.
  squares.forEach((_, i) => {
    if (!lettered(i) || locked.has(i) || inWhole(i)) return;
    const [first] = slotAt(i);
    if (first === undefined) return;
    units.push({
      change: "clearSquare",
      squares: [i],
      entry: placeOf(slots[first]!),
      word: null,
      minScore: null,
      d: Math.min(...slotAt(i).map((x) => away[x]!)),
    });
  });
  if (req.last?.length) {
    const last = units.find((u) => key(u.squares) === key(req.last!));
    if (last) last.d = -1;
  }
  units.sort((a, b) => a.d - b.d || a.squares.length - b.squares.length);

  const group = (
    change: "clearArea" | "clearSuggestions",
    list: number[],
    entry: Place | null,
  ) => {
    if (list.length < 2 || seen.has(key(list))) return;
    seen.add(key(list));
    units.push({
      change,
      squares: list,
      entry,
      word: null,
      minScore: null,
      d: FAR,
    });
  };
  if (troubled.length) {
    const s = slots[troubled[0]!]!;
    const around = [s, ...s.cross.map((x) => slots[x.t]!)];
    const list = new Set(around.flatMap((o) => o.squares));
    group(
      "clearArea",
      [...list].filter((i) => lettered(i) && !locked.has(i)),
      placeOf(s),
    );
  }
  group(
    "clearSuggestions",
    (req.suggested ?? []).filter((i) => lettered(i) && !locked.has(i)),
    null,
  );
  if (req.symmetry)
    for (const i of troubled.slice(0, 4)) {
      const s = slots[i]!;
      const step = s.dir === "across" ? 1 : cols;
      const first = s.squares[0]!;
      const last = s.squares[s.squares.length - 1]!;
      const startsInside = s.dir === "across" ? s.col > 0 : s.row > 0;
      const endsInside =
        s.dir === "across"
          ? s.col + s.squares.length < cols
          : s.row + s.squares.length < rows;
      const flip = (q: number, black: boolean) => {
        const list = withPartners(q, rows, cols, req.symmetry!);
        const from = black ? "." : "#";
        if (!list.every((x) => squares[x] === from && !locked.has(x))) return;
        const k = `${black}:${key(list)}`;
        if (seen.has(k)) return;
        seen.add(k);
        const after = withChange(squares, list, black ? "#" : ".");
        const rules = {
          min: req.minEntryLength ?? 3,
          uncheckedAllowed: req.uncheckedAllowed ?? false,
        };
        if (!soundPattern(after, rows, cols, rules)) return;
        units.push({
          change: black ? "addBlackSquares" : "removeBlackSquares",
          squares: list,
          entry: placeOf(s),
          word: null,
          minScore: null,
          d: FAR,
        });
      };
      flip(first, true);
      flip(last, true);
      if (startsInside) flip(first - step, false);
      if (endsInside) flip(last + step, false);
    }

  // A lower score takes nothing out of the grid, so it is tried before anything that does.
  const lower = [...new Set(req.minScores ?? [])]
    .filter((m) => m < req.minScore)
    .sort((a, b) => b - a)
    .map((minScore): Change => ({
      change: "lowerMinScore",
      squares: [],
      entry: null,
      word: null,
      minScore,
    }));
  return [
    ...lower,
    ...units.map(({ change, squares: list, entry, word, minScore }) => ({
      change,
      squares: list,
      entry,
      word,
      minScore,
    })),
  ];
}

function withChange(
  squares: readonly string[],
  list: readonly number[],
  value: string,
): string[] {
  const out = [...squares];
  for (const i of list) out[i] = value;
  return out;
}

/** How many crossings each slot is from the nearest of `from`. */
function crossingsAway(grid: Grid, from: number[]): number[] {
  const away = new Array<number>(grid.slots.length).fill(FAR);
  for (const i of from) away[i] = 0;
  const queue = [...from];
  for (let h = 0; h < queue.length; h++) {
    const i = queue[h]!;
    for (const x of grid.slots[i]!.cross)
      if (away[x.t] === FAR) {
        away[x.t] = away[i]! + 1;
        queue.push(x.t);
      }
  }
  return away;
}

export class FixesJob implements Job<SuggestedFix> {
  done = false;
  readonly changes: Change[];
  /** What came of each change so far, the dropped ones too. */
  readonly verdicts: ("yes" | "notSure" | "no")[] = [];

  private readonly target: Place | null;
  private trial: {
    P: Problem;
    search: Search;
    fits: number | null;
    left: number;
  } | null = null;
  private left: number;

  constructor(
    private readonly lex: Lexicon,
    private readonly req: FixesRequest,
    private readonly clock: Clock,
  ) {
    let near = req.near;
    if (!near) {
      const { grid, problem } = setUp(req, lex);
      const trouble = begin(grid, problem);
      near = trouble
        ? trouble.kind === "crossing" || trouble.kind === "repeated"
          ? [stuckEntry(trouble), trouble.entries[0]]
          : [stuckEntry(trouble)]
        : [];
    }
    this.target = near[0] ?? null;
    this.changes = changes(req, near);
    this.left = req.budgetMs ?? 10000;
    this.done = !this.changes.length;
  }

  private open(c: Change): SuggestedFix | null {
    const { req, lex } = this;
    const grid = readGrid(req.pattern, req.rebus);
    const squares = withChange(
      grid.squares,
      c.squares,
      c.change === "addBlackSquares" ? "#" : ".",
    );
    const cleared = new Set(c.squares);
    const { grid: g, problem: P } = setUp(
      {
        pattern: toRows(squares, grid.cols),
        rebus: (req.rebus ?? []).filter(([i]) => !cleared.has(i)),
        minScore: c.minScore ?? req.minScore,
        excluded: req.excluded,
        crude: req.crude ?? false,
      },
      lex,
    );
    if (begin(g, P)) return this.close(c, "no", null);
    const t = this.target;
    const j = t ? g.slots.findIndex((s) => samePlace(s, t)) : -1;
    this.trial = {
      P,
      search: new Search(P, { seed: 1 }),
      fits: j < 0 ? null : P.count(j),
      left: req.eachMs ?? 500,
    };
    return null;
  }

  private close(
    c: Change,
    works: "yes" | "notSure" | "no",
    fits: number | null,
  ): SuggestedFix | null {
    this.trial = null;
    this.verdicts.push(works);
    if (this.verdicts.length >= this.changes.length) this.done = true;
    if (works === "no") return null;
    return {
      ...c,
      frees: fits === null ? null : this.target,
      wordsThatFit: fits,
      works,
    };
  }

  step(ms: number): SuggestedFix[] {
    const from = this.clock();
    const end = from + ms;
    const out: SuggestedFix[] = [];
    while (!this.done) {
      const c = this.changes[this.verdicts.length]!;
      if (!this.trial) this.open(c);
      const t = this.trial;
      if (t) {
        const at = this.clock();
        const until = Math.min(end, at + t.left);
        const status = t.search.run(() => this.clock() > until);
        t.left -= this.clock() - at;
        const works =
          status === "filled"
            ? "yes"
            : status === "none"
              ? "no"
              : t.left <= 0
                ? "notSure"
                : null;
        const fix = works && this.close(c, works, t.fits);
        if (fix) out.push(fix);
      }
      if (this.clock() > end) break;
    }
    this.left -= this.clock() - from;
    if (this.left <= 0) this.done = true;
    return out;
  }

  stop(): SuggestedFix[] {
    this.done = true;
    return [];
  }
}
