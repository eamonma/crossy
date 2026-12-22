// A run played again, slowed down enough to read: its first moments and its last at reading speed,
// and the middle of a long one quickly, which the bar says while it happens. It can be held and
// taken a step at a time.
//
// A run is two or three parts, one after another: the ways of placing theme entries that were
// tried, the grid that worked, and the fill. Each part has steps, and every step is one that
// happened.
import { createSource } from "../../grid/source";
import type { MutableSource, Source } from "../../grid/source";
import type { Shape } from "../../grid/units";
import type { BuildTraceChunk, TraceChunk, TraceLog } from "../contracts";
import { Copy } from "@crossy/copy/studio";
import { TraceCode } from "../fill/players";
import {
  placedSquares,
  sendAll,
  settleSquares,
  tryArrangement,
} from "./arranging";
import { BuildStory } from "./buildStory";
import { FillStory } from "./fillStory";
import { sayArrangement, sayStep } from "./say";
import { Scene } from "./scene";

export interface ReplayState {
  /** What the step just played did, or "" at the start. */
  readonly sentence: string;
  readonly playing: boolean;
  /** In the quick middle: which step, of how many. Null at reading speed. */
  readonly skipping: { readonly step: number; readonly steps: number } | null;
  /** Everything has been played. */
  readonly over: boolean;
}

/** How long a part may take, in milliseconds. */
interface Budget {
  /** At reading speed from the start, and to the end. */
  readonly head: number;
  readonly tail: number;
  /** Whatever is between them. */
  readonly middle: number;
}
interface Part {
  readonly steps: number;
  readonly budget: Budget;
  /** How long a step takes to read. */
  cost(step: number): number;
  play(step: number): void;
  say(step: number): string | null;
  /** Before its first step. */
  begin?(): void;
}

export interface Plan {
  /** When each step is played. */
  readonly due: Float64Array;
  /** The steps of the quick middle: from the first up to the second. */
  readonly quick: readonly [number, number];
  readonly ms: number;
}

/** When to play each step. A part that fits its budget is all at reading speed. */
export function planPart(
  steps: number,
  cost: (step: number) => number,
  { head, tail, middle }: Budget,
): Plan {
  let from = 0;
  for (let ms = 0; from < steps && ms + cost(from) <= head; from++)
    ms += cost(from);
  let to = steps;
  for (let ms = 0; to > from && ms + cost(to - 1) <= tail; to--)
    ms += cost(to - 1);
  const due = new Float64Array(steps);
  let at = 0;
  for (let i = 0; i < steps; i++) {
    due[i] = at;
    at += i >= from && i < to ? middle / (to - from) : cost(i);
  }
  return { due, quick: [from, to], ms: at };
}

const COST: Record<number, number> = {
  [TraceCode.Pick]: 40,
  [TraceCode.Try]: 170,
  [TraceCode.Dead]: 620,
  [TraceCode.Undo]: 160,
  [TraceCode.Refute]: 0,
  [TraceCode.Spent]: 420,
  [TraceCode.Restart]: 520,
  [TraceCode.End]: 0,
};
/** How often the count of steps changes while it skips. */
const COUNT_MS = 90;

export class Replay {
  readonly scene: Scene;
  readonly whole: boolean;
  readonly state: Source<ReplayState>;
  private readonly now: MutableSource<ReplayState>;
  private readonly parts: Part[] = [];
  private readonly plans: Plan[];
  private part = 0;
  private step = 0;
  private clock = 0;
  private counted = 0;

  constructor(
    shape: Shape,
    log: TraceLog,
    /** The maker's own letters, for a run on a grid that had some. */
    own: ReadonlyMap<number, string>,
  ) {
    this.scene = new Scene(shape);
    const first = log.chunks[0];
    this.whole = first !== undefined && !("words" in first);
    const fill = new FillStory();
    if (this.whole) {
      const build = new BuildStory();
      for (const chunk of log.chunks) build.feed(chunk as BuildTraceChunk);
      if (build.fill !== null) fill.feed(build.fill);
      this.parts.push(...this.building(build, () => fill.numbers));
      this.parts.push(this.filling(fill, placedSquares(build), SHORT));
    } else {
      this.scene.own = own;
      for (const chunk of log.chunks) fill.feed(chunk as TraceChunk);
      this.parts.push(this.filling(fill, new Set(own.keys()), LONG));
    }
    this.plans = this.parts.map((part) =>
      planPart(part.steps, (i) => part.cost(i), part.budget),
    );
    this.now = createSource<ReplayState>({
      sentence: "",
      playing: true,
      skipping: null,
      over: false,
    });
    this.state = this.now;
    this.parts[0]?.begin?.();
  }

  private building(
    build: BuildStory,
    numbers: () => ReadonlyMap<number, number>,
  ): Part[] {
    const { scene } = this;
    const ways = build.arrangements.filter((a) => a !== build.chosen);
    const chosen = build.chosen;
    const parts: Part[] = [
      {
        steps: ways.length,
        budget: { head: 2200, tail: 750, middle: 800 },
        cost: () => 720,
        play: (i) => tryArrangement(scene, build, ways[i]!),
        say: (i) => sayArrangement(build, ways[i - 1] ?? null, ways[i]!),
        begin: () => scene.lineUp(build.themeEntries),
      },
    ];
    if (chosen === null) return parts;
    parts.push({
      steps: 2,
      budget: { head: Infinity, tail: 0, middle: 0 },
      cost: (i) => (i === 0 ? 700 : 1250),
      play: (i) => {
        if (i === 1) {
          settleSquares(scene, build, 900);
          scene.after(720, () => (scene.numbers = numbers()));
          return;
        }
        scene.forget();
        scene.clearBlack();
        sendAll(scene, chosen, true);
      },
      say: (i) =>
        i === 0
          ? Copy.studioMotion.build.works
          : Copy.studioMotion.build.blackSquares,
    });
    return parts;
  }

  private filling(
    story: FillStory,
    skip: ReadonlySet<number>,
    budget: Budget,
  ): Part {
    const { scene } = this;
    return {
      steps: story.steps,
      budget,
      begin: () => {
        scene.numbers = story.numbers;
      },
      cost: (i) => COST[story.stepAt(i).code] ?? 0,
      say: (i) => sayStep(story, i),
      play: (i) => {
        const { code, slot, word, dead, square } = story.stepAt(i);
        // Ruling a word out is the end of it failing, not something new.
        if (code !== TraceCode.Refute) scene.moveOn();
        const own = story.slots[slot]?.squares ?? [];
        if (code === TraceCode.Try || code === TraceCode.Pick)
          scene.shine(own, 1);
        if (code === TraceCode.Dead && !this.quick)
          scene.fail(own, word, story.slots[dead]?.squares ?? [], square);
        for (const [q, letter] of story.changesAt(i))
          if (!skip.has(q)) scene.write(q, letter);
      },
    };
  }

  private get quick(): boolean {
    const plan = this.plans?.[this.part];
    return (
      plan !== undefined &&
      this.now.read().playing &&
      this.step >= plan.quick[0] &&
      this.step < plan.quick[1]
    );
  }

  tick(ms: number): void {
    const { playing, over } = this.now.read();
    if (playing && !over) this.advance(ms);
    this.scene.step(ms);
  }

  private advance(ms: number): void {
    this.clock += ms;
    let said: string | null = null;
    while (this.part < this.parts.length) {
      const part = this.parts[this.part]!;
      const plan = this.plans[this.part]!;
      if (this.step < part.steps && plan.due[this.step]! > this.clock) break;
      if (this.step >= part.steps) {
        if (this.clock < plan.ms) break;
        this.nextPart(this.clock - plan.ms);
        continue;
      }
      if (!this.quick) said = part.say(this.step) ?? said;
      part.play(this.step++);
    }
    const over = this.part >= this.parts.length;
    if (over || said !== null) return this.tell({ sentence: said, over });
    if (!this.quick) return;
    if (this.clock - this.counted < COUNT_MS && this.clock >= this.counted)
      return;
    this.counted = this.clock;
    this.tell({
      skipping: { step: this.step, steps: this.parts[this.part]!.steps },
    });
  }

  private nextPart(clock: number): void {
    this.part++;
    this.step = 0;
    this.clock = clock;
    this.parts[this.part]?.begin?.();
  }

  private tell(
    change: Partial<Omit<ReplayState, "sentence">> & {
      sentence?: string | null;
    },
  ): void {
    const was = this.now.read();
    this.now.set({
      ...was,
      skipping: null,
      ...change,
      sentence: change.sentence ?? was.sentence,
    });
  }

  pause(): void {
    this.tell({ playing: false });
  }
  play(): void {
    if (this.now.read().over) return;
    // Pick up from the step it is on, wherever that is.
    this.clock = this.plans[this.part]?.due[this.step] ?? this.clock;
    this.tell({ playing: true });
  }

  /** Hold it, and play on to the next step there is something to say about. */
  next(): void {
    this.tell({ playing: false });
    while (this.part < this.parts.length) {
      const part = this.parts[this.part]!;
      if (this.step >= part.steps) {
        this.nextPart(0);
        continue;
      }
      const sentence = part.say(this.step);
      part.play(this.step++);
      if (sentence === null) continue;
      const last =
        this.part === this.parts.length - 1 && this.step >= part.steps;
      return this.tell({ sentence, over: last });
    }
    this.tell({ over: true });
  }
}

const LONG: Budget = { head: 2700, tail: 3500, middle: 1500 };
const SHORT: Budget = { head: 1300, tail: 1900, middle: 900 };
