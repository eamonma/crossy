// A fill's trace, read as what happened to each letter: when it went in, when it came out, and which
// of its times in was the last. Read as the chunks come, so it serves a search under way, the end of
// one, and a replay. No page and no clock.
import { nextRecord, TraceCode, TracePlayer } from "../fill/players";
import type { TraceChunk } from "../contracts";

/** One record of the trace. */
export interface Step {
  readonly code: number;
  /** The entry it is about, by its place in `slots`, or -1. */
  readonly slot: number;
  /** The word that went in or came out, or "". */
  readonly word: string;
  /** How many words fitted, when an entry was chosen. */
  readonly count: number;
  /** The entry left with no words, and the entry whose word did it. */
  readonly dead: number;
  readonly via: number;
  readonly square: number;
  /** For the last step: 0 filled, 1 can't be filled, 2 out of time. */
  readonly status: number;
}

/** A square and its letter from this step on, "" when it was taken out. */
export type LetterChange = readonly [square: number, letter: string];

/** How much longer the search spent than an eye can follow, folded: a run of words that did not
 * last takes this much of the time a word that lasted does, and no more. */
const LONGEST_RUN = 2.4;

export class FillStory {
  private player: TracePlayer | null = null;
  private readonly records: Int32Array[] = [];
  /** By step: which chunk, and where in it. */
  private readonly chunkOf: number[] = [];
  private readonly offsetOf: number[] = [];
  /** By step: where its changes start in `changes`. One more than there are steps. */
  private readonly from: number[] = [0];
  /** Pairs: a square, and a letter's character code or 0. */
  private readonly changes: number[] = [];
  private shown = new Uint8Array(0);
  private settled = new Int32Array(0);
  private readonly slotsAt: number[][] = [];
  private numbered: Map<number, number> | null = null;
  private opening: LetterChange[] = [];

  get steps(): number {
    return this.offsetOf.length;
  }
  get rows(): number {
    return this.player?.open.rows ?? 0;
  }
  get cols(): number {
    return this.player?.open.cols ?? 0;
  }
  get slots(): TracePlayer["open"]["slots"] {
    return this.player?.open.slots ?? [];
  }
  /** Entries down to one word now, the most there ever were, and how many there are. */
  get filled(): number {
    return this.player?.settled ?? 0;
  }
  get best(): number {
    return this.player?.best ?? 0;
  }
  get restarts(): number {
    return this.player?.restarts ?? 0;
  }

  feed(chunk: TraceChunk): void {
    if (chunk.open !== undefined) {
      this.player = new TracePlayer(chunk.open);
      const squares = chunk.open.rows * chunk.open.cols;
      this.shown = new Uint8Array(squares);
      this.settled = new Int32Array(squares).fill(-1);
      // What the opening already holds is the puzzle's own, not a step.
      this.player.words.push(...chunk.words);
      for (let q = 0; q < squares; q++)
        this.shown[q] = codeOf(this.player.letterAt(q));
      this.opening = this.now();
    } else this.player?.words.push(...chunk.words);
    const { player } = this;
    if (player === null) return;
    const chunkIndex = this.records.push(chunk.records) - 1;
    for (let i = 0; i < chunk.records.length;) {
      const step = this.chunkOf.push(chunkIndex) - 1;
      this.offsetOf.push(i);
      const next = player.apply(chunk.records, i);
      for (const slot of slotsChanged(chunk.records, i))
        for (const q of player.open.slots[slot]!.squares) {
          const code = codeOf(player.letterAt(q));
          if (code === this.shown[q]) continue;
          this.shown[q] = code;
          this.settled[q] = step;
          this.changes.push(q, code);
        }
      this.from.push(this.changes.length);
      i = next;
    }
  }

  /** The letters there now, by square: the state after the last step read. */
  now(): LetterChange[] {
    const out: LetterChange[] = [];
    this.shown.forEach((code, q) => {
      if (code !== 0) out.push([q, String.fromCharCode(code)]);
    });
    return out;
  }

  /** The letters the grid held before the first step. */
  get before(): readonly LetterChange[] {
    return this.opening;
  }

  /** How many words fit an open square's harder entry now, or 0 when its letter is known. */
  wordsAt(square: number): number {
    if (this.player === null || this.shown[square] !== 0) return 0;
    const { counts } = this.player;
    return Math.min(...this.entriesAt(square).map((slot) => counts[slot]!));
  }
  /** How often a crossing at this square was left with no words. */
  failuresAt(square: number): number {
    return this.player?.failsAt[square] ?? 0;
  }

  /** An entry's number, counted as the grid counts them: from the squares where entries start. */
  numberOf(slot: number): number {
    return this.numbers.get(this.slots[slot]!.squares[0]!)!;
  }
  /** The grid's numbers, by square. */
  get numbers(): ReadonlyMap<number, number> {
    this.numbered ??= new Map(
      [...new Set(this.slots.map(({ squares }) => squares[0]!))]
        .sort((a, b) => a - b)
        .map((square, i) => [square, i + 1]),
    );
    return this.numbered;
  }

  /** What this step did to the letters. */
  changesAt(step: number): LetterChange[] {
    const out: LetterChange[] = [];
    for (let i = this.from[step]!; i < this.from[step + 1]!; i += 2) {
      const code = this.changes[i + 1]!;
      out.push([this.changes[i]!, code === 0 ? "" : String.fromCharCode(code)]);
    }
    return out;
  }

  stepAt(step: number): Step {
    const ev = this.records[this.chunkOf[step]!]!;
    const i = this.offsetOf[step]!;
    const code = ev[i]!;
    const none = {
      word: "",
      count: 0,
      dead: -1,
      via: -1,
      square: -1,
      status: -1,
    };
    const slot =
      code === TraceCode.End || code === TraceCode.Restart ? -1 : ev[i + 1]!;
    const word = this.player!.words[ev[i + 2]!] ?? "";
    switch (code) {
      case TraceCode.Pick:
        return { ...none, code, slot, count: ev[i + 2]! };
      case TraceCode.Try:
      case TraceCode.Undo:
      case TraceCode.Refute:
        return { ...none, code, slot, word };
      case TraceCode.Dead:
        return {
          ...none,
          code,
          slot,
          word,
          dead: ev[i + 3]!,
          via: ev[i + 4]!,
          square: ev[i + 5]!,
        };
      case TraceCode.Spent:
        return {
          ...none,
          code,
          slot,
          dead: ev[i + 2]!,
          via: ev[i + 3]!,
          square: ev[i + 4]!,
        };
    }
    return {
      ...none,
      code,
      slot,
      ...(code === TraceCode.End && { status: ev[i + 1]! }),
    };
  }

  /** The step at which a square took the letter it has now, or -1 when it has not changed. */
  settledAt(square: number): number {
    return this.settled[square] ?? -1;
  }

  /** The entries a square is in, by place in `slots`. */
  entriesAt(square: number): readonly number[] {
    if (this.slotsAt.length === 0)
      this.slots.forEach(({ squares }, slot) => {
        for (const q of squares) (this.slotsAt[q] ??= []).push(slot);
      });
    return this.slotsAt[square] ?? [];
  }

  /**
   * When to play each step from `from` to the last, in milliseconds, with `ms` for all of them.
   * Every step is played and none is out of order. The time goes to the steps whose letters lasted;
   * a run of words that were tried and taken out is quick however long it was.
   */
  schedule(from: number, ms: number): Float64Array {
    const count = Math.max(0, this.steps - from);
    const lasting = new Int32Array(count);
    for (const at of this.settled) if (at >= from) lasting[at - from]!++;
    const at = new Float64Array(count);
    let total = 0;
    let run = 0;
    const closeRun = (end: number) => {
      if (run === 0) return;
      const share = Math.min(LONGEST_RUN, 0.3 * Math.log2(1 + run)) / run;
      for (let i = end - run; i < end; i++) at[i] = total += share;
      run = 0;
    };
    for (let i = 0; i < count; i++) {
      if (lasting[i] === 0) {
        run++;
        continue;
      }
      closeRun(i);
      at[i] = total += 1 + 0.12 * lasting[i]!;
    }
    closeRun(count);
    if (total > 0) for (let i = 0; i < count; i++) at[i]! *= ms / total;
    return at;
  }
}

const codeOf = (letter: string): number =>
  letter === "" ? 0 : letter.charCodeAt(0);

/** The entries whose words the record at `i` changed. */
function* slotsChanged(ev: Int32Array, i: number): Generator<number> {
  const code = ev[i]!;
  const first =
    code === TraceCode.Restart
      ? i + 3
      : code === TraceCode.Try ||
          code === TraceCode.Undo ||
          code === TraceCode.Refute
        ? i + 4
        : -1;
  if (first < 0) return;
  for (let at = first; at < nextRecord(ev, i); at += 3) yield ev[at]!;
}
