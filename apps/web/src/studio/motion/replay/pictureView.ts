// A picture on its way to the next: every square moves from where it is to where it should be, so a
// step may come at any time, forward or back, and nothing jumps. No page: paintPicture.ts draws it.
import type { Shape } from "../../../grid/units";
import type { Count, Picture } from "./picture";

/** Between one letter of a word and the next. */
const LETTER_MS = 45;
/** The way a change went is shown before the entry it left with no words, and that one last. */
const BETWEEN_AT = 240;
const DEAD_AT = 760;
/** A long time: every ease is at its end. */
const SETTLED = 1e6;

const LAYERS = [
  "ink",
  "heat",
  "black",
  "theme",
  "hand",
  "between",
  "dead",
] as const;
type Layer = (typeof LAYERS)[number];

/** A count as it stands now. */
export interface CountNow {
  readonly count: Count;
  readonly words: number;
  /** How far in it is, and for the square where words ran out, how far the red is. */
  readonly ink: number;
  readonly red: number;
}

const share = (age: number, from: number, ms: number): number =>
  Math.min(1, Math.max(0, (age - from) / ms));
export const easeOut = (t: number): number => 1 - (1 - t) ** 3;

export class PictureView {
  picture: Picture;
  /** By square and layer, nought to one. */
  readonly now: Record<Layer, Float32Array>;
  readonly letter: Uint8Array;
  /** Where words ran out while steps went by too fast to show. */
  readonly spark: Float32Array;
  private readonly to: Record<Layer, Float32Array>;
  private readonly delay: Float32Array;
  private age = SETTLED;

  constructor(
    readonly shape: Shape,
    first: Picture,
  ) {
    const squares = shape.cols * shape.rows;
    const layers = () =>
      Object.fromEntries(
        LAYERS.map((layer) => [layer, new Float32Array(squares)]),
      ) as Record<Layer, Float32Array>;
    this.now = layers();
    this.to = layers();
    this.letter = new Uint8Array(squares);
    this.spark = new Float32Array(squares);
    this.delay = new Float32Array(squares);
    this.picture = first;
    this.show(first, { at: "once" });
  }

  /** `once`: with no movement. */
  show(picture: Picture, { at = "ease" }: { at?: "ease" | "once" } = {}): void {
    const { to, delay } = this;
    this.picture = picture;
    this.age = at === "once" ? SETTLED : 0;
    delay.fill(0);
    picture.letters.forEach((code, q) => (to.ink[q] = code === 0 ? 0 : 1));
    to.heat.set(picture.heat);
    picture.black.forEach((black, q) => (to.black[q] = black));
    for (const layer of ["theme", "hand", "between", "dead"] as const) {
      to[layer].fill(0);
      for (const q of picture[layer]) to[layer][q] = 1;
    }
    if (picture.written)
      picture.hand.forEach((q, i) => (delay[q] = i * LETTER_MS));
    if (at !== "once") return;
    for (const layer of LAYERS) this.now[layer].set(to[layer]);
    this.letter.set(picture.letters);
    this.spark.fill(0);
  }

  /** Words ran out here a moment ago. */
  flash(square: number): void {
    if (square >= 0)
      this.spark[square] = Math.min(1, this.spark[square]! + 0.75);
  }

  tick(ms: number): void {
    const { now, to, picture } = this;
    this.age += ms;
    const move = (layer: Layer, q: number, over: number) => {
      const [is, wants] = [now[layer][q]!, to[layer][q]!];
      const left = wants - is;
      if (left === 0) return;
      now[layer][q] =
        Math.abs(left) < 0.01 ? wants : is + left * (1 - Math.exp(-ms / over));
    };
    for (let q = 0; q < this.letter.length; q++) {
      if (this.age >= this.delay[q]!) {
        const letter = picture.letters[q]!;
        if (letter !== 0 && this.letter[q] !== letter) {
          this.letter[q] = letter;
          now.ink[q] = 0.15;
        }
        move("ink", q, 60);
      }
      move("hand", q, 70);
      move("heat", q, 150);
      move("black", q, 70);
      move("theme", q, 110);
      // Each waits its turn to come, and goes at once.
      if (this.age >= BETWEEN_AT || to.between[q] === 0) move("between", q, 90);
      if (
        this.age >= DEAD_AT ||
        picture.counts.length === 0 ||
        to.dead[q] === 0
      )
        move("dead", q, 70);
      const spark = this.spark[q]!;
      if (spark > 0)
        this.spark[q] = spark < 0.02 ? 0 : spark * Math.exp(-ms / 420);
    }
  }

  counts(): CountNow[] {
    return this.picture.counts.flatMap((count): CountNow[] => {
      const { delay, ms, from = count.to, to } = count;
      const ink = share(this.age, delay - 120, 140);
      if (ink === 0) return [];
      const left = (1 - easeOut(share(this.age, delay, ms))) ** 2;
      const red =
        count.kind === "none" ? share(this.age, delay + ms * 0.7, 160) : 0;
      return [{ count, words: Math.round(to + (from - to) * left), ink, red }];
    });
  }
}
