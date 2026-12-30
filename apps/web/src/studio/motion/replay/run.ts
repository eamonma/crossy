// A run that is over, as one line of steps: making the grid, when autofill made it, and then the
// fill. A moment is a step with the state before it and after it, and any moment can be gone to.
import { Copy as Shared } from "@crossy/copy/web";
import type { Shape } from "../../../grid/units";
import type { BuildTraceChunk, TraceChunk, TraceLog } from "../../contracts";
import {
  BuildCode,
  BuildHistory,
  TraceCode,
  TraceHistory,
  copyState,
} from "@crossy/studio-desk";
import type { BuildState, TraceState } from "@crossy/studio-desk";

/** `step` counts from the start of the run and `at` from the start of its part. Both are -1 before
 * the first step, where `before` and `after` are the same. */
export type Moment =
  | {
      readonly part: "build";
      readonly step: number;
      readonly at: number;
      readonly before: BuildState;
      readonly after: BuildState;
    }
  | {
      readonly part: "fill";
      readonly step: number;
      readonly at: number;
      readonly before: TraceState;
      readonly after: TraceState;
    };

/** A jump forward no longer than this is walked. One further starts from a state that was kept. */
const WALK = 256;

export class Run {
  readonly build: BuildHistory | null;
  /** Null when a grid was made and its fill was too long to keep, or was never found. */
  readonly fill: TraceHistory | null;
  /** Steps of the build, which come first. */
  readonly lead: number;
  readonly steps: number;
  readonly numbers: ReadonlyMap<number, number>;
  /** The slots a fill was asked to give a word: all of them, or those through an area. */
  readonly wanted: ReadonlySet<number>;
  /** It was asked for an area. */
  readonly partly: boolean;

  constructor(
    readonly shape: Shape,
    { chunks }: TraceLog,
    {
      own = new Map(),
      area = null,
      theme = [],
    }: {
      /** The maker's own letters, for a grid that had some. */
      own?: ReadonlyMap<number, string>;
      area?: readonly number[] | null;
      /** Those of them that are in theme entries. */
      theme?: readonly number[];
    } = {},
  ) {
    const first = chunks[0];
    const made = first !== undefined && !("words" in first);
    const fill = made
      ? (chunks as readonly BuildTraceChunk[]).flatMap(({ fill }) => fill ?? [])
      : (chunks as readonly TraceChunk[]);
    this.build = made
      ? new BuildHistory(chunks as readonly BuildTraceChunk[])
      : null;
    this.fill = fill[0]?.open === undefined ? null : new TraceHistory(fill);
    this.own = own;
    this.theme = theme;
    this.fixedBlack = new Set(
      [...(this.build?.open.pattern ?? []).join("")].flatMap((c, q) =>
        c === "#" ? [q] : [],
      ),
    );
    this.lead = this.build?.steps ?? 0;
    this.steps = this.lead + (this.fill?.steps ?? 0);
    const slots = this.fill?.open.slots ?? [];
    this.numbers = new Map(
      [...new Set(slots.map(({ squares }) => squares[0]!))]
        .sort((a, b) => a - b)
        .map((square, i) => [square, i + 1]),
    );
    const open = new Set((area ?? []).filter((square) => !own.has(square)));
    this.partly = area !== null;
    this.wanted = new Set(
      slots.flatMap(({ squares }, slot) =>
        area === null || squares.some((q) => open.has(q)) ? [slot] : [],
      ),
    );
  }
  readonly own: ReadonlyMap<number, string>;
  readonly theme: readonly number[];
  /** Black squares that a build was told to keep. */
  readonly fixedBlack: ReadonlySet<number>;

  isBuild(step: number): boolean {
    return this.build !== null && step < this.lead;
  }

  /** The moment after this many steps, from none. */
  after(steps: number): Moment {
    const step = steps - 1;
    const { build, fill, lead } = this;
    if (build !== null && step < lead) {
      if (step < 0) {
        const start = build.stateAfter(0);
        return { part: "build", step, at: -1, before: start, after: start };
      }
      return this.onFrom({
        part: "build",
        step: step - 1,
        at: step - 1,
        before: build.stateAfter(step),
        after: build.stateAfter(step),
      });
    }
    const at = step - lead;
    const before = fill!.stateAfter(Math.max(0, at));
    if (at < 0) return { part: "fill", step, at, before, after: before };
    return this.onFrom({
      part: "fill",
      step: step - 1,
      at: at - 1,
      before,
      after: before,
    });
  }

  /** One step on, within the same part. */
  private onFrom(was: Moment): Moment {
    const step = was.step + 1;
    const at = was.at + 1;
    if (was.part === "build") {
      const after = this.build!.copy(was.after);
      this.build!.apply(after, at);
      return { part: "build", step, at, before: was.after, after };
    }
    const after = copyState(was.after);
    this.fill!.apply(after, at);
    return { part: "fill", step, at, before: was.after, after };
  }

  /** From one moment to the one after `steps` steps. */
  go(from: Moment, steps: number): Moment {
    const step = steps - 1;
    const by = step - from.step;
    const same = this.isBuild(step) === (from.part === "build");
    if (by <= 0 || by > WALK || !same) return this.after(steps);
    let now = from;
    for (let i = 0; i < by; i++) now = this.onFrom(now);
    return now;
  }

  /** "51 Down", which never breaks between lines, and "51D" where there is less room. */
  nameOf(slot: number): string {
    return Shared.solve.clueName(this.entry(slot)).replaceAll(" ", "\u00a0");
  }
  shortNameOf(slot: number): string {
    return Shared.solve.clueTag(this.entry(slot));
  }
  private entry(slot: number) {
    const { squares, dir } = this.fill!.open.slots[slot]!;
    return { number: this.numbers.get(squares[0]!)!, direction: dir };
  }

  /** Entries that were whole before the fill: the maker's own, not autofill's. */
  get whole(): number {
    return this.fill?.open.slots.filter(({ whole }) => whole).length ?? 0;
  }

  codeAt(step: number): number {
    return this.isBuild(step)
      ? this.build!.stepAt(step).code
      : this.fill!.codeAt(step - this.lead);
  }

  /** Here a word left an entry with none, or a grid pattern was given up. */
  isDead(step: number): boolean {
    const code = this.codeAt(step);
    return code === (this.isBuild(step) ? BuildCode.GaveUp : TraceCode.Dead);
  }

  /** There is something to say here: it is not only the end of the step before. */
  says(step: number): boolean {
    const code = this.codeAt(step);
    if (this.isBuild(step)) return code !== BuildCode.Skipped;
    return code !== TraceCode.Refute || this.fill!.forced.has(step - this.lead);
  }
}
