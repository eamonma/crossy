// Plays a fill's story into a scene. While the search runs it follows close behind it; once the
// search is over it plays what is left in a given time, slowly where a letter went in for good.
import { TraceCode } from "@crossy/studio-desk";
import type { FillStory } from "@crossy/studio-desk";
import type { Scene } from "./scene";

/** How far behind the search the letters are, in milliseconds: near enough to be live, far enough
 * for a letter to come in and go out as one movement. */
const BEHIND_MS = 420;
/** Between one letter of a word and the next. */
const LETTER_MS = 20;

export class LetterPlay {
  /** The next step to play. */
  at = 0;
  private due: Float64Array | null = null;
  private dueFrom = 0;
  private clock = 0;
  private owed = 0;

  constructor(
    readonly story: FillStory,
    private readonly scene: Scene,
    /** Squares that already hold a letter of the puzzle's own: they are not autofill's to draw. */
    private readonly skip: ReadonlySet<number> = new Set(),
  ) {}

  /** Go straight to where the search is now, with no movement. */
  jump(): void {
    this.at = this.story.steps;
    this.owed = 0;
    this.scene.setLetters(this.story.now().filter(([q]) => !this.skip.has(q)));
  }

  get done(): boolean {
    return this.due !== null && this.at >= this.story.steps;
  }

  /** Follow a search that is still running. */
  follow(dt: number): void {
    const behind = this.story.steps - this.at;
    this.owed += behind * (1 - Math.exp(-dt / BEHIND_MS));
    // The last few would never come due: they are taken one a frame.
    const take = Math.min(behind, Math.max(this.owed, behind > 0 ? 0.2 : 0));
    for (let i = 0; i < Math.floor(take); i++) this.play(false);
    this.owed = take - Math.floor(take);
  }

  /** The search is over: play what is left in this long. */
  finish(ms: number): void {
    this.dueFrom = this.at;
    this.due = this.story.schedule(this.at, ms);
    this.clock = 0;
  }
  /** Go on with the last steps. */
  tick(dt: number): void {
    if (this.due === null) return;
    this.clock += dt;
    while (
      this.at < this.story.steps &&
      this.due[this.at - this.dueFrom]! <= this.clock
    )
      this.play(true);
  }

  /** Letters this play has still to put in for good. */
  get left(): number {
    const { story } = this;
    let left = 0;
    for (let q = 0; q < story.rows * story.cols; q++)
      if (story.settledAt(q) >= this.at) left++;
    return left;
  }

  /** One step, into the scene. `known`: the search is over, so which letters last is known. */
  private play(known: boolean): void {
    const { story, scene, skip } = this;
    const step = this.at++;
    const { code, slot, word } = story.stepAt(step);
    const changes = story.changesAt(step).filter(([q]) => !skip.has(q));
    if (code === TraceCode.Dead) {
      const { squares } = story.slots[slot]!;
      scene.whisper(squares, word, known ? 0.34 : 0.26);
      return;
    }
    if (changes.length === 0) return;
    const lasts = known && changes.some(([q]) => story.settledAt(q) === step);
    if (!lasts) {
      for (const [square, letter] of changes) scene.write(square, letter);
      return;
    }
    // The word itself first, a letter after another. Then the letters it settled in the entries
    // that cross it, nearest first.
    const own = story.slots[slot]?.squares ?? [];
    scene.shine(own, 1);
    for (const [square, letter] of changes) {
      const i = own.indexOf(square);
      if (i >= 0) {
        scene.write(square, letter, i * LETTER_MS);
        continue;
      }
      const away = Math.min(
        ...own.map(
          (q) =>
            Math.abs((q % story.cols) - (square % story.cols)) +
            Math.abs(
              Math.floor(q / story.cols) - Math.floor(square / story.cols),
            ),
        ),
      );
      scene.write(square, letter, 60 + Math.min(away, 8) * LETTER_MS);
      scene.shine([square], 0.55);
    }
  }
}
