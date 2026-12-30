// What a run did, as sentences: the list that stands in for the animation when someone asked their
// system for less motion. It reads the trace as it grows and words only the lines that are shown.
import { Copy } from "@crossy/copy/studio";
import type { BuildTraceChunk, TraceChunk, TraceLog } from "../contracts";
import { TraceCode } from "../fill/players";
import { BuildStory } from "./buildStory";
import { FillStory } from "./fillStory";
import { sayArrangement, sayStep } from "./say";

const words = Copy.studioMotion.build;

export interface StepLines {
  readonly head: readonly string[];
  /** How many steps between them are not listed. */
  readonly left: number;
  readonly tail: readonly string[];
}

export class StepLog {
  private readonly build = new BuildStory();
  private readonly fill = new FillStory();
  private chunks = 0;
  private filled = false;
  /** The fill's steps there is something to say about. */
  private readonly told: number[] = [];
  private looked = 0;

  read({ chunks }: TraceLog): void {
    while (this.chunks < chunks.length) {
      const chunk = chunks[this.chunks++]!;
      if ("words" in chunk) this.fill.feed(chunk as TraceChunk);
      else this.build.feed(chunk as BuildTraceChunk);
    }
    if (this.build.fill !== null && !this.filled) {
      this.filled = true;
      this.fill.feed(this.build.fill);
    }
    for (; this.looked < this.fill.steps; this.looked++)
      if (this.fill.stepAt(this.looked).code !== TraceCode.Refute)
        this.told.push(this.looked);
  }

  private get ways(): number {
    return this.build.arrangements.length;
  }
  /** The finished grid is two lines more: where the entries stay, and the black squares. */
  private get found(): number {
    return this.build.chosen === null ? 0 : 2;
  }
  get count(): number {
    return this.ways + this.found + this.told.length;
  }

  private line(i: number): string {
    const { build, ways, found } = this;
    if (i < ways)
      return sayArrangement(
        build,
        build.arrangements[i - 1] ?? null,
        build.arrangements[i]!,
      );
    if (i < ways + found) {
      if (build.themeEntries.length === 0)
        return i === ways ? words.patternWorks : words.squaresGoIn;
      return i === ways ? words.works : words.blackSquares;
    }
    return sayStep(this.fill, this.told[i - ways - found]!) ?? "";
  }

  /** At most this many lines: all of them, or the first and the last. */
  lines(most: number): StepLines {
    const { count } = this;
    const say = (from: number, to: number) =>
      Array.from({ length: to - from }, (_, i) => this.line(from + i));
    if (count <= most) return { head: say(0, count), left: 0, tail: [] };
    const half = Math.floor(most / 2);
    return {
      head: say(0, half),
      left: count - half * 2,
      tail: say(count - half, count),
    };
  }
}
