// A finished trace, read so that any step of it can be stood at: the state before a step and after
// it, what the search had decided by then, and one entry followed from start to end. Everything
// here comes from the records. No page and no clock.
import {
  nextRecord,
  TraceCode,
  type TraceChunk,
  type TraceOpen,
} from "./trace";

/** A word put in or ruled out, over the ones decided before it. The newest is undone first. */
export interface Decision {
  readonly slot: number;
  /** By its place in the trace's words. */
  readonly word: number;
  /** Ruled out, not put in. */
  readonly out: boolean;
  readonly under: Decision | null;
}

/** An entry the search chose, over the ones it chose before. */
export interface Held {
  readonly slot: number;
  /** Its word, or -1 while none is in. */
  readonly word: number;
  /** The step its word went in at. */
  readonly since: number;
  /** Every other word failed, so nobody chose this one. */
  readonly forced: boolean;
  /** The steps that tried a word there, newest first, and how many. */
  readonly tries: Try | null;
  readonly tried: number;
  /** What was decided before its word. */
  readonly before: Decision | null;
  readonly under: Held | null;
}
export interface Try {
  readonly step: number;
  readonly under: Try | null;
}

/** How the search stood between two steps. */
export interface TraceState {
  /** Words left by slot, and the word where there is one. */
  readonly counts: Int32Array;
  readonly only: Int32Array;
  /** How often words ran out where this slot crosses another, and at each square. */
  readonly fails: Int32Array;
  readonly failsAt: Int32Array;
  decided: Decision | null;
  held: Held | null;
  /** Slots down to one word. */
  filled: number;
  /** Words tried, and times it started over. */
  tried: number;
  restarts: number;
}

export interface TraceStep {
  readonly code: number;
  readonly slot: number;
  readonly word: number;
  /** Words that fitted, when a slot was chosen. */
  readonly count: number;
  readonly dead: number;
  readonly via: number;
  readonly square: number;
  /** For an end: 0 filled, 1 can't be filled, 2 out of time. */
  readonly status: number;
}

/** A word for as long as it was in, from the step that put it there to the one that took it out. */
export interface Stay {
  readonly slot: number;
  readonly word: number;
  readonly from: number;
  to: number;
  /** How many words chosen before it were in. */
  readonly row: number;
  /** Until the end. */
  stays: boolean;
}

/** One slot through a whole run. */
export interface SlotHistory {
  readonly slot: number;
  /** Words left after each number of steps, from none. */
  readonly counts: Int32Array;
  /** The steps that were about it. */
  readonly about: readonly number[];
  /** Words tried there, and how often it was left with none. */
  readonly tried: number;
  readonly emptied: number;
}

/** How many steps lie between two states that are kept. */
const APART = 128;

const changesIn = (ev: Int32Array, i: number): [from: number, k: number] => {
  switch (ev[i]) {
    case TraceCode.Try:
    case TraceCode.Undo:
    case TraceCode.Refute:
      return [i + 4, ev[i + 3]!];
    case TraceCode.Restart:
      return [i + 3, ev[i + 2]!];
  }
  return [i, 0];
};

export const copyState = (s: TraceState): TraceState => ({
  ...s,
  counts: s.counts.slice(),
  only: s.only.slice(),
  fails: s.fails.slice(),
  failsAt: s.failsAt.slice(),
});

export class TraceHistory {
  readonly open: TraceOpen;
  readonly words: readonly string[];
  readonly steps: number;
  /** Every word that was chosen, and how long it was in. */
  readonly stays: readonly Stay[];
  /** The most of them in at once. */
  readonly deepest: number;
  /** How it stood after the last step, and the most slots that were ever down to one word. */
  readonly end: TraceState;
  best = 0;
  /** The steps after which one word was left because the others had failed. */
  readonly forced: ReadonlySet<number>;
  private readonly ev: Int32Array;
  private readonly at: Int32Array;
  private readonly kept: TraceState[] = [];
  /** By square: its across slot and the letter's place in it, then its down slot and the same. */
  private readonly through: Int32Array;

  /** `chunks`: a whole trace, its opening in the first. */
  constructor(chunks: readonly TraceChunk[]) {
    this.open = chunks[0]!.open!;
    this.words = chunks.flatMap(({ words }) => words);
    const all = new Int32Array(
      chunks.reduce((n, { records }) => n + records.length, 0),
    );
    let to = 0;
    for (const { records } of chunks) {
      all.set(records, to);
      to += records.length;
    }
    this.ev = all;
    const at: number[] = [];
    for (let i = 0; i < all.length; i = nextRecord(all, i)) at.push(i);
    this.at = Int32Array.from(at);
    this.steps = at.length;
    this.through = new Int32Array(this.open.rows * this.open.cols * 4).fill(-1);
    this.open.slots.forEach(({ dir, squares, offsets }, slot) => {
      const o = dir === "across" ? 0 : 2;
      squares.forEach((q, k) => {
        this.through[q * 4 + o] = slot;
        this.through[q * 4 + o + 1] = offsets[k]!;
      });
    });
    const stays: Stay[] = [];
    const forced = new Set<number>();
    this.end = this.walk(stays, forced);
    this.stays = stays;
    this.forced = forced;
    this.deepest = stays.reduce((most, { row }) => Math.max(most, row + 1), 1);
  }

  private fresh(): TraceState {
    const { rows, cols, counts, only } = this.open;
    return {
      counts: Int32Array.from(counts),
      only: Int32Array.from(only),
      fails: new Int32Array(counts.length),
      failsAt: new Int32Array(rows * cols),
      decided: null,
      held: null,
      filled: counts.filter((n) => n === 1).length,
      tried: 0,
      restarts: 0,
    };
  }

  private walk(stays: Stay[], forced: Set<number>): TraceState {
    const state = this.fresh();
    let open: (Stay | null)[] = [];
    for (let step = 0; step < this.steps; step++) {
      if (step % APART === 0) this.kept.push(copyState(state));
      this.apply(state, step);
      this.best = Math.max(this.best, state.filled);
      const code = this.codeAt(step);
      if (code === TraceCode.Pick || code === TraceCode.Dead) continue;
      if (state.held?.forced === true && state.held.since === step)
        forced.add(step);
      const held: Held[] = [];
      for (let h = state.held; h !== null; h = h.under) held.push(h);
      held.reverse();
      const now = held.map(({ slot, word, since }, row): Stay | null => {
        if (word < 0) return null;
        const was = open[row];
        if (was != null && was.from === since && was.slot === slot) return was;
        const stay = {
          slot,
          word,
          from: since,
          to: this.steps,
          row,
          stays: false,
        };
        stays.push(stay);
        return stay;
      });
      open.forEach((was, row) => {
        if (was !== null && now[row] !== was) was.to = step;
      });
      open = now;
    }
    for (const stay of open) if (stay !== null) stay.stays = true;
    return state;
  }

  codeAt(step: number): number {
    return this.ev[this.at[step]!]!;
  }

  stepAt(step: number): TraceStep {
    const { ev } = this;
    const i = this.at[step]!;
    const code = ev[i]!;
    const none = {
      code,
      slot: -1,
      word: -1,
      count: 0,
      dead: -1,
      via: -1,
      square: -1,
      status: -1,
    };
    switch (code) {
      case TraceCode.End:
        return { ...none, status: ev[i + 1]! };
      case TraceCode.Restart:
        return none;
      case TraceCode.Pick:
        return { ...none, slot: ev[i + 1]!, count: ev[i + 2]! };
    }
    const slot = ev[i + 1]!;
    if (code === TraceCode.Spent) {
      const [dead, via, square] = ev.subarray(i + 2, i + 5);
      return { ...none, slot, dead: dead!, via: via!, square: square! };
    }
    const word = ev[i + 2]!;
    if (code !== TraceCode.Dead) return { ...none, slot, word };
    const [dead, via, square] = ev.subarray(i + 3, i + 6);
    return { ...none, slot, word, dead: dead!, via: via!, square: square! };
  }

  /** The slots a step changed. */
  changedAt(step: number): number[] {
    const [from, k] = changesIn(this.ev, this.at[step]!);
    return Array.from({ length: k }, (_, q) => this.ev[from + q * 3]!);
  }

  /** Take a state one step on. */
  apply(state: TraceState, step: number): void {
    const { ev } = this;
    const i = this.at[step]!;
    const [from, k] = changesIn(ev, i);
    for (let q = from; q < from + k * 3; q += 3) {
      const slot = ev[q]!;
      const n = ev[q + 1]!;
      state.filled += Number(n === 1) - Number(state.counts[slot] === 1);
      state.counts[slot] = n;
      state.only[slot] = ev[q + 2]!;
    }
    const { code, slot, word, dead, via, square } = this.stepAt(step);
    if (square >= 0) {
      state.failsAt[square]!++;
      if (dead >= 0) state.fails[dead]!++;
      if (via >= 0) state.fails[via]!++;
    }
    /** The slot's own place, without the words that followed from it. */
    const own = (): Held | null => {
      let held = state.held;
      while (held !== null && (held.forced || held.slot !== slot))
        held = held.under;
      return held;
    };
    const top = state.held;
    switch (code) {
      case TraceCode.Pick:
        state.held = {
          slot,
          word: -1,
          since: step,
          forced: false,
          tries: null,
          tried: 0,
          before: state.decided,
          under: top,
        };
        return;
      case TraceCode.Try:
      case TraceCode.Dead: {
        state.tried++;
        const goesIn = code === TraceCode.Try;
        state.held = {
          ...top!,
          ...(goesIn && { word, since: step }),
          tries: { step, under: top!.tries },
          tried: top!.tried + 1,
          before: state.decided,
        };
        if (goesIn)
          state.decided = { slot, word, out: false, under: state.decided };
        return;
      }
      case TraceCode.Undo: {
        const held = own()!;
        state.decided = held.before;
        state.held = { ...held, word: -1 };
        return;
      }
      case TraceCode.Refute: {
        state.decided = { slot, word, out: true, under: state.decided };
        if (state.counts[slot] !== 1) return;
        state.held = {
          ...own()!,
          forced: true,
          word: state.only[slot]!,
          since: step,
        };
        return;
      }
      case TraceCode.Spent:
        state.held = own()?.under ?? null;
        return;
      case TraceCode.Restart:
        state.decided = state.held = null;
        state.restarts++;
    }
  }

  /** How the search stood after this many steps. */
  stateAfter(steps: number): TraceState {
    const near = Math.min(this.kept.length - 1, Math.floor(steps / APART));
    if (near < 0) return this.fresh();
    const state = copyState(this.kept[near]!);
    for (let s = near * APART; s < steps; s++) this.apply(state, s);
    return state;
  }

  /** The slots through a square: across, then down. -1 where there is none. */
  slotsAt(square: number): readonly [number, number] {
    return [this.through[square * 4]!, this.through[square * 4 + 2]!];
  }

  /** The slot that crosses this one at each of its squares, or -1. */
  crossings(slot: number): number[] {
    const { dir, squares } = this.open.slots[slot]!;
    return squares.map((q) => this.slotsAt(q)[dir === "across" ? 1 : 0]);
  }

  /** The letter a square holds in this state, or "" while it is open. */
  letterAt({ only }: TraceState, square: number): string {
    for (const o of [0, 2]) {
      const slot = this.through[square * 4 + o]!;
      if (slot >= 0 && only[slot]! >= 0)
        return this.words[only[slot]!]![this.through[square * 4 + o + 1]!]!;
    }
    return "";
  }

  /** One slot from start to end. */
  follow(slot: number): SlotHistory {
    const { ev } = this;
    const counts = new Int32Array(this.steps + 1);
    const about: number[] = [];
    let n = (counts[0] = this.open.counts[slot]!);
    let tried = 0;
    let emptied = 0;
    for (let s = 0; s < this.steps; s++) {
      const [from, k] = changesIn(ev, this.at[s]!);
      for (let q = from; q < from + k * 3; q += 3)
        if (ev[q] === slot) n = ev[q + 1]!;
      counts[s + 1] = n;
      const step = this.stepAt(s);
      const { code } = step;
      const own = step.slot === slot;
      const dead = code === TraceCode.Dead && step.dead === slot;
      if (own && (code === TraceCode.Try || code === TraceCode.Dead)) tried++;
      if (dead) emptied++;
      const says = code !== TraceCode.Refute || this.forced.has(s);
      if ((own && says) || dead) about.push(s);
    }
    return { slot, counts, about, tried, emptied };
  }
}
