// What a search did, written down as it went, so it can be drawn live or played again.
//
// A trace is a flat Int32Array: it crosses to the page without a copy and costs a few percent of
// the search. Every record starts with its code. A slot is its index in `TraceOpen.slots`, a square
// is row * columns + column, and a word is an index into the run's word list (strings, in order
// of first appearance), or -1 while the slot still has more than one. A record never spans chunks.
//
//   Pick     1, slot, count, depth                the hardest slot is chosen: fewest words that
//                                                 fit, weighted toward slots that failed before
//   Try      2, slot, word, k, k x (slot, count, word)   a word goes in and every slot keeps one
//   Dead     3, slot, word, dead, via, square     a word goes in, and `dead` is left with none:
//                                                 it comes straight out, so nothing changed
//   Undo     4, slot, word, k, k x (...)          a word is taken back; slots return to these
//   Refute   5, slot, word, k, k x (...)          that word is ruled out here, and what follows
//   Spent    6, slot, dead, via, square           no word is left here: the one before was wrong
//   Restart  7, restarts, k, k x (...)            start over, remembering where it failed
//   End      8, status                            0 filled, 1 can't be filled, 2 out of time
import type { Direction } from "./grid";

export const TraceCode = {
  Pick: 1,
  Try: 2,
  Dead: 3,
  Undo: 4,
  Refute: 5,
  Spent: 6,
  Restart: 7,
  End: 8,
} as const;

/** The grid as the search starts, sent once before any record. */
export interface TraceOpen {
  rows: number;
  cols: number;
  slots: {
    dir: Direction;
    squares: number[];
    /** Letter position of each square's first letter. */
    offsets: number[];
    /** It was whole before the search. */
    whole: boolean;
  }[];
  /** Words that fit each slot at the start, and the word where there is one. */
  counts: number[];
  only: number[];
}

export interface TraceChunk {
  open?: TraceOpen;
  records: Int32Array;
  /** Words first seen in this chunk, to add to the list. */
  words: string[];
}

/** Room for records, doubling as needed. */
export class RecordBuffer {
  data: Int32Array;
  length = 0;
  constructor(size = 1024) {
    this.data = new Int32Array(size);
  }
  /** Returns where to write n numbers. */
  claim(n: number): number {
    const at = this.length;
    if (at + n > this.data.length) {
      const bigger = new Int32Array(Math.max(this.data.length * 2, at + n));
      bigger.set(this.data.subarray(0, at));
      this.data = bigger;
    }
    this.length = at + n;
    return at;
  }
  push(...values: number[]): void {
    const at = this.claim(values.length);
    this.data.set(values, at);
  }
  take(): Int32Array {
    const out = this.data.slice(0, this.length);
    this.length = 0;
    return out;
  }
}

/** Where the record after the one at `i` starts. */
export function nextRecord(records: Int32Array, i: number): number {
  switch (records[i]) {
    case TraceCode.Pick:
      return i + 4;
    case TraceCode.Try:
    case TraceCode.Undo:
    case TraceCode.Refute:
      return i + 4 + records[i + 3]! * 3;
    case TraceCode.Dead:
      return i + 6;
    case TraceCode.Spent:
      return i + 5;
    case TraceCode.Restart:
      return i + 3 + records[i + 2]! * 3;
    case TraceCode.End:
      return i + 2;
  }
  throw new Error(`Not a trace record: ${records[i]} at ${i}`);
}

/** What the last record applied was about. */
export interface LastRecord {
  code: number;
  slot: number;
  word: number;
  dead: number;
  via: number;
  square: number;
}

/**
 * The state a trace describes, a record at a time: how many words each slot has left, which are
 * down to one, and where crossings failed. No page and no clock, so a drawing of it holds nothing
 * that is not in the records.
 */
export class TracePlayer {
  readonly counts: Int32Array;
  /** Each slot's word, as an index into `words`, or -1. */
  readonly only: Int32Array;
  readonly words: string[] = [];
  /** Failures by slot, and by the square where the crossing failed. */
  readonly fails: Int32Array;
  readonly failsAt: Int32Array;
  readonly last: LastRecord = {
    code: 0,
    slot: -1,
    word: -1,
    dead: -1,
    via: -1,
    square: -1,
  };
  settled = 0;
  best = 0;
  depth = 0;
  restarts = 0;
  /** The End record's status once seen, else -1. */
  ended = -1;
  private readonly at: Int32Array;

  constructor(readonly open: TraceOpen) {
    const N = open.rows * open.cols;
    this.counts = Int32Array.from(open.counts);
    this.only = Int32Array.from(open.only);
    this.fails = new Int32Array(open.slots.length);
    this.failsAt = new Int32Array(N);
    // By square: its across slot and place in it, then its down slot and place in it.
    this.at = new Int32Array(N * 4).fill(-1);
    open.slots.forEach((s, i) => {
      const o = s.dir === "across" ? 0 : 2;
      s.squares.forEach((q, k) => {
        this.at[q * 4 + o] = i;
        this.at[q * 4 + o + 1] = s.offsets[k]!;
      });
    });
    for (const n of this.counts) if (n === 1) this.settled++;
    this.best = this.settled;
  }

  private changes(ev: Int32Array, from: number, k: number): void {
    for (let q = 0; q < k; q++) {
      const slot = ev[from + q * 3]!;
      const n = ev[from + q * 3 + 1]!;
      const was = this.counts[slot]!;
      if (n === 1 && was !== 1) this.settled++;
      else if (was === 1 && n !== 1) this.settled--;
      this.counts[slot] = n;
      this.only[slot] = ev[from + q * 3 + 2]!;
    }
    if (this.settled > this.best) this.best = this.settled;
  }

  private failed(dead: number, via: number, square: number): void {
    const L = this.last;
    L.dead = dead;
    L.via = via;
    L.square = square;
    if (square < 0) return;
    this.failsAt[square]!++;
    if (dead >= 0) this.fails[dead]!++;
    if (via >= 0) this.fails[via]!++;
  }

  /** Apply the record at `i`. Returns where the next one starts. */
  apply(ev: Int32Array, i: number): number {
    const L = this.last;
    L.code = ev[i]!;
    L.slot = L.code === TraceCode.End ? -1 : ev[i + 1]!;
    L.word = L.dead = L.via = L.square = -1;
    switch (L.code) {
      case TraceCode.Pick:
        this.depth = ev[i + 3]!;
        break;
      case TraceCode.Try:
      case TraceCode.Undo:
      case TraceCode.Refute:
        L.word = ev[i + 2]!;
        this.changes(ev, i + 4, ev[i + 3]!);
        break;
      case TraceCode.Dead:
        L.word = ev[i + 2]!;
        this.failed(ev[i + 3]!, ev[i + 4]!, ev[i + 5]!);
        break;
      case TraceCode.Spent:
        this.depth = Math.max(0, this.depth - 1);
        this.failed(ev[i + 2]!, ev[i + 3]!, ev[i + 4]!);
        break;
      case TraceCode.Restart:
        L.slot = -1;
        this.restarts = ev[i + 1]!;
        this.depth = 0;
        this.changes(ev, i + 3, ev[i + 2]!);
        break;
      case TraceCode.End:
        this.ended = ev[i + 1]!;
        break;
    }
    return nextRecord(ev, i);
  }

  /** Apply a whole chunk. */
  feed(chunk: TraceChunk): void {
    this.words.push(...chunk.words);
    for (let i = 0; i < chunk.records.length;) i = this.apply(chunk.records, i);
  }

  /** The letter a square holds now: one of its slots is down to a single word. "" while open. */
  letterAt(square: number): string {
    for (const o of [0, 2]) {
      const slot = this.at[square * 4 + o]!;
      if (slot >= 0 && this.only[slot]! >= 0)
        return this.words[this.only[slot]!]![this.at[square * 4 + o + 1]!]!;
    }
    return "";
  }
}
