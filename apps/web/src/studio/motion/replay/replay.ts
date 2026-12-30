// A run played again. While it plays, the grid shows what happened and one sentence says so. Held
// still, it can also say why: the words left at this step, and how a word that failed did it, which
// the filler works out when asked. It goes forward, back, to any step, and to the next failure, and
// it can stop only at the steps about one entry.
import { createSource } from "../../../grid/source";
import type { MutableSource, Source } from "../../../grid/source";
import type { StepAnswer, StepQuestion } from "../../contracts";
import { TraceCode } from "@crossy/studio-desk";
import type { SlotHistory } from "@crossy/studio-desk";
import { paceOf, READABLE_MS } from "./pace";
import type { Pace } from "./pace";
import { paintPicture } from "./paintPicture";
import { pictureOf } from "./picture";
import { PictureView } from "./pictureView";
import type { Moment, Run } from "./run";
import { sayFast, sayMoment } from "./sayMoment";

export interface ReplayState {
  readonly moment: Moment;
  readonly sentence: string;
  readonly playing: boolean;
  /** Steps go by too fast to read, so the sentence says how much has been tried. */
  readonly fast: boolean;
  /** Steps left out to get here, for someone who asked for less motion. */
  readonly skipped: number;
  /** The last step has been shown. */
  readonly over: boolean;
  readonly following: SlotHistory | null;
  /** What the filler said about this step. Null when nothing was asked, or when it can't be told. */
  readonly answer: StepAnswer | null;
  /** It is on its way. */
  readonly asking: boolean;
}

export interface ReplayDeps {
  /** Ask the filler about a step. */
  readonly ask: (question: StepQuestion) => Promise<StepAnswer | null>;
  /** The person asked for less motion: steps, with no movement, and it starts held. */
  readonly still?: boolean;
}

/** How often the sentence changes while steps go by fast: more is a blur. */
const FAST_SAYS_MS = 100;
/** The most words asked for. */
const WORDS = 12;
/** With less motion, a step of the clock that is every ease's end. */
const AT_ONCE = 1e4;

export class Replay {
  readonly state: Source<ReplayState>;
  readonly view: PictureView;
  readonly pace: Pace;
  readonly painter = (on: CanvasRenderingContext2D) =>
    paintPicture(on, this.view, this.run, () => {
      const { following } = this.now.read();
      return following === null ? null : this.squaresOf(following.slot);
    });
  private readonly now: MutableSource<ReplayState>;
  private readonly still: boolean;
  private readonly ask: ReplayDeps["ask"];
  /** The step on the grid. The state follows it, a few times a second at speed. */
  private moment: Moment;
  /** Steps shown so far. */
  private at = 0;
  private clock = 0;
  private sinceSaid = 0;
  private dragging = false;
  private readonly about = new Set<number>();
  private readonly answers = new Map<number, StepAnswer | null>();
  /** Steps to ask about before they are shown: the failures there is time to read. */
  private readonly ahead: number[];
  private busy = false;
  private closed = false;

  constructor(
    readonly run: Run,
    { ask, still = false }: ReplayDeps,
  ) {
    this.ask = ask;
    this.still = still;
    this.pace = paceOf(run, { cut: still });
    const moment = (this.moment = run.after(0));
    this.view = new PictureView(run.shape, pictureOf(run, moment));
    this.now = createSource<ReplayState>({
      moment,
      sentence: sayMoment(run, moment),
      playing: !still,
      fast: false,
      skipped: 0,
      over: false,
      following: null,
      answer: null,
      asking: false,
    });
    this.state = this.now;
    this.ahead = [];
    for (let s = 0; s < run.steps; s++)
      if (!run.isBuild(s) && run.isDead(s) && this.pace.cost[s]! >= READABLE_MS)
        this.ahead.push(s);
    this.askNext();
  }

  // ---------------------------------------------------------------- time

  tick(ms: number): void {
    const { playing } = this.now.read();
    this.sinceSaid += ms;
    if (playing && !this.dragging) {
      this.clock += ms;
      const { due } = this.pace;
      const { steps } = this.run;
      let to = this.at;
      while (to < steps && due[to + 1]! <= this.clock) to++;
      if (this.still)
        while (to > this.at && to < steps && !this.stopsAt(to - 1)) to++;
      if (to === steps && to !== this.at) this.goTo(to, { playing: false });
      else if (to !== this.at) this.goTo(to);
    }
    this.view.tick(this.still ? AT_ONCE : ms);
  }

  /** How many steps are done, with the share of the one in hand while it plays. */
  get place(): number {
    const { playing } = this.now.read();
    const { at, still } = this;
    if (!playing || still || at === 0 || at === this.run.steps) return at;
    const [from, to] = [this.pace.due[at]!, this.pace.due[at + 1]!];
    return (
      at - 1 + Math.min(1, to > from ? (this.clock - from) / (to - from) : 1)
    );
  }

  // ---------------------------------------------------------------- what can be asked of it

  play(): void {
    if (this.at === this.run.steps) this.goTo(0, { once: true });
    this.clock = this.pace.due[this.at]!;
    this.goTo(this.at, { playing: true });
  }
  pause(): void {
    if (this.now.read().playing) this.goTo(this.at, { playing: false });
  }
  toggle(): void {
    if (this.now.read().playing) this.pause();
    else this.play();
  }

  /** Hold it at the step before, or the one after: of those with something to say, and of those
   * about the entry that is followed. */
  hop(by: 1 | -1): void {
    this.holdAt(this.nearest(by, (step) => this.stopsAt(step)));
  }
  /** Hold it at the next word that failed or pattern that was given up, or the last one. */
  hopToDead(by: 1 | -1): void {
    const to = this.nearest(by, (step) => this.run.isDead(step));
    if (to > 0 && this.run.isDead(to - 1)) this.holdAt(to);
    else this.pause();
  }
  /** Hold it after this many steps. */
  holdAt(steps: number): void {
    this.goTo(steps, { playing: false });
  }

  /** Follow a pointer along the run: each place at once, and held where it is let go. */
  drag(steps: number): void {
    this.dragging = true;
    this.goTo(steps, { once: true });
  }
  drop(): void {
    if (!this.dragging) return;
    this.dragging = false;
    let to = this.at;
    while (to > 0 && to < this.run.steps && !this.run.says(to - 1)) to++;
    this.goTo(to, { once: true });
    // One that was playing goes on from there.
    this.clock = this.pace.due[to]!;
  }

  /** Stop only at the steps about this entry. The same one again, or null: at every step. */
  follow(slot: number | null): void {
    const was = this.now.read().following;
    const next =
      slot === null || slot === was?.slot ? null : this.run.fill!.follow(slot);
    this.about.clear();
    for (const step of next?.about ?? []) this.about.add(step + this.run.lead);
    this.now.set({ ...this.now.read(), following: next });
    this.goTo(this.at, { playing: false, once: true });
  }
  /** Follow the entry through a square. Again, the one that crosses it there. */
  followAt(square: number): void {
    const { following } = this.now.read();
    if (this.moment.part === "build" || this.run.fill === null) return;
    const [across, down] = this.run.fill.slotsAt(square);
    if (across < 0 && down < 0) return;
    const other =
      following?.slot === across
        ? down
        : following?.slot === down
          ? across
          : -1;
    this.follow(other >= 0 ? other : across >= 0 ? across : down);
  }

  /** Nobody is watching: ask nothing more. */
  close(): void {
    this.closed = true;
  }

  // ----------------------------------------------------------------

  private squaresOf(slot: number): readonly number[] {
    return this.run.fill!.open.slots[slot]!.squares;
  }
  private stopsAt(step: number): boolean {
    return this.now.read().following === null
      ? this.run.says(step)
      : this.about.has(step);
  }
  private nearest(by: 1 | -1, stops: (step: number) => boolean): number {
    let to = this.at + by;
    while (to > 0 && to < this.run.steps && !stops(to - 1)) to += by;
    return Math.min(this.run.steps, Math.max(0, to));
  }

  private goTo(
    steps: number,
    {
      playing = this.now.read().playing,
      once = false,
    }: { playing?: boolean; once?: boolean } = {},
  ): void {
    const { run, still } = this;
    const was = this.now.read();
    const to = Math.min(run.steps, Math.max(0, steps));
    const from = this.at;
    const moment = (this.moment = run.go(this.moment, to));
    this.at = to;
    const fast =
      playing &&
      !still &&
      to > 0 &&
      to < run.steps &&
      this.pace.cost[to - 1]! < READABLE_MS;
    // Failures there was no time to show leave a mark for a moment.
    if (!still && playing && !once)
      for (let s = Math.max(from, to - 200); s < to - (fast ? 0 : 1); s++)
        if (!run.isBuild(s) && run.isDead(s))
          this.view.flash(run.fill!.stepAt(s - run.lead).square);
    if (!playing) this.clock = this.pace.due[to]!;
    const moved = to !== from || once;
    if (moved || fast !== was.fast)
      this.show(moment, fast, once || still ? "once" : "ease");
    // At speed the words change a few times a second.
    if (fast && was.fast && this.sinceSaid < FAST_SAYS_MS) return;
    this.sinceSaid = 0;
    this.now.set({
      ...was,
      moment,
      playing,
      fast,
      sentence: fast ? sayFast(moment) : sayMoment(run, moment),
      skipped: still && playing && to - from > 3 ? to - from - 1 : 0,
      over: to === run.steps,
      ...this.known(moment.step, playing),
    });
    if (!playing && !this.dragging) this.askNext();
  }

  private show(moment: Moment, fast: boolean, at: "ease" | "once"): void {
    const answer = this.answers.get(moment.step) ?? null;
    this.view.show(pictureOf(this.run, moment, { fast, answer }), { at });
  }

  // ---------------------------------------------------------------- why

  /** A step there is more to know about than the trace says. */
  private asks(step: number): boolean {
    if (step < 0 || this.run.isBuild(step)) return false;
    const code = this.run.codeAt(step);
    return (
      code === TraceCode.Pick ||
      code === TraceCode.Try ||
      code === TraceCode.Dead
    );
  }
  private known(
    step: number,
    playing: boolean,
  ): Pick<ReplayState, "answer" | "asking"> {
    return {
      answer: this.answers.get(step) ?? null,
      asking: !playing && this.asks(step) && !this.answers.has(step),
    };
  }

  /** One question at a time: the step it is held at, or else a failure that is coming. */
  private askNext(): void {
    if (this.busy || this.closed) return;
    const { moment } = this;
    const { playing } = this.now.read();
    const held = !playing && !this.dragging && this.asks(moment.step);
    const step =
      held && !this.answers.has(moment.step)
        ? moment.step
        : this.ahead.find((s) => !this.answers.has(s));
    if (step === undefined) return;
    this.busy = true;
    const { question, counts } = this.questionAt(step);
    void this.ask(question).then((answer) => {
      this.busy = false;
      // The trace has the words left too. An answer that has others is about some other run.
      const agrees =
        answer !== null &&
        answer.counts.length === counts.length &&
        answer.counts.every((n, slot) => n === counts[slot]);
      this.answers.set(step, agrees ? answer : null);
      this.heard(step);
      this.askNext();
    });
  }

  private heard(step: number): void {
    const now = this.now.read();
    if (this.moment.step !== step || now.fast || this.closed) return;
    this.now.set({ ...now, ...this.known(step, now.playing) });
    if (this.answers.get(step)?.cause != null)
      this.show(this.moment, false, this.still ? "once" : "ease");
  }

  private questionAt(step: number): {
    question: StepQuestion;
    counts: Int32Array;
  } {
    const fill = this.run.fill!;
    const at = step - this.run.lead;
    const { code, slot, word } = fill.stepAt(at);
    const { counts, decided } = fill.stateAfter(at);
    const said: StepQuestion["decided"][number][] = [];
    for (let d = decided; d !== null; d = d.under)
      said.push({ entry: d.slot, word: fill.words[d.word]!, out: d.out });
    return {
      counts,
      question: {
        decided: said.reverse(),
        entry: slot,
        limit: WORDS,
        ...(code === TraceCode.Dead && { failed: fill.words[word]! }),
      },
    };
  }
}
