// What building a grid around theme entries did, written down so the first search on a puzzle can
// be drawn live or played again: theme entries finding their places, black squares settling round
// them, patterns given up, and the one that worked.
//
// The build tries far more than an eye could follow, so this is a record of the states it held,
// not of every thought. Shown: each arrangement of theme entries and black squares that passed
// every check when it was reached, each complete pattern handed to the filler, why it was given up,
// and the winner. Not shown: places and squares rejected on sight, squares settled as open, and
// whatever does not fit the size limit, which is counted in a Skipped record. A record always says
// how to get from the state last shown to the one now, so a drawing is true however much is
// skipped.
//
//   Restart    1                                 clear the board, but for the squares that were
//                                                fixed: a new set of arrangements
//   Place      2, entry, square, dir             a theme entry goes in; dir 0 across, 1 down
//   TakeBack   3, entry                          it comes out again
//   Squares    4, a, r, a x square, r x square   black squares added, then removed. A symmetric
//                                                partner is added in the same record
//   Trying     5                                 the pattern shown is complete: the filler tries it
//   GaveUp     6, reason, square, dir            leave what is shown (GaveUp below). `square` and
//                                                `dir` name the entry that failed most, or -1
//   Skipped    7, n                              n states went by unshown
//   Chosen     8                                 the pattern shown was filled
import type { Place } from "./grid";
import type { TraceChunk } from "./trace";
import { RecordBuffer } from "./trace";

export const BuildCode = {
  Restart: 1,
  Place: 2,
  TakeBack: 3,
  Squares: 4,
  Trying: 5,
  GaveUp: 6,
  Skipped: 7,
  Chosen: 8,
} as const;

export const GaveUp = {
  /** Every possibility was tried: these entries can't be filled together. */
  CannotBeFilled: 1,
  /** It had its share of the time. It may be tried again. */
  OutOfTime: 2,
  /** No black squares finish this arrangement: every way breaks a rule or leaves an entry with
   * no words. */
  NoPattern: 3,
  /** This arrangement had its share of the tries. */
  MovedOn: 4,
} as const;

export interface BuildTraceOpen {
  size: number;
  themeEntries: readonly string[];
  /** The squares that were fixed, as the build was asked: letters and "#". They are there from the
   * start, through every Restart, and have no record of their own. Left out: none was. */
  pattern?: readonly string[];
}

export interface BuildTraceChunk {
  open?: BuildTraceOpen;
  records: Int32Array;
  /** With the Chosen record: the filler's own trace on that pattern. Left out when it was longer
   * than the limit. */
  fill?: TraceChunk;
}

/** Numbers per chunk, while the whole is under `FULL_RATE_UNTIL` and after. */
const PER_CHUNK = 3000;
const PER_CHUNK_LATER = 100;
const FULL_RATE_UNTIL = 100_000;
/** The longest fill trace kept, in numbers. */
export const LONGEST_FILL = 400_000;

export interface Placed {
  /** Which theme entry, by its place in the request. */
  entry: number;
  square: number;
  dir: Place["dir"];
}

const BLACK = 2;

/** 1 where a square is black before anything is placed. */
export function fixedBlack({ size, pattern }: BuildTraceOpen): Uint8Array {
  const out = new Uint8Array(size * size);
  [...(pattern ?? []).join("")].forEach((v, i) => (out[i] = v === "#" ? 1 : 0));
  return out;
}

export class BuildRecorder {
  private readonly buffer = new RecordBuffer();
  private readonly where: (string | null)[];
  private readonly black: Uint8Array;
  private sent = 0;
  private skipped = 0;
  private tryingShown = false;
  private open: BuildTraceOpen | null;
  private fill: TraceChunk | null = null;

  private readonly fixed: Uint8Array;

  constructor(
    size: number,
    themeEntries: readonly string[],
    pattern?: readonly string[],
  ) {
    this.open = { size, themeEntries, ...(pattern && { pattern }) };
    this.where = themeEntries.map(() => null);
    this.fixed = fixedBlack(this.open);
    this.black = this.fixed.slice();
  }

  private get full(): boolean {
    return (
      this.buffer.length >
      (this.sent < FULL_RATE_UNTIL ? PER_CHUNK : PER_CHUNK_LATER)
    );
  }

  private skip(): void {
    this.skipped++;
    this.tryingShown = false;
  }

  private note(): void {
    if (this.skipped) this.buffer.push(BuildCode.Skipped, this.skipped);
    this.skipped = 0;
  }

  restart(): void {
    if (this.full) return this.skip();
    this.note();
    this.buffer.push(BuildCode.Restart);
    this.where.fill(null);
    this.black.set(this.fixed);
  }

  /** The build holds this state: these entries placed, and these squares settled. */
  show(placed: readonly Placed[], state: Int8Array, always = false): void {
    if (this.full && !always) return this.skip();
    this.note();
    const now = this.where.map(() => null as string | null);
    for (const p of placed) now[p.entry] = `${p.square},${p.dir}`;
    this.where.forEach((was, i) => {
      if (was !== null && was !== now[i])
        this.buffer.push(BuildCode.TakeBack, i);
    });
    for (const p of placed) {
      if (this.where[p.entry] === now[p.entry]) continue;
      this.buffer.push(
        BuildCode.Place,
        p.entry,
        p.square,
        p.dir === "across" ? 0 : 1,
      );
    }
    now.forEach((w, i) => (this.where[i] = w));
    const added: number[] = [];
    const removed: number[] = [];
    for (let i = 0; i < state.length; i++) {
      const b = state[i] === BLACK ? 1 : 0;
      if (b === this.black[i]) continue;
      (b ? added : removed).push(i);
      this.black[i] = b;
    }
    if (added.length || removed.length)
      this.buffer.push(
        BuildCode.Squares,
        added.length,
        removed.length,
        ...added,
        ...removed,
      );
  }

  trying(placed: readonly Placed[], state: Int8Array): void {
    if (this.full) return this.skip();
    this.show(placed, state);
    this.buffer.push(BuildCode.Trying);
    this.tryingShown = true;
  }

  /** The pattern last tried was given up. Said only if that try was shown. */
  patternFailed(reason: number, square: number, dir: Place["dir"] | null) {
    if (!this.tryingShown) return;
    this.tryingShown = false;
    this.buffer.push(
      BuildCode.GaveUp,
      reason,
      square,
      dir === null ? -1 : dir === "across" ? 0 : 1,
    );
  }

  /** An arrangement was left with no pattern that worked. */
  arrangementFailed(
    reason: number,
    placed: readonly Placed[],
    state: Int8Array,
  ): void {
    if (this.full) return this.skip();
    this.show(placed, state);
    this.buffer.push(BuildCode.GaveUp, reason, -1, -1);
  }

  chosen(
    placed: readonly Placed[],
    state: Int8Array,
    fill: TraceChunk | null,
  ): void {
    this.show(placed, state, true);
    this.buffer.push(BuildCode.Chosen);
    this.fill = fill;
  }

  take(): BuildTraceChunk {
    const records = this.buffer.take();
    this.sent += records.length;
    const { open, fill } = this;
    this.open = this.fill = null;
    return { ...(open && { open }), records, ...(fill && { fill }) };
  }
}

/** The state a build trace describes, a record at a time. */
export class BuildTracePlayer {
  /** By theme entry: where it is, or null. */
  readonly places: ({ square: number; dir: Place["dir"] } | null)[];
  /** 1 where a square is black. */
  readonly black: Uint8Array;
  /** The filler has the pattern shown. */
  trying = false;
  patternsTried = 0;
  skipped = 0;
  chosen = false;
  /** The last reason something was given up (GaveUp), 0 before any. */
  gaveUp = 0;
  /** The code of the last record applied, and the squares or entry it changed. */
  last: { code: number; entry: number; added: number[]; removed: number[] } = {
    code: 0,
    entry: -1,
    added: [],
    removed: [],
  };

  constructor(private readonly open: BuildTraceOpen) {
    this.places = open.themeEntries.map(() => null);
    this.black = fixedBlack(open);
  }

  /** Apply the record at `i`. Returns where the next one starts. */
  apply(ev: Int32Array, i: number): number {
    const code = ev[i]!;
    const last = { code, entry: -1, added: [], removed: [] } as {
      code: number;
      entry: number;
      added: number[];
      removed: number[];
    };
    this.last = last;
    switch (code) {
      case BuildCode.Restart:
        this.places.fill(null);
        this.black.set(fixedBlack(this.open));
        this.trying = false;
        return i + 1;
      case BuildCode.Place:
        last.entry = ev[i + 1]!;
        this.places[last.entry] = {
          square: ev[i + 2]!,
          dir: ev[i + 3] === 0 ? "across" : "down",
        };
        this.trying = false;
        return i + 4;
      case BuildCode.TakeBack:
        last.entry = ev[i + 1]!;
        this.places[last.entry] = null;
        this.trying = false;
        return i + 2;
      case BuildCode.Squares: {
        const a = i + 3 + ev[i + 1]!;
        const r = a + ev[i + 2]!;
        last.added = Array.from(ev.subarray(i + 3, a));
        last.removed = Array.from(ev.subarray(a, r));
        for (const q of last.added) this.black[q] = 1;
        for (const q of last.removed) this.black[q] = 0;
        this.trying = false;
        return r;
      }
      case BuildCode.Trying:
        this.trying = true;
        this.patternsTried++;
        return i + 1;
      case BuildCode.GaveUp:
        this.trying = false;
        this.gaveUp = ev[i + 1]!;
        return i + 4;
      case BuildCode.Skipped:
        this.skipped += ev[i + 1]!;
        return i + 2;
      case BuildCode.Chosen:
        this.trying = false;
        this.chosen = true;
        return i + 1;
    }
    throw new Error(`Not a build trace record: ${code} at ${i}`);
  }

  feed(chunk: BuildTraceChunk): void {
    for (let i = 0; i < chunk.records.length;) i = this.apply(chunk.records, i);
  }
}
