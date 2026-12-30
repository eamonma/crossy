// A build's trace, read as the arrangements it held: where each one put the theme entries, and the
// black squares tried round them. A build goes through far more than an eye could follow, so a
// drawing picks from these; each is one it really had. Read as the chunks come.
import { BuildCode, BuildTracePlayer } from "@crossy/studio-desk";
import type { BuildTraceChunk, TraceChunk } from "../contracts";

export interface Placement {
  readonly square: number;
  readonly dir: "across" | "down";
}

export interface Arrangement {
  /** By theme entry. */
  readonly places: readonly Placement[];
  /** The black squares there already when the last entry went in. */
  readonly before: readonly number[];
  /** Its records in `records`: the chunk and the place in it, first and one past the last. */
  readonly from: Mark;
  to: Mark;
  /** Why it was given up (GaveUp), or 0 when it was not, or the trace does not say. */
  why: number;
}
interface Mark {
  readonly chunk: number;
  readonly at: number;
}

/** Black squares that came or went together. */
export interface SquareChange {
  readonly added: readonly number[];
  readonly removed: readonly number[];
}

export class BuildStory {
  size = 0;
  /** Those it was to find places for. */
  themeEntries: readonly string[] = [];
  /** Black squares that were there before it. */
  fixedBlack: readonly number[] = [];
  readonly arrangements: Arrangement[] = [];
  /** The arrangement whose grid was filled. */
  chosen: Arrangement | null = null;
  /** The filler's own trace on that grid, when it was kept. */
  fill: TraceChunk | null = null;
  /** How many times a theme entry was moved: a new arrangement each. */
  tried = 0;
  private player: BuildTracePlayer | null = null;
  private readonly chunks: Int32Array[] = [];
  /** By square: the record that last made it black, counting from the first. */
  private lastAdded = new Int32Array(0);
  private record = 0;
  private open: Arrangement | null = null;

  feed(chunk: BuildTraceChunk): void {
    if (chunk.open !== undefined) {
      this.player = new BuildTracePlayer(chunk.open);
      this.size = chunk.open.size;
      this.themeEntries = chunk.open.themeEntries;
      this.fixedBlack = this.black();
      this.lastAdded = new Int32Array(this.size ** 2).fill(-1);
      // With no theme entries to place, the first try is under way already.
      if (this.themeEntries.length === 0) this.begin({ chunk: 0, at: 0 });
    }
    if (chunk.fill !== undefined) this.fill = chunk.fill;
    const { player } = this;
    if (player === null) return;
    const ev = chunk.records;
    const index = this.chunks.push(ev) - 1;
    for (let i = 0; i < ev.length; this.record++) {
      const mark = { chunk: index, at: i };
      i = player.apply(ev, i);
      const after = { chunk: index, at: i };
      const { code, added } = player.last;
      for (const q of added) this.lastAdded[q] = this.record;
      if (
        code === BuildCode.Place ||
        code === BuildCode.TakeBack ||
        code === BuildCode.Restart
      ) {
        if (this.open !== null) this.open.to = mark;
        this.open = null;
        if (player.places.every((p) => p !== null)) this.begin(after);
      } else if (this.open !== null) {
        this.open.to = after;
        if (code === BuildCode.GaveUp) this.open.why = player.gaveUp;
      }
      if (code === BuildCode.Chosen) this.chosen = this.open;
    }
  }

  private begin(at: Mark): void {
    const { player } = this;
    this.tried++;
    this.open = {
      places: player!.places.map((p) => ({ ...p! })),
      before: this.black(),
      from: at,
      to: at,
      why: 0,
    };
    this.arrangements.push(this.open);
  }

  private black(): number[] {
    const out: number[] = [];
    this.player!.black.forEach((b, q) => b === 1 && out.push(q));
    return out;
  }

  /** What happened to the black squares while this arrangement was held. */
  squaresOf({ from, to }: Arrangement): SquareChange[] {
    const out: SquareChange[] = [];
    for (let c = from.chunk; c <= to.chunk; c++) {
      const ev = this.chunks[c]!;
      const end = c === to.chunk ? to.at : ev.length;
      for (let i = c === from.chunk ? from.at : 0; i < end;) {
        const code = ev[i];
        if (code === BuildCode.Squares) {
          const a = i + 3 + ev[i + 1]!;
          const r = a + ev[i + 2]!;
          out.push({
            added: [...ev.subarray(i + 3, a)],
            removed: [...ev.subarray(a, r)],
          });
          i = r;
        } else
          i +=
            code === BuildCode.GaveUp ? 4 : code === BuildCode.Skipped ? 2 : 1;
      }
    }
    return out;
  }

  /** The black squares there now, in the order each last went in. Those that went in together, a
   * square and its partner, are one group. */
  lasting(): number[][] {
    const groups = new Map<number, number[]>();
    for (const q of this.black()) {
      const at = this.lastAdded[q]!;
      groups.set(at, [...(groups.get(at) ?? []), q]);
    }
    return [...groups].sort(([a], [b]) => a - b).map(([, squares]) => squares);
  }
}
