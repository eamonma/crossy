// The search for a fill. Take the hardest slot (fewest words that fit, weighted by where it has
// failed before), try its best-scored words first with a small seeded shuffle, carry each choice
// out to its crossings, and rule a word out when it leads nowhere. After a run of failures start
// again and keep the weights. The limit grows each time, so the search is complete: "none" means
// no fill exists with these words.
//
// It keeps its own stack, so it can stop between any two steps and go on later.
import { isWhole, type Grid } from "./grid";
import { wordAt } from "./lexicon";
import type { Failure, Problem } from "./problem";
import { mulberry } from "./random";
import { RecordBuffer, TraceCode, type TraceOpen } from "./trace";

const FIRST_LIMIT = 200;
const WORDS_AT_ONCE = 64;

export type SearchStatus = "running" | "filled" | "none" | "outOfTime";

export interface SearchOptions {
  seed: number;
  /** How far apart two scores may be and still swap places. */
  jitter?: number;
  /** Write the trace. It changes nothing the search decides. */
  trace?: boolean;
  /** Only these slots need a word. The others must still be able to take one. */
  only?: ReadonlySet<number>;
  /** Stop with "outOfTime" once this is true. Asked every 16 choices. */
  expired?: () => boolean;
}

interface Frame {
  slot: number;
  words: number[];
  next: number;
  word: number;
  mark: number;
  shadow: number;
  /** The word held after carrying it out, so there is something to take back. */
  live: boolean;
}

export class Search {
  status: SearchStatus = "running";
  nodes = 0;
  restarts = 0;
  /** Slots down to one word, now and at best, among those that need one. */
  settled = 0;
  best = -1;
  /** Word by slot at the best moment, -1 where open. */
  bestWords: Int32Array | null = null;
  readonly span: number;

  private readonly stack: Frame[] = [];
  private phase: "descend" | "try" | "back" | "fail" = "descend";
  private readonly base: number;
  private backtracks = 0;
  private limit = FIRST_LIMIT;
  private rand: () => number;
  private readonly jitter: number;
  private readonly only: Uint8Array | null;
  private why: Failure | null = null;

  // ---- the trace. `counts` and `words` shadow the problem at points where it is settled.
  private records: RecordBuffer | null;
  private fresh: string[] = [];
  private readonly refs = new Map<number, number>();
  private readonly shadowCount: Int32Array;
  private readonly shadowWord: Int32Array;
  private readonly shadowTrail: number[] = [];
  private readonly stamp: Int32Array;
  private stamps = 0;

  /** `problem` must have been brought into step (`init`) already. */
  constructor(
    readonly problem: Problem,
    private readonly options: SearchOptions,
  ) {
    const S = problem.slots.length;
    this.rand = mulberry(options.seed);
    this.jitter = options.jitter ?? 6;
    this.base = problem.mark;
    this.only = options.only ? new Uint8Array(S) : null;
    if (this.only) for (const i of options.only!) this.only[i] = 1;
    this.span = options.only?.size ?? S;
    this.records = options.trace ? new RecordBuffer(4096) : null;
    this.shadowCount = new Int32Array(this.records ? S : 0);
    this.shadowWord = new Int32Array(this.records ? S : 0).fill(-1);
    this.stamp = new Int32Array(this.records ? S : 0);
    for (let i = 0; i < S; i++) {
      const n = problem.count(i);
      if (n === 1 && this.needed(i)) this.settled++;
      if (!this.records) continue;
      this.shadowCount[i] = n;
      if (n === 1) this.shadowWord[i] = this.ref(i, problem.first(i));
    }
  }

  private needed(i: number): boolean {
    return !this.only || this.only[i] === 1;
  }

  /** How a trace of this search opens. Read it before the first `run`; the words it points at
   * come with the first `take`. */
  opening(grid: Grid): TraceOpen {
    return {
      rows: grid.rows,
      cols: grid.cols,
      slots: grid.slots.map((s) => ({
        dir: s.dir,
        squares: s.squares,
        offsets: s.offsets,
        whole: isWhole(s),
      })),
      counts: Array.from(this.shadowCount),
      only: Array.from(this.shadowWord),
    };
  }

  /** The records and new words since the last call. */
  take(): { records: Int32Array; words: string[] } {
    const words = this.fresh;
    this.fresh = [];
    return { records: this.records?.take() ?? new Int32Array(0), words };
  }

  /** Numbers waiting to be taken. */
  get traceLength(): number {
    return this.records?.length ?? 0;
  }

  /** Stop writing the trace, and drop what is waiting. */
  dropTrace(): void {
    this.records = null;
  }

  private ref(slot: number, word: number): number {
    const t = this.problem.table(slot);
    const key = t.L * 1048576 + word;
    let r = this.refs.get(key);
    if (r === undefined) {
      this.refs.set(key, (r = this.refs.size));
      this.fresh.push(wordAt(t, word));
    }
    return r;
  }

  /** Write a record of a word and the slots it changed since `mark`. */
  private wrote(code: number, f: Frame, change: () => number): void {
    const r = this.records;
    if (!r) return;
    const word = this.ref(f.slot, f.word);
    const at = r.claim(4);
    const k = change();
    r.data[at] = code;
    r.data[at + 1] = f.slot;
    r.data[at + 2] = word;
    r.data[at + 3] = k;
  }

  private forward(mark: number): number {
    const P = this.problem;
    const st = ++this.stamps;
    let k = 0;
    for (let q = mark; q < P.trailSlot.length; q++) {
      const j = P.trailSlot[q]!;
      if (this.stamp[j] === st) continue;
      this.stamp[j] = st;
      const n = P.count(j);
      if (n === this.shadowCount[j]) continue;
      this.shadowTrail.push(j, this.shadowCount[j]!, this.shadowWord[j]!);
      this.shadowCount[j] = n;
      this.shadowWord[j] = n === 1 ? this.ref(j, P.first(j)) : -1;
      this.records!.push(j, n, this.shadowWord[j]!);
      k++;
    }
    return k;
  }

  private backward(mark: number): number {
    const st = ++this.stamps;
    const touched: number[] = [];
    while (this.shadowTrail.length > mark) {
      const w = this.shadowTrail.pop()!;
      const n = this.shadowTrail.pop()!;
      const j = this.shadowTrail.pop()!;
      this.shadowCount[j] = n;
      this.shadowWord[j] = w;
      if (this.stamp[j] !== st) {
        this.stamp[j] = st;
        touched.push(j);
      }
    }
    for (const j of touched)
      this.records!.push(j, this.shadowCount[j]!, this.shadowWord[j]!);
    return touched.length;
  }

  // ---- the search

  private pick(): number {
    const P = this.problem;
    const S = P.slots.length;
    let best = -1;
    let bestV = Infinity;
    let settled = 0;
    for (let i = 0; i < S; i++) {
      const n = P.count(i);
      if (n <= 1) {
        if (this.needed(i)) settled++;
        continue;
      }
      if (!this.needed(i)) continue;
      const v = n / P.weight[i]!;
      if (v < bestV || (v === bestV && P.slots[i]!.L > P.slots[best]!.L)) {
        best = i;
        bestV = v;
      }
    }
    this.settled = settled;
    if (settled > this.best) {
      this.best = settled;
      this.bestWords = this.wordsNow();
    }
    return best;
  }

  private wordsNow(): Int32Array {
    const P = this.problem;
    const out = new Int32Array(P.slots.length);
    for (let i = 0; i < out.length; i++)
      out[i] = P.count(i) === 1 ? P.first(i) : -1;
    return out;
  }

  private candidates(i: number): number[] {
    const d = this.problem.dom[i]!;
    const scores = this.problem.table(i).scores;
    const ids: number[] = [];
    for (let k = 0; k < d.length && ids.length < WORDS_AT_ONCE; k++) {
      let m = d[k]!;
      while (m && ids.length < WORDS_AT_ONCE) {
        const b = m & -m;
        ids.push((k << 5) + (31 - Math.clz32(b)));
        m ^= b;
      }
    }
    if (this.jitter <= 0) return ids;
    const keyed = ids.map(
      (id) => [id, scores[id]! + this.rand() * this.jitter] as const,
    );
    keyed.sort((a, b) => b[1] - a[1]);
    return keyed.map((x) => x[0]);
  }

  /** Go on until the search ends or `pause` is true. It is asked after every step. */
  run(pause: () => boolean = () => false): SearchStatus {
    while (this.status === "running") {
      this.step();
      if (pause()) break;
    }
    return this.status;
  }

  private step(): void {
    const P = this.problem;
    const r = this.records;
    if (this.phase === "descend") {
      this.nodes++;
      if (
        this.options.expired &&
        (this.nodes & 15) === 0 &&
        this.options.expired()
      )
        return this.expire();
      const i = this.pick();
      if (i < 0) return this.end("filled", 0);
      this.stack.push({
        slot: i,
        words: this.candidates(i),
        next: 0,
        word: -1,
        mark: 0,
        shadow: 0,
        live: false,
      });
      r?.push(TraceCode.Pick, i, P.count(i), this.stack.length);
      this.phase = "try";
      return;
    }
    if (this.phase === "fail") {
      // No word is left for the top slot: the word its caller chose has failed.
      const f = this.stack.pop()!;
      const y = this.why;
      r?.push(
        TraceCode.Spent,
        f.slot,
        y?.slot ?? -1,
        y?.via ?? -1,
        y?.square ?? -1,
      );
      this.why = null;
      if (!this.stack.length) {
        P.undo(this.base);
        return this.end("none", 1);
      }
      this.phase = "back";
      return;
    }
    const f = this.stack[this.stack.length - 1]!;
    if (this.phase === "try") {
      if (f.next >= f.words.length) {
        f.words = this.candidates(f.slot);
        f.next = 0;
        if (!f.words.length) {
          this.phase = "fail";
          return;
        }
      }
      f.word = f.words[f.next++]!;
      f.mark = P.mark;
      f.shadow = this.shadowTrail.length;
      P.set(f.slot, f.word);
      const bad = P.propagate([f.slot]);
      f.live = !bad;
      if (!bad) this.wrote(TraceCode.Try, f, () => this.forward(f.mark));
      else
        r?.push(
          TraceCode.Dead,
          f.slot,
          this.ref(f.slot, f.word),
          bad.slot,
          bad.via,
          bad.square,
        );
      this.phase = bad ? "back" : "descend";
      return;
    }
    // "back": the word in the top frame did not work out.
    P.undo(f.mark);
    if (f.live) this.wrote(TraceCode.Undo, f, () => this.backward(f.shadow));
    if (++this.backtracks > this.limit) return this.restart();
    P.strike(f.slot, f.word);
    this.why = P.propagate([f.slot]);
    if (this.why) {
      this.phase = "fail";
      return;
    }
    this.wrote(TraceCode.Refute, f, () => this.forward(f.mark));
    if (P.count(f.slot) <= 1) {
      this.stack.pop();
      this.phase = "descend";
    } else this.phase = "try";
  }

  private restart(): void {
    this.problem.undo(this.base);
    this.stack.length = 0;
    this.restarts++;
    this.backtracks = 0;
    this.limit = Math.ceil(this.limit * 1.5);
    this.rand = mulberry(this.options.seed * 7919 + this.restarts);
    this.phase = "descend";
    const r = this.records;
    if (!r) return;
    const at = r.claim(3);
    const k = this.backward(0);
    r.data[at] = TraceCode.Restart;
    r.data[at + 1] = this.restarts;
    r.data[at + 2] = k;
  }

  private end(status: SearchStatus, code: number): void {
    this.status = status;
    this.records?.push(TraceCode.End, code);
  }

  /** Stop for want of time. `resume` goes on from the same place. */
  expire(): void {
    if (this.status === "running") this.end("outOfTime", 2);
  }

  resume(): void {
    if (this.status === "outOfTime") this.status = "running";
  }

  /** Slots by how often they were left with no words, most first. */
  hardest(k: number): number[] {
    const w = this.problem.weight;
    return this.problem.slots
      .map((s) => s.id)
      .filter((i) => w[i]! > 1)
      .sort((a, b) => w[b]! - w[a]!)
      .slice(0, k);
  }

  /** False between a word failing and its undoing, when the problem holds a half-made change that
   * the trace does not describe. */
  get betweenSteps(): boolean {
    return this.phase === "descend" || this.phase === "try";
  }

  /** Slots down to one word at this moment. */
  settledNow(): number {
    return this.wordsNow().filter((w) => w >= 0).length;
  }

  /** Word index by slot now, -1 where open. */
  words(): Int32Array {
    return this.wordsNow();
  }
}
