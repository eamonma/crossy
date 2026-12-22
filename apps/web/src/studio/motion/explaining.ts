// How autofill works, in six steps over a small grid. The grid is not drawn to a script: it plays a
// run that was recorded, and each step waits at the moment it describes.
import { createSource } from "../../grid/source";
import type { MutableSource, Source } from "../../grid/source";
import type { TraceChunk } from "../contracts";
import { TraceCode, TracePlayer } from "../fill/players";
import { FillStory } from "./fillStory";
import type { RecordedRun } from "./recorded/format";
import { Scene } from "./scene";

export const EXPLAIN_STEPS = 6;
/** Time to read a step, and for the grid to do what it says. */
export const STEP_MS = 3300;
/** How long a step's own part takes. The dead end comes early, so there is time to see it. */
const PART_MS = [0, 300, 300, 300, 1100, 2300];
const HEAT_SHARE = 0.55;

export interface ExplainState {
  readonly step: number;
  readonly playing: boolean;
}

export class Explaining {
  readonly scene: Scene;
  readonly state: Source<ExplainState>;
  private readonly now: MutableSource<ExplainState>;
  private readonly chunk: TraceChunk;
  private readonly story = new FillStory();
  /** By step: the trace's step it has played up to. */
  private readonly ends: readonly number[];
  private words: TracePlayer;
  private readonly offsets: number[] = [];
  private at = 0;
  private due = 0;
  private clock = 0;

  constructor(run: RecordedRun, { playing }: { playing: boolean }) {
    this.scene = new Scene({
      cols: run.pattern[0]!.length,
      rows: run.pattern.length,
    });
    this.scene.setBlack(
      [...run.pattern.join("")].flatMap((c, i) => (c === "#" ? [i] : [])),
    );
    const chunks = run.chunks.map(({ chunk }) => chunk as TraceChunk);
    for (const chunk of chunks) this.story.feed(chunk);
    // One chunk, so the counts can be read at any step.
    this.chunk = {
      ...(chunks[0]!.open !== undefined && { open: chunks[0]!.open }),
      records: Int32Array.from(chunks.flatMap(({ records }) => [...records])),
      words: chunks.flatMap(({ words }) => words),
    };
    this.words = this.start();
    for (let i = 0; i < this.chunk.records.length;) {
      this.offsets.push(i);
      i = this.words.apply(this.chunk.records, i);
    }
    this.words = this.start();
    this.scene.numbers = this.story.numbers;

    const first = (code: number, from: number): number => {
      let i = from;
      while (i < this.story.steps - 1 && this.story.stepAt(i).code !== code)
        i++;
      return i;
    };
    const pick = first(TraceCode.Pick, 0);
    const goesIn = first(TraceCode.Try, pick);
    const dead = first(TraceCode.Dead, goesIn);
    this.ends = [
      0,
      pick + 1,
      goesIn + 1,
      goesIn + 1,
      dead + 1,
      this.story.steps,
    ];
    this.now = createSource<ExplainState>({ step: 0, playing });
    this.state = this.now;
    this.warm();
  }

  private start(): TracePlayer {
    const player = new TracePlayer(this.chunk.open!);
    player.words.push(...this.chunk.words);
    return player;
  }

  private reset(): void {
    this.words = this.start();
    this.at = 0;
    this.scene.setLetters([]);
    this.scene.moveOn();
    this.warm();
  }

  /** Tint each open square by how few words fit there now, the fewest in the grid the darkest: on
   * so small a grid every entry has many. */
  private warm(): void {
    const { scene, story, words } = this;
    const fits = Array.from(scene.heatTo, (_, q) => {
      const counts = story.entriesAt(q).map((slot) => words.counts[slot]!);
      return counts.length === 0 || words.letterAt(q) !== ""
        ? null
        : Math.log(Math.min(...counts));
    });
    const open = fits.filter((f) => f !== null);
    const least = Math.min(...open);
    const most = Math.max(...open, least + 1);
    fits.forEach((f, q) => {
      scene.heatTo[q] =
        f === null
          ? 0
          : HEAT_SHARE * (0.1 + (0.9 * (most - f)) / (most - least));
    });
  }

  private playTo(end: number): void {
    const { scene, story } = this;
    while (this.at < end) {
      const { code, slot, word, dead, square } = story.stepAt(this.at);
      this.words.apply(this.chunk.records, this.offsets[this.at]!);
      if (code !== TraceCode.Refute) scene.moveOn();
      const own = story.slots[slot]?.squares ?? [];
      if (code === TraceCode.Pick || code === TraceCode.Try)
        scene.shine(own, 1);
      if (code === TraceCode.Dead)
        scene.fail(own, word, story.slots[dead]?.squares ?? [], square);
      story
        .changesAt(this.at)
        .forEach(([q, letter], i) => scene.write(q, letter, i * 40));
      this.at++;
    }
    this.warm();
  }

  /** Show a step. What came before it is done already; its own part plays. */
  go(step: number, playing = false): void {
    const to = Math.min(EXPLAIN_STEPS - 1, Math.max(0, step));
    const from = this.ends[to - 1] ?? 0;
    if (this.at > from) this.reset();
    this.playTo(from);
    this.due = this.at;
    this.clock = 0;
    this.now.set({ step: to, playing });
  }

  play(): void {
    const { step } = this.now.read();
    this.go(step === EXPLAIN_STEPS - 1 ? 0 : step, true);
  }
  pause(): void {
    this.now.set({ ...this.now.read(), playing: false });
  }

  tick(ms: number): void {
    this.clock += ms;
    const { step, playing } = this.now.read();
    const from = this.due;
    const end = this.ends[step]!;
    // Its own part starts a little after its words, and is spread over the time to read them.
    const share = Math.min(1, Math.max(0, (this.clock - 350) / PART_MS[step]!));
    const to = from + Math.ceil((end - from) * share);
    if (to > this.at) this.playTo(to);
    // The entry it is about stays lit while the step is up.
    if (step === 1 || step === 2) this.scene.shine(this.lit(), 1);
    if (playing && this.clock >= STEP_MS) {
      if (step < EXPLAIN_STEPS - 1) this.go(step + 1, true);
      else this.pause();
    }
    this.scene.step(ms);
  }

  private lit(): readonly number[] {
    if (this.at === 0) return [];
    const { slot } = this.story.stepAt(this.at - 1);
    return this.story.slots[slot]?.squares ?? [];
  }
}
