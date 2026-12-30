// A pattern taking shape around theme entries. Two parts: an arrangement (each theme entry in a
// place of its own, a black square at each open end, crossing others only where letters agree),
// and the squares around it, settled one at a time.
//
// A square is undecided, open or black. Everything here prunes soundly: a state is refused only
// when nothing it could become is a grid. So a search that runs out of states has proved there is
// none (build.ts).
//
// The generators yield only to let time be checked (`pause`). They change nothing by it.
import type { Placed } from "./buildTrace";
import {
  joined,
  soundPattern,
  turnsOf,
  withPartners,
  type Direction,
  type Symmetry,
  type Turn,
} from "./grid";
import type { Lexicon, WordTable } from "./lexicon";
import { narrow, Problem } from "./problem";

export const UNDECIDED = 0;
export const OPEN = 1;
export const BLACK = 2;

const A = 65;
const MIN = 3;

export type Pause = () => boolean;

/** Rows 0 to n-1, then columns n to 2n-1, as lists of squares. */
function linesOf(n: number): number[][] {
  const out: number[][] = [];
  for (let r = 0; r < n; r++)
    out.push(Array.from({ length: n }, (_, c) => r * n + c));
  for (let c = 0; c < n; c++)
    out.push(Array.from({ length: n }, (_, r) => r * n + c));
  return out;
}

/** Grid size, symmetry, the squares that are fixed and the most black squares: what every state is held
 * to. */
export class Board {
  readonly lines: number[][];
  readonly squares: number;
  /** By square: the squares that are black when it is and open when it is, itself first. */
  readonly alike: readonly (readonly number[])[];
  readonly turns: readonly Turn[];
  /** 1 to 26 where a letter is fixed. */
  readonly letters: Uint8Array;
  /** Fixed black squares. */
  readonly blacks: readonly number[];
  /** Squares that may not be black, whatever goes in them. */
  readonly open: readonly number[];
  /** How many squares are fixed or must stay open. */
  readonly fixed: number;
  /** What the fixed squares settle, or null when no pattern can hold them. Every state starts here. */
  readonly first: Int8Array | null;
  /** Fixed words with both ends closed. */
  readonly words: readonly FixedWord[] = [];
  /** 1 where one of those runs across, 2 where one runs down. */
  readonly dirs: Uint8Array;
  /** As asked, or as many as the fixed squares need. */
  readonly maxBlack: number;
  constructor(
    readonly n: number,
    readonly symmetry: Symmetry,
    maxBlack: number,
    pattern?: readonly string[],
    open: readonly number[] = [],
  ) {
    this.lines = linesOf(n);
    this.squares = n * n;
    this.alike = Array.from({ length: n * n }, (_, i) =>
      withPartners(i, n, n, symmetry),
    );
    this.turns = turnsOf(n, n, symmetry);
    this.maxBlack = maxBlack;
    this.letters = new Uint8Array(n * n);
    const squares = [...(pattern ?? []).join("")];
    this.blacks = squares.flatMap((v, i) => (v === "#" ? [i] : []));
    squares.forEach((v, i) => {
      if (v !== "." && v !== "#") this.letters[i] = v.charCodeAt(0) - A + 1;
    });
    this.open = open;
    this.fixed = new Set([
      ...squares.flatMap((v, i) => (v === "." ? [] : [i])),
      ...open,
    ]).size;
    this.dirs = new Uint8Array(n * n);
    this.first = new Int8Array(n * n);
    if (!this.fixed) return;
    // As many black squares as the fixed ones need are always allowed.
    this.maxBlack = Infinity;
    this.first = new Arrangement(this).state();
    const needed = this.first?.reduce((k, v) => k + (v === BLACK ? 1 : 0), 0);
    this.maxBlack = Math.max(maxBlack, needed ?? this.blacks.length);
    if (!this.first) return;
    this.words = this.closedWords(this.first);
    for (const { dir, squares } of this.words)
      for (const i of squares) this.dirs[i]! |= dir === "across" ? 1 : 2;
  }

  private closedWords(s: Int8Array): FixedWord[] {
    const { n } = this;
    return (closedRuns(this, s) ?? []).flatMap(({ line, squares }) =>
      squares.every((i) => this.letters[i])
        ? [
            {
              word: squares.map((i) => letterOf(this.letters[i]!)).join(""),
              square: squares[0]!,
              dir: line < n ? ("across" as const) : ("down" as const),
              squares,
            },
          ]
        : [],
    );
  }

  /**
   * Carry out the run rules: an open square needs a run of three, and one that can't have it is
   * black. False on a contradiction. `from` is the lines to start at (all by default), and
   * `changed` collects the lines that changed.
   */
  settle(s: Int8Array, from?: Iterable<number>, changed?: Set<number>) {
    const { n, lines, alike } = this;
    const queue = from ? [...from] : lines.map((_, i) => i);
    const queued = new Uint8Array(2 * n);
    for (const l of queue) queued[l] = 1;
    const touch = (i: number) => {
      const r = (i / n) | 0;
      const c = n + (i % n);
      if (!queued[r]) {
        queued[r] = 1;
        queue.push(r);
      }
      if (!queued[c]) {
        queued[c] = 1;
        queue.push(c);
      }
      changed?.add(r).add(c);
    };
    const set = (i: number, v: number): boolean => {
      if (s[i] === v) return true;
      const all = alike[i]!;
      for (let k = 0; k < all.length; k++) {
        const p = all[k]!;
        if (s[p] === v) continue;
        if (s[p] !== UNDECIDED) return false;
        s[p] = v;
        touch(p);
      }
      return true;
    };
    while (queue.length) {
      const li = queue.pop()!;
      queued[li] = 0;
      const line = lines[li]!;
      for (let k = 0; k < n; k++) {
        const v = s[line[k]!]!;
        if (v === BLACK) continue;
        // Runs of three through this square that no black square breaks: from the last one's
        // start to the first one's end is open in all of them.
        let lo = -1;
        let hi = n;
        for (let a = Math.max(0, k - 2); a <= Math.min(k, n - 3); a++) {
          if (
            s[line[a]!] === BLACK ||
            s[line[a + 1]!] === BLACK ||
            s[line[a + 2]!] === BLACK
          )
            continue;
          lo = a;
          if (a + 2 < hi) hi = a + 2;
        }
        if (lo < 0) {
          if (v === OPEN || !set(line[k]!, BLACK)) return false;
          continue;
        }
        if (v !== OPEN) continue;
        for (let x = lo; x <= hi; x++)
          if (s[line[x]!] === UNDECIDED && !set(line[x]!, OPEN)) return false;
      }
    }
    let black = 0;
    for (let i = 0; i < s.length; i++) if (s[i] === BLACK) black++;
    return black <= this.maxBlack;
  }

  /** The open squares can still join up through squares that are not black. */
  joinable(s: Int8Array): boolean {
    const open = (i: number) => s[i] === OPEN;
    return (
      !s.includes(OPEN) || joined(this.n, this.n, open, (i) => s[i] !== BLACK)
    );
  }

  /** No open area this wide or tall: they are where fills fail. */
  narrowEnough(s: Int8Array, [h, w]: readonly [number, number]): boolean {
    const n = this.n;
    const has = (a: number, b: number) => {
      for (let r = 0; r + a <= n; r++)
        for (let c = 0; c + b <= n; c++) {
          let all = true;
          for (let x = r; x < r + a && all; x++)
            for (let y = c; y < c + b; y++)
              if (s[x * n + y] !== OPEN) {
                all = false;
                break;
              }
          if (all) return true;
        }
      return false;
    };
    return !has(h, w) && !(h !== w && has(w, h));
  }

  rows(s: Int8Array, letters: Uint8Array): string[] {
    const out: string[] = [];
    for (let r = 0; r < this.n; r++) {
      let row = "";
      for (let c = 0; c < this.n; c++) {
        const i = r * this.n + c;
        row +=
          s[i] === BLACK
            ? "#"
            : letters[i]
              ? String.fromCharCode(A - 1 + letters[i]!)
              : ".";
      }
      out.push(row);
    }
    return out;
  }
}

interface FixedWord {
  word: string;
  square: number;
  dir: Direction;
  squares: number[];
}

const letterOf = (l: number) => (l ? String.fromCharCode(A - 1 + l) : ".");

/** Does any word carry these letters? Stops at the first. */
function holdsMatch(t: WordTable, letters: string): boolean {
  const sets: number[] = [];
  for (let p = 0; p < letters.length; p++)
    if (letters[p] !== ".")
      sets.push((p * 26 + letters.charCodeAt(p) - A) * t.nw);
  for (let k = 0; k < t.nw; k++) {
    let x = t.all[k]!;
    for (const at of sets) x &= t.bits[at + k]!;
    if (x) return true;
  }
  return false;
}

/**
 * Can the words still fit a part-made pattern? Answers are remembered for one build, since the
 * same lines come round again and again.
 */
export class WordChecks {
  private readonly lineOk = new Map<string, boolean>();
  private readonly matches = new Map<string, boolean>();
  private readonly verdicts = new Map<string, boolean>();
  private readonly domains = new Map<string, Uint32Array>();

  constructor(
    private readonly board: Board,
    readonly lex: Lexicon,
  ) {}

  private anyMatch(letters: string): boolean {
    let v = this.matches.get(letters);
    if (v === undefined) {
      const t = this.lex.tables.get(letters.length);
      v = !!t && holdsMatch(t, letters);
      if (this.matches.size > 200_000) this.matches.clear();
      this.matches.set(letters, v);
    }
    return v;
  }

  private words(t: WordTable, letters: string): Uint32Array {
    const d = t.all.slice();
    narrow(d, t, letters);
    return d;
  }

  /** The words for these letters. A fresh copy: solving narrows it in place. */
  domain(t: WordTable, letters: string): Uint32Array {
    let d = this.domains.get(letters);
    if (!d) {
      d = this.words(t, letters);
      if (this.domains.size > 4000) this.domains.clear();
      this.domains.set(letters, d);
    }
    return d.slice();
  }

  /**
   * Every run of open squares that holds a theme letter can still end up as an entry some word
   * fits. The entry may grow into undecided squares and stop at one, never beside an open one.
   */
  lettersOk(s: Int8Array, letter: Uint8Array, only?: Iterable<number>) {
    const { lines } = this.board;
    for (const li of only ?? lines.keys()) {
      const line = lines[li]!;
      let key = "";
      let lettered = false;
      for (const i of line) {
        const v = s[i]!;
        const l = letter[i]!;
        if (l) lettered = true;
        key += l ? letterOf(l) : v === BLACK ? "#" : v === OPEN ? "-" : ".";
      }
      if (!lettered) continue;
      let ok = this.lineOk.get(key);
      if (ok === undefined) {
        ok = this.lettersOkIn(s, letter, line);
        if (this.lineOk.size > 200_000) this.lineOk.clear();
        this.lineOk.set(key, ok);
      }
      if (!ok) return false;
    }
    return true;
  }

  private lettersOkIn(s: Int8Array, letter: Uint8Array, line: number[]) {
    const n = line.length;
    let k = 0;
    while (k < n) {
      if (s[line[k]!] === BLACK) {
        k++;
        continue;
      }
      const lo = k;
      while (k < n && s[line[k]!] !== BLACK) k++;
      const hi = k;
      let x0 = lo;
      while (x0 < hi) {
        if (s[line[x0]!] !== OPEN) {
          x0++;
          continue;
        }
        const a = x0;
        let lettered = false;
        while (x0 < hi && s[line[x0]!] === OPEN)
          if (letter[line[x0++]!]) lettered = true;
        if (lettered && !this.coverable(s, letter, line, lo, a, x0, hi))
          return false;
      }
    }
    return true;
  }

  private coverable(
    s: Int8Array,
    letter: Uint8Array,
    line: number[],
    lo: number,
    a: number,
    b: number,
    hi: number,
  ): boolean {
    for (let x = a; x >= lo; x--) {
      if (x > lo && s[line[x - 1]!] === OPEN) continue;
      for (let y = b; y <= hi; y++) {
        if (y < hi && s[line[y]!] === OPEN) continue;
        if (y - x < MIN) continue;
        let letters = "";
        for (let z = x; z < y; z++) letters += letterOf(letter[line[z]!]!);
        if (this.anyMatch(letters)) return true;
      }
    }
    return false;
  }

  /**
   * The entries a part-made pattern has already closed, carried out against each other. Open runs
   * are left out, so a state refused here is refused however it is finished.
   */
  closedOk(s: Int8Array, letter: Uint8Array): boolean {
    const found = closedRuns(this.board, s);
    if (!found) return false;
    if (!found.length) return true;
    // The answer depends only on the closed entries and their letters.
    let key = "";
    for (const f of found)
      key += `${f.line},${f.from}=${f.squares.map((i) => letterOf(letter[i]!)).join("")};`;
    const known = this.verdicts.get(key);
    if (known !== undefined) return known;
    const inc = new ClosedEntries(this.board, letter, this);
    const v = inc.push(s);
    if (this.verdicts.size > 100_000) this.verdicts.clear();
    this.verdicts.set(key, v);
    return v;
  }
}

interface ClosedRun {
  line: number;
  from: number;
  squares: number[];
}

/** Runs of open squares with a black square or the edge at both ends. Null if one is too short. */
function closedRuns(
  { n, lines }: Board,
  s: Int8Array,
  known: (line: number, first: number) => boolean = () => false,
): ClosedRun[] | null {
  const out: ClosedRun[] = [];
  for (let li = 0; li < lines.length; li++) {
    const line = lines[li]!;
    let k = 0;
    while (k < n) {
      if (s[line[k]!] !== OPEN) {
        k++;
        continue;
      }
      const a = k;
      while (k < n && s[line[k]!] === OPEN) k++;
      if (a > 0 && s[line[a - 1]!] !== BLACK) continue;
      if (k < n && s[line[k]!] !== BLACK) continue;
      if (known(li, line[a]!)) continue;
      if (k - a < MIN) return null;
      out.push({ line: li, from: a, squares: line.slice(a, k) });
    }
  }
  return out;
}

/**
 * The closed entries along a depth-first search. Each push adds the ones that closed since the
 * last, which never reopen further down, and carries them out. Each pop takes them away.
 */
export class ClosedEntries {
  private readonly P: Problem;
  private readonly entries: { dir: number; squares: number[] }[] = [];
  /** By square and direction: the entry there, or -1. */
  private readonly at: Int32Array;
  private readonly frames: { mark: number; size: number; cross: number[] }[] =
    [];

  constructor(
    private readonly board: Board,
    private readonly letter: Uint8Array,
    private readonly checks: WordChecks,
  ) {
    this.P = Problem.growing(checks.lex, board.squares * 2);
    this.at = new Int32Array(board.squares * 2).fill(-1);
  }

  get size(): number {
    return this.entries.length;
  }

  /** False, with nothing changed, when some closed entry is left with no words. */
  push(s: Int8Array): boolean {
    const { P, at, entries, board } = this;
    const { n } = board;
    const frame = { mark: P.mark, size: entries.length, cross: [] as number[] };
    this.frames.push(frame);
    const dirOf = (line: number) => (line < n ? 0 : 1);
    const runs = closedRuns(
      board,
      s,
      (line, first) => at[first * 2 + dirOf(line)]! >= 0,
    );
    if (!runs) return this.refuse();
    for (const run of runs) {
      const L = run.squares.length;
      const t = this.checks.lex.tables.get(L);
      if (!t) return this.refuse();
      const letters = run.squares
        .map((i) => letterOf(this.letter[i]!))
        .join("");
      const id = entries.length;
      const dir = dirOf(run.line);
      entries.push({ dir, squares: run.squares });
      P.slots.push({ id, L, cross: [] });
      P.pushDomain(this.checks.domain(t, letters));
      for (const i of run.squares) at[i * 2 + dir] = id;
    }
    if (!runs.length) return true;
    const queue = new Set<number>();
    for (let id = frame.size; id < entries.length; id++) queue.add(id);
    for (let id = frame.size; id < entries.length; id++) {
      const e = entries[id]!;
      e.squares.forEach((square, p) => {
        const t = at[square * 2 + 1 - e.dir]!;
        // Two new entries meet once: the lower one joins them.
        if (t < 0 || (t >= frame.size && t < id)) return;
        const q = entries[t]!.squares.indexOf(square);
        P.slots[id]!.cross.push({ p, t, q, square });
        P.slots[t]!.cross.push({ p: q, t: id, q: p, square });
        frame.cross.push(id, t);
        queue.add(t);
      });
    }
    return P.propagate([...queue]) ? this.refuse() : true;
  }

  private refuse(): false {
    this.pop();
    return false;
  }

  pop(): void {
    const frame = this.frames.pop()!;
    const { P, entries } = this;
    P.undo(frame.mark);
    for (const i of frame.cross) P.slots[i]!.cross.pop();
    while (entries.length > frame.size) {
      const e = entries.pop()!;
      P.slots.pop();
      P.popDomain();
      for (const i of e.squares) this.at[i * 2 + e.dir] = -1;
    }
  }
}

// ---------------------------------------------------------------- arranging the theme entries

interface Placement extends Placed {
  squares: number[];
  /** The squares just past its ends, which must be black. */
  ends: number[];
}

interface Lying {
  /** Its last letter comes first. */
  turned: boolean;
  square: number;
  dir: Direction;
}

export interface ArrangeOptions {
  /** How many placements to look at. */
  nodes: number;
  jitter: number;
  weights: PlaceWeights;
  /** For a symmetry that a transposed grid keeps: it is as good, so the first entry may be taken
   * across only. */
  firstAcross?: boolean;
  check: (s: Int8Array, changed: Set<number>) => boolean;
  /** Called with each complete arrangement. True ends the search. */
  arranged: (s: Int8Array) => Generator<void, boolean>;
  /** Enough of this search: asked at each placement. */
  enough?: () => boolean;
  expired: () => boolean;
  pause: Pause;
  /** A placement passed every check, or came out again after passing. */
  kept?: (s: Int8Array) => void;
}

/** What makes one place better than another. */
export interface PlaceWeights {
  /** For each letter shared with an entry already down. */
  cross: number;
  /** Against each letter that lies beside an entry running the same way. */
  beside: number;
  /** For lying exactly where symmetry puts an entry already down, so the two share black squares:
   * across from it, above or below it, or in the other direction, as the symmetry has it. */
  mirror: number;
  /** For balancing itself, with a square and its partner at each end: in the middle of its row
   * when left and right are alike, of its column when top and bottom are. An entry along the
   * mirror's own line does not count. Every word that crosses it would be centered on it, which
   * leaves an open strip three wide, and those are where fills fail. */
  middle: number;
}
export const SMALL_WEIGHTS: PlaceWeights = {
  cross: 4,
  beside: 2,
  mirror: 0,
  middle: 0,
};

export class Arrangement {
  /** 1 to 26 where a theme entry has a letter. */
  readonly letter: Uint8Array;
  readonly placed: Placement[] = [];
  /** 1 an across entry is here, 2 a down one. */
  private readonly dirs: Uint8Array;
  private readonly end: Uint8Array;

  constructor(readonly board: Board) {
    this.letter = board.letters.slice();
    this.dirs = new Uint8Array(board.squares);
    this.end = new Uint8Array(board.squares);
    for (const i of board.blacks) this.end[i] = 1;
  }

  squaresOf(L: number, dir: Direction, r: number, c: number): number[] | null {
    const n = this.board.n;
    if (r < 0 || c < 0) return null;
    if (dir === "across" ? c + L > n || r >= n : r + L > n || c >= n)
      return null;
    const step = dir === "across" ? 1 : n;
    return Array.from({ length: L }, (_, j) => r * n + c + j * step);
  }

  private endsOf(L: number, dir: Direction, r: number, c: number): number[] {
    const n = this.board.n;
    const out: number[] = [];
    if (dir === "across") {
      if (c > 0) out.push(r * n + c - 1);
      if (c + L < n) out.push(r * n + c + L);
    } else {
      if (r > 0) out.push((r - 1) * n + c);
      if (r + L < n) out.push((r + L) * n + c);
    }
    return out;
  }

  canPlace(word: string, dir: Direction, r: number, c: number): boolean {
    const { board, letter, end } = this;
    const { n, alike } = board;
    const L = word.length;
    if (r < 0 || c < 0 || r >= n || c >= n) return false;
    if ((dir === "across" ? c : r) + L > n) return false;
    const step = dir === "across" ? 1 : n;
    const bit = dir === "across" ? 1 : 2;
    for (let j = 0; j < L; j++) {
      const i = r * n + c + j * step;
      const all = alike[i]!;
      for (let k = 0; k < all.length; k++) if (end[all[k]!]) return false;
      if (
        letter[i] &&
        (letter[i] !== word.charCodeAt(j) - A + 1 || this.dirs[i]! & bit)
      )
        return false;
    }
    return this.endsOf(word.length, dir, r, c).every((x) =>
      alike[x]!.every((p) => !letter[p]),
    );
  }

  place(
    word: string,
    entry: number,
    dir: Direction,
    r: number,
    c: number,
  ): Placement {
    const squares = this.squaresOf(word.length, dir, r, c)!;
    const ends = this.endsOf(word.length, dir, r, c);
    const bit = dir === "across" ? 1 : 2;
    squares.forEach((i, j) => {
      this.letter[i] = word.charCodeAt(j) - A + 1;
      this.dirs[i]! |= bit;
    });
    for (const x of ends) this.end[x]!++;
    const p = { entry, square: squares[0]!, dir, squares, ends };
    this.placed.push(p);
    return p;
  }

  takeBack(p: Placement): void {
    const bit = p.dir === "across" ? 1 : 2;
    for (const i of p.squares) {
      this.dirs[i]! &= ~bit;
      if (!this.dirs[i]) this.letter[i] = this.board.letters[i]!;
    }
    for (const x of p.ends) this.end[x]!--;
    const k = this.placed.indexOf(p);
    if (k >= 0) this.placed.splice(k, 1);
  }

  /** Letters beside another entry running the same way: they make hard crossings. */
  private beside(squares: number[], dir: Direction): number {
    const n = this.board.n;
    const bit = dir === "across" ? 1 : 2;
    const runs = (i: number) => (this.dirs[i]! | this.board.dirs[i]!) & bit;
    let k = 0;
    for (const i of squares) {
      const c = i % n;
      const [a, b] =
        dir === "across"
          ? [i >= n ? i - n : -1, i < n * n - n ? i + n : -1]
          : [c > 0 ? i - 1 : -1, c < n - 1 ? i + 1 : -1];
      if (a >= 0 && runs(a)) k++;
      if (b >= 0 && runs(b)) k++;
    }
    return k;
  }

  /** Where symmetry puts an entry that lies here: once for each turn or mirror of the board. */
  private images(squares: number[], dir: Direction): Lying[] {
    const { n, turns } = this.board;
    const ends = [squares[0]!, squares[squares.length - 1]!];
    return turns.map(({ to, crosses }) => {
      const [a, b] = ends.map((i) => {
        const [r, c] = to((i / n) | 0, i % n);
        return r * n + c;
      });
      return {
        turned: a! > b!,
        square: Math.min(a!, b!),
        dir: crosses ? (dir === "across" ? "down" : "across") : dir,
      };
    });
  }

  /** What symmetry makes of an entry that lies here. */
  private balance(squares: number[], dir: Direction, w: PlaceWeights): number {
    const images = this.images(squares, dir);
    let v = 0;
    if (
      images.some((x) =>
        [...this.board.words, ...this.placed].some(
          (p) =>
            p.dir === x.dir &&
            p.square === x.square &&
            p.squares.length === squares.length,
        ),
      )
    )
      v += w.mirror;
    if (
      w.middle &&
      images.some((x) => x.turned && x.dir === dir && x.square === squares[0])
    )
      v += w.middle;
    return v;
  }

  /** Squares this arrangement settles, or null when no pattern can hold it. */
  state(): Int8Array | null {
    const { board } = this;
    const s = new Int8Array(board.squares);
    const put = (i: number, v: number) =>
      board.alike[i]!.every((p) => {
        if (s[p] !== UNDECIDED && s[p] !== v) return false;
        s[p] = v;
        return true;
      });
    for (const i of board.open) if (!put(i, OPEN)) return null;
    for (let i = 0; i < s.length; i++) {
      if (this.letter[i] && !put(i, OPEN)) return null;
      if (this.end[i] && !put(i, BLACK)) return null;
    }
    return board.settle(s) && board.joinable(s) ? s : null;
  }

  /** The state before placement p, with p in it. Null on a contradiction. */
  private extend(
    before: Int8Array,
    p: Placement,
    changed: Set<number>,
  ): Int8Array | null {
    const { board } = this;
    const { n } = board;
    const s = before.slice();
    const from = new Set<number>();
    const put = (i: number, v: number) => {
      if (s[i] !== UNDECIDED && s[i] !== v) return false;
      if (s[i] !== v) {
        s[i] = v;
        for (const l of [(i / n) | 0, n + (i % n)]) {
          from.add(l);
          changed.add(l);
        }
      }
      return true;
    };
    const all = (i: number, v: number) =>
      board.alike[i]!.every((q) => put(q, v));
    if (!p.squares.every((i) => all(i, OPEN))) return null;
    if (!p.ends.every((i) => all(i, BLACK))) return null;
    // A letter on a square that was open already changes what its lines can hold.
    for (const i of p.squares) changed.add((i / n) | 0).add(n + (i % n));
    return board.settle(s, from, changed) && board.joinable(s) ? s : null;
  }

  /**
   * Place every word round the fixed squares, longest first. Places are ranked by letters shared with
   * what is there already, less a penalty for lying beside a word, plus jitter. True when `arranged`
   * said so.
   */
  *search(
    words: readonly string[],
    rand: () => number,
    options: ArrangeOptions,
  ): Generator<void, boolean> {
    const n = this.board.n;
    const order = words
      .map((word, entry) => ({ word, entry }))
      .sort(
        (a, b) => b.word.length - a.word.length || (a.word < b.word ? -1 : 1),
      );
    let budget = options.nodes;
    const go = function* (
      self: Arrangement,
      k: number,
      before: Int8Array,
    ): Generator<void, boolean> {
      if (k === order.length) return yield* options.arranged(before);
      if (--budget < 0) return false;
      if (options.enough?.()) {
        budget = -1;
        return false;
      }
      if (options.expired()) return false;
      if (options.pause()) yield;
      const { word, entry } = order[k]!;
      const places: [number, Direction, number, number][] = [];
      const dirs: Direction[] =
        k === 0 && options.firstAcross ? ["across"] : ["across", "down"];
      for (const dir of dirs)
        for (let r = 0; r < n; r++)
          for (let c = 0; c < n; c++) {
            if (!self.canPlace(word, dir, r, c)) continue;
            const squares = self.squaresOf(word.length, dir, r, c)!;
            let shared = 0;
            for (const i of squares) if (self.letter[i]) shared++;
            const w = options.weights;
            let v =
              w.cross * shared -
              w.beside * self.beside(squares, dir) +
              options.jitter * rand();
            if (w.mirror || w.middle) v += self.balance(squares, dir, w);
            places.push([v, dir, r, c]);
          }
      places.sort((a, b) => b[0] - a[0]);
      for (const [, dir, r, c] of places) {
        const p = self.place(word, entry, dir, r, c);
        const changed = new Set<number>();
        const s = self.extend(before, p, changed);
        const held = !!s && options.check(s, changed);
        if (held) {
          options.kept?.(s);
          if (yield* go(self, k + 1, s)) return true;
        }
        self.takeBack(p);
        if (held) options.kept?.(before);
        if (budget < 0) return false;
      }
      return false;
    };
    const { first } = this.board;
    return first !== null && (yield* go(this, 0, first));
  }
}

// ---------------------------------------------------------------- settling the squares around it

export interface CompleteOptions {
  checks: WordChecks;
  /** Black squares to aim for. */
  target: number;
  /** How many states to look at. */
  nodes: number;
  /** No open area this big (Board.narrowEnough). */
  widest?: readonly [number, number];
  /** Called with each complete pattern. True ends the search. */
  completed: (rows: string[], s: Int8Array) => Generator<void, boolean>;
  enough?: () => boolean;
  expired: () => boolean;
  pause: Pause;
  /** A state passed every check. */
  kept?: (s: Int8Array) => void;
}

/** Settle the undecided squares, nearest the theme entries first. */
export function* complete(
  arrangement: Arrangement,
  rand: () => number,
  options: CompleteOptions,
): Generator<void, { found: boolean; exhausted: boolean }> {
  const { board, letter } = arrangement;
  const { n, squares: N } = board;
  let budget = options.nodes;
  const first = arrangement.state();
  if (!first) return { found: false, exhausted: false };

  const away = new Array<number>(N).fill(99);
  const queue: number[] = [];
  for (let i = 0; i < N; i++)
    if (letter[i]) {
      away[i] = 0;
      queue.push(i);
    }
  for (let h = 0; h < queue.length; h++) {
    const x = queue[h]!;
    const c = x % n;
    for (const y of [
      x >= n ? x - n : -1,
      x < N - n ? x + n : -1,
      c > 0 ? x - 1 : -1,
      c < n - 1 ? x + 1 : -1,
    ])
      if (y >= 0 && away[y]! > away[x]! + 1) {
        away[y] = away[x]! + 1;
        queue.push(y);
      }
  }
  const closed = new ClosedEntries(board, letter, options.checks);
  const key = away.map((d) => d + rand() * 1.5);
  const order = key.map((_, i) => i).sort((a, b) => key[a]! - key[b]!);

  // `from`: the lines the last choice was on. The state was settled before it, and every check
  // below judges a line by itself, so the lines it changed are the only ones to look at again.
  function* go(s: Int8Array, from?: number[]): Generator<void, boolean> {
    if (--budget < 0) return false;
    if (options.enough?.()) {
      budget = -1;
      return false;
    }
    if ((budget & 15) === 0 && options.expired()) {
      budget = -1;
      return false;
    }
    if (options.pause()) yield;
    const changed = from && new Set(from);
    if (!board.settle(s, from, changed) || !board.joinable(s)) return false;
    if (options.widest && !board.narrowEnough(s, options.widest)) return false;
    if (!options.checks.lettersOk(s, letter, changed)) return false;
    if (!closed.push(s)) return false;
    options.kept?.(s);
    try {
      return yield* choose(s);
    } finally {
      closed.pop();
    }
  }
  function* choose(s: Int8Array): Generator<void, boolean> {
    let black = 0;
    let undecided = 0;
    for (let i = 0; i < N; i++) {
      if (s[i] === BLACK) black++;
      else if (s[i] === UNDECIDED) undecided++;
    }
    const pick = order.find((i) => s[i] === UNDECIDED);
    if (pick === undefined) {
      const rows = board.rows(s, letter);
      const flat = rows.join("").split("");
      if (!soundPattern(flat, n, n, { min: MIN, uncheckedAllowed: false }))
        return false;
      return yield* options.completed(rows, s);
    }
    const share = Math.max(
      0,
      Math.min(1, (options.target - black) / Math.max(1, undecided)),
    );
    for (const v of rand() < share ? [BLACK, OPEN] : [OPEN, BLACK]) {
      const t = s.slice();
      const from: number[] = [];
      // Undecided together, since every state is symmetric.
      for (const p of board.alike[pick]!) {
        t[p] = v;
        from.push((p / n) | 0, n + (p % n));
      }
      if (yield* go(t, from)) return true;
      if (budget < 0) return false;
    }
    return false;
  }
  const found = yield* go(first);
  return { found, exhausted: budget >= 0 };
}
