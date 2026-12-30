// A later fill, live: its letters as they are tried, or a heat map of how few words fit.
import type { Shape } from "../../grid/units";
import type { TraceChunk, TraceLog } from "../contracts";
import { FillStory } from "@crossy/studio-desk";
import { LetterPlay } from "./letterPlay";
import { Scene } from "./scene";

/** How often the heat map is worked out. It eases from one to the next. */
const HEAT_MS = 100;
/** Past this many words an entry is not hard: its squares are clear. */
const MANY = 6000;

/** How dark a square is for this many words, nought to one. By powers of ten, since the step from
 * 20 words to 2 matters and the one from 2,000 to 1,000 does not. */
export const heatOf = (words: number): number =>
  words <= 0 ? 0 : Math.max(0, 1 - Math.log10(words) / Math.log10(MANY));

export class Following {
  readonly scene: Scene;
  private readonly story = new FillStory();
  private readonly play: LetterPlay;
  private read = 0;
  private sinceHeat = HEAT_MS;

  constructor(
    shape: Shape,
    private readonly log: TraceLog,
    own: ReadonlyMap<number, string>,
    private readonly heat: boolean,
  ) {
    this.scene = new Scene(shape);
    this.scene.own = own;
    this.play = new LetterPlay(this.story, this.scene, new Set(own.keys()));
    this.take();
    this.scene.numbers = this.story.numbers;
    // It is only shown once it has been at work a while, so it starts from where the search is.
    this.play.jump();
  }

  private take(): void {
    const { chunks } = this.log;
    while (this.read < chunks.length)
      this.story.feed(chunks[this.read++] as TraceChunk);
  }

  tick(ms: number): void {
    this.take();
    this.play.follow(ms);
    this.sinceHeat += ms;
    if (this.heat && this.sinceHeat >= HEAT_MS) {
      this.sinceHeat = 0;
      const { scene, story } = this;
      for (let q = 0; q < scene.heatTo.length; q++) {
        scene.heatTo[q] = scene.own.has(q) ? 0 : heatOf(story.wordsAt(q));
        scene.failures[q] = story.failuresAt(q);
      }
    }
    this.scene.step(ms);
  }
}
