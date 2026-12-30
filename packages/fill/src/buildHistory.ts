// A finished build trace, read so that any step of it can be stood at. The records and what they
// leave out: buildTrace.ts.
import {
  BuildCode,
  BuildTracePlayer,
  fixedBlack,
  type BuildTraceChunk,
  type BuildTraceOpen,
} from "./buildTrace";
import type { Place } from "./grid";

/** Where the grid stood between two steps. */
export interface BuildState {
  /** By theme entry: where it is, or null. */
  readonly places: ({ square: number; dir: Place["dir"] } | null)[];
  /** 1 where a square is black, and how many are. */
  readonly black: Uint8Array;
  blacks: number;
  /** Times every theme entry had a place, and complete patterns handed over to be filled. */
  arrangements: number;
  patterns: number;
  /** By GaveUp: how often. */
  readonly gaveUp: number[];
  /** States that went by without a record. */
  skipped: number;
}

export interface BuildStep {
  readonly code: number;
  /** The theme entry that went in or came out, or -1. */
  readonly entry: number;
  readonly added: readonly number[];
  readonly removed: readonly number[];
  /** Why something was given up (GaveUp), or 0, and where the entry that failed most starts. */
  readonly reason: number;
  readonly square: number;
  readonly dir: Place["dir"];
}

const APART = 128;
const copy = (s: BuildState): BuildState => ({
  ...s,
  places: [...s.places],
  black: s.black.slice(),
  gaveUp: [...s.gaveUp],
});

export class BuildHistory {
  readonly open: BuildTraceOpen;
  readonly steps: number;
  /** Black squares after each number of steps, from none. */
  readonly blacks: Uint16Array;
  readonly end: BuildState;
  private readonly told: BuildStep[] = [];
  private readonly placed: BuildState["places"] = [];
  private readonly kept: BuildState[] = [];
  /** By step: how many states a Skipped record stands for. */
  private readonly skips = new Map<number, number>();

  constructor(chunks: readonly BuildTraceChunk[]) {
    this.open = chunks[0]!.open!;
    const player = new BuildTracePlayer(this.open);
    for (const { records } of chunks)
      for (let i = 0; i < records.length;) {
        const at = i;
        i = player.apply(records, i);
        const { code, entry, added, removed } = player.last;
        const gaveUp = code === BuildCode.GaveUp;
        this.told.push({
          code,
          entry,
          added,
          removed,
          reason: gaveUp ? records[at + 1]! : 0,
          square: gaveUp ? records[at + 2]! : -1,
          dir: gaveUp && records[at + 3] === 1 ? "down" : "across",
        });
        this.placed.push(
          code === BuildCode.Place ? player.places[entry]! : null,
        );
        if (code === BuildCode.Skipped)
          this.skips.set(this.told.length - 1, records[at + 1]!);
      }
    this.steps = this.told.length;
    this.blacks = new Uint16Array(this.steps + 1);
    const state = this.fresh();
    for (let s = 0; s < this.steps; s++) {
      if (s % APART === 0) this.kept.push(copy(state));
      this.apply(state, s);
      this.blacks[s + 1] = state.blacks;
    }
    this.end = state;
  }

  private fresh(): BuildState {
    const black = fixedBlack(this.open);
    return {
      places: this.open.themeEntries.map(() => null),
      black,
      blacks: black.reduce((a, b) => a + b, 0),
      arrangements: 0,
      patterns: 0,
      gaveUp: [0, 0, 0, 0, 0],
      skipped: 0,
    };
  }

  stepAt(step: number): BuildStep {
    return this.told[step]!;
  }

  apply(state: BuildState, step: number): void {
    const { code, entry, added, removed, reason } = this.told[step]!;
    switch (code) {
      case BuildCode.Restart:
        state.places.fill(null);
        state.black.set(fixedBlack(this.open));
        state.blacks = state.black.reduce((a, b) => a + b, 0);
        return;
      case BuildCode.Place:
        state.places[entry] = this.placed[step]!;
        if (state.places.every((place) => place !== null)) state.arrangements++;
        return;
      case BuildCode.TakeBack:
        state.places[entry] = null;
        return;
      case BuildCode.Squares:
        for (const q of added) state.black[q] = 1;
        for (const q of removed) state.black[q] = 0;
        state.blacks += added.length - removed.length;
        return;
      case BuildCode.Trying:
        state.patterns++;
        return;
      case BuildCode.GaveUp:
        state.gaveUp[reason]!++;
        return;
      case BuildCode.Skipped:
        state.skipped += this.skips.get(step)!;
    }
  }

  stateAfter(steps: number): BuildState {
    const near = Math.min(this.kept.length - 1, Math.floor(steps / APART));
    if (near < 0) return this.fresh();
    const state = copy(this.kept[near]!);
    for (let s = near * APART; s < steps; s++) this.apply(state, s);
    return state;
  }

  copy(state: BuildState): BuildState {
    return copy(state);
  }

  /** The squares of a theme entry in this place. */
  squaresOf(
    entry: number,
    { square, dir }: { square: number; dir: Place["dir"] },
  ): number[] {
    const step = dir === "across" ? 1 : this.open.size;
    return Array.from(
      this.open.themeEntries[entry]!,
      (_, k) => square + k * step,
    );
  }

  /** The squares of whatever entry starts here, among the black squares of this state. */
  entryFrom(
    { black }: BuildState,
    square: number,
    dir: Place["dir"],
  ): number[] {
    const { size } = this.open;
    const out: number[] = [];
    for (let q = square; q < size * size && black[q] === 0;) {
      out.push(q);
      if (dir === "across" && q % size === size - 1) break;
      q += dir === "across" ? 1 : size;
    }
    return out;
  }
}
