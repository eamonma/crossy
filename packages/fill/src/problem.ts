// The words that still fit each slot, and what follows when one of them changes: arc consistency
// over letter crossings (AC-3 on bitsets), plus "no word twice".
//
// `propagate` works on `dom` in place and records what it changed on a trail, so a caller tries
// something with `mark = trail.length`, a `save` and a `propagate`, and takes it back with `undo`.
import { countBits, firstBit, hasBit } from "./bits";
import type { Crossing } from "./grid";
import { indexOf, type Lexicon, type WordTable } from "./lexicon";

const A = 65;

/** What the solver needs of a slot. The chooser makes these before a pattern is complete. */
export interface SolverSlot {
  id: number;
  L: number;
  cross: Pick<Crossing, "p" | "t" | "q" | "square">[];
}

/** A slot left with no words. */
export interface Failure {
  slot: number;
  /** The slot whose change did it, or -1 when it never had a word. */
  via: number;
  /** The square they share, or -1. */
  square: number;
  /** The other slot has taken its only word. */
  repeated: boolean;
}

/** Hears what a change does as it is carried out, and may keep it to some slots. */
export interface Watch {
  /** 1 for each slot the change may reach. */
  readonly through: Uint8Array;
  /** `to` is losing words to `from`. */
  cut(from: number, to: number): void;
}

export interface ProblemOptions {
  minScore: number;
  excluded?: Iterable<string>;
  /** Use crude words too. */
  crude?: boolean;
  /**
   * Which entries that are already whole stand whatever their score and even when excluded.
   * "whole" (the default) is every one: the maker put them there.
   */
  standing?: "whole" | ReadonlySet<string>;
}

export class Problem {
  readonly slots: SolverSlot[];
  readonly lex: Lexicon;
  readonly dom: Uint32Array[] = [];
  /** Failures by slot, plus one. The search takes slots that keep failing first. */
  readonly weight: Float64Array;
  /** 1 where a slot was whole before the search. */
  readonly whole: Uint8Array;
  /** A slot whose length no word has, or -1. */
  readonly noLength: number;

  // The trail, in step: slot, its words before, and their count.
  readonly trailSlot: number[] = [];
  private readonly trailDom: Uint32Array[] = [];
  private readonly trailCount: number[] = [];
  /** Counts, or -1 when not worked out since the last change. */
  private readonly counts: number[] = [];
  private readonly maskOut = new Int32Array(64);

  private constructor(lex: Lexicon, slots: SolverSlot[], room: number) {
    this.lex = lex;
    this.slots = slots;
    this.weight = new Float64Array(room).fill(1);
    this.whole = new Uint8Array(room);
    this.noLength = slots.findIndex((s) => !lex.tables.get(s.L));
  }

  /**
   * A problem over a grid's slots. A whole entry that stands is taken as a word even when the
   * list lacks it.
   */
  static of(
    slots: (SolverSlot & { letters: string })[],
    lexicon: Lexicon,
    options: ProblemOptions,
  ): Problem {
    const standing = options.standing ?? "whole";
    const stands = (s: { letters: string }) =>
      !s.letters.includes(".") &&
      (standing === "whole" || standing.has(s.letters));
    const lex = lexicon.withWords(
      slots.filter(stands).map((s) => s.letters),
      0,
    );
    const P = new Problem(lex, slots, slots.length);
    const excluded = [...(options.excluded ?? [])];
    slots.forEach((s, i) => {
      const t = lex.tables.get(s.L);
      if (!t) {
        P.pushDomain(new Uint32Array(0));
        return;
      }
      if (stands(s)) {
        const only = new Uint32Array(t.nw);
        const id = indexOf(t, s.letters);
        only[id >>> 5] = 1 << (id & 31);
        P.pushDomain(only);
        P.whole[i] = 1;
        return;
      }
      const d = t.all.slice();
      if (!options.crude) t.crude.forEach((set, k) => (d[k]! &= ~set));
      // Words are best score first, so a minimum score keeps the front of the table.
      for (let id = t.n - 1; id >= 0 && t.scores[id]! < options.minScore; id--)
        d[id >>> 5]! &= ~(1 << (id & 31));
      narrow(d, t, s.letters);
      for (const w of excluded) {
        if (w.length !== s.L) continue;
        const id = indexOf(t, w);
        if (id >= 0) d[id >>> 5]! &= ~(1 << (id & 31));
      }
      P.pushDomain(d);
    });
    return P;
  }

  /** An empty problem that slots are added to as a pattern takes shape (pattern.ts). */
  static growing(lex: Lexicon, room: number): Problem {
    return new Problem(lex, [], room);
  }

  pushDomain(d: Uint32Array): void {
    this.dom.push(d);
    this.counts.push(-1);
  }

  popDomain(): void {
    this.dom.pop();
    this.counts.pop();
  }

  table(i: number): WordTable {
    return this.lex.tables.get(this.slots[i]!.L)!;
  }

  count(i: number): number {
    let n = this.counts[i]!;
    if (n < 0) this.counts[i] = n = countBits(this.dom[i]!);
    return n;
  }

  first(i: number): number {
    return firstBit(this.dom[i]!);
  }

  get mark(): number {
    return this.trailSlot.length;
  }

  /** Keep slot i's words on the trail before changing them. */
  save(i: number): void {
    this.trailSlot.push(i);
    this.trailDom.push(this.dom[i]!.slice());
    this.trailCount.push(this.count(i));
  }

  undo(mark: number): void {
    while (this.trailSlot.length > mark) {
      const i = this.trailSlot.pop()!;
      this.dom[i] = this.trailDom.pop()!;
      this.counts[i] = this.trailCount.pop()!;
    }
  }

  /** Slot i may only be this word. The caller propagates. */
  set(i: number, word: number): void {
    this.save(i);
    const d = this.dom[i]!;
    d.fill(0);
    d[word >>> 5] = 1 << (word & 31);
    this.counts[i] = 1;
  }

  /** Slot i may not be this word. The caller propagates. */
  strike(i: number, word: number): void {
    this.save(i);
    this.dom[i]![word >>> 5]! &= ~(1 << (word & 31));
    this.counts[i] = -1;
  }

  /**
   * The letters each position of slot i can still take, A as bit 0. The array is reused by the
   * next call. Small sets are walked a word at a time, large ones tested a letter at a time.
   */
  masks(i: number, of: Uint32Array = this.dom[i]!): Int32Array {
    const t = this.table(i);
    const L = t.L;
    const m = L > 64 ? new Int32Array(L) : this.maskOut;
    for (let p = 0; p < L; p++) m[p] = 0;
    const n = of === this.dom[i] ? this.count(i) : countBits(of);
    if (n * L < (26 * of.length * L) / 4) {
      const lt = t.letters;
      for (let k = 0; k < of.length; k++) {
        let x = of[k]!;
        while (x) {
          const b = x & -x;
          x ^= b;
          const at = ((k << 5) + (31 - Math.clz32(b))) * L;
          for (let p = 0; p < L; p++) m[p]! |= 1 << lt[at + p]!;
        }
      }
      return m;
    }
    for (let p = 0; p < L; p++) {
      let mm = 0;
      for (let l = 0; l < 26; l++) {
        const at = (p * 26 + l) * t.nw;
        for (let k = 0; k < of.length; k++)
          if (of[k]! & t.bits[at + k]!) {
            mm |= 1 << l;
            break;
          }
      }
      m[p] = mm;
    }
    return m;
  }

  /** Keep only the words of slot j with a letter of mask m at q. True when that dropped any. */
  private restrict(j: number, q: number, m: number): boolean {
    const t = this.table(j);
    const d = this.dom[j]!;
    if (this.count(j) < 2 * d.length) {
      const lt = t.letters;
      let drop: number[] | null = null;
      for (let k = 0; k < d.length; k++) {
        let x = d[k]!;
        while (x) {
          const b = x & -x;
          x ^= b;
          const id = (k << 5) + (31 - Math.clz32(b));
          if (!(m & (1 << lt[id * t.L + q]!))) (drop ??= []).push(id);
        }
      }
      if (!drop) return false;
      this.save(j);
      for (const id of drop) d[id >>> 5]! &= ~(1 << (id & 31));
      this.counts[j]! -= drop.length;
      return true;
    }
    const keep = new Uint32Array(d.length);
    for (let l = 0; l < 26; l++)
      if (m & (1 << l)) {
        const at = (q * 26 + l) * t.nw;
        for (let k = 0; k < keep.length; k++) keep[k]! |= t.bits[at + k]!;
      }
    let changed = false;
    for (let k = 0; k < d.length; k++)
      if (d[k]! & ~keep[k]!) {
        changed = true;
        break;
      }
    if (!changed) return false;
    this.save(j);
    for (let k = 0; k < d.length; k++) d[k]! &= keep[k]!;
    this.counts[j] = -1;
    return true;
  }

  /** Carry changes out from these slots until nothing more follows. Null when every slot keeps a word. */
  propagate(from: number[], watch?: Watch): Failure | null {
    const slots = this.slots;
    const queued = new Uint8Array(slots.length);
    const queue = from.slice();
    for (const i of queue) queued[i] = 1;
    for (let head = 0; head < queue.length; head++) {
      const i = queue[head]!;
      queued[i] = 0;
      const s = slots[i]!;
      const n = this.count(i);
      if (n === 0) return { slot: i, via: -1, square: -1, repeated: false };
      if (n === 1) {
        // Its word is taken: no other slot of the length may use it.
        const w = this.first(i);
        for (let o = 0; o < slots.length; o++) {
          if (o === i || slots[o]!.L !== s.L) continue;
          if (!hasBit(this.dom[o]!, w)) continue;
          if (watch?.through[o] === 0) continue;
          watch?.cut(i, o);
          if (this.count(o) === 1)
            return { slot: o, via: i, square: -1, repeated: true };
          this.strike(o, w);
          if (!queued[o]) {
            queued[o] = 1;
            queue.push(o);
          }
        }
      }
      const ms = this.masks(i);
      for (const x of s.cross) {
        if (watch?.through[x.t] === 0) continue;
        if (!this.restrict(x.t, x.q, ms[x.p]!)) continue;
        watch?.cut(i, x.t);
        if (this.count(x.t) === 0) {
          this.weight[x.t]! += 1;
          this.weight[i]! += 1;
          return { slot: x.t, via: i, square: x.square, repeated: false };
        }
        if (!queued[x.t]) {
          queued[x.t] = 1;
          queue.push(x.t);
        }
      }
    }
    return null;
  }

  /** Bring every slot into step. Null, or the slot left with no words. */
  init(): Failure | null {
    if (this.noLength >= 0)
      return { slot: this.noLength, via: -1, square: -1, repeated: false };
    return this.propagate(this.slots.map((s) => s.id));
  }

  /** Right after a failure at a crossing: the words the failed slot had before its last cut. */
  lastCut(slot: number): Uint32Array | null {
    const top = this.trailSlot.length - 1;
    return top >= 0 && this.trailSlot[top] === slot
      ? this.trailDom[top]!
      : null;
  }
}

/** Keep the words that carry these letters ("." is open). */
export function narrow(d: Uint32Array, t: WordTable, letters: string): void {
  for (let p = 0; p < letters.length; p++) {
    if (letters[p] === ".") continue;
    const at = (p * 26 + letters.charCodeAt(p) - A) * t.nw;
    for (let k = 0; k < d.length; k++) d[k]! &= t.bits[at + k]!;
  }
}
