// A back baked: for each point of it which way it faces, how high it stands, how open it lies to the sky, its
// colour, and how it takes the light. Two pictures, a byte to a channel, that one small shader lights as the puzzle
// is turned. Plain arithmetic and no drawing library, so that the same picture comes out of Swift and Kotlin
// (vectors/long-player/baked.json; design/crews/LONG-PLAYER.md). Pure, and meant for a worker.
import { cutRound, cutWords, measuredOn } from "./letters";
import type { Stroke } from "./letters";
import { NOBODY, NUMBERS, coloursOf } from "./numbers";
import type { PlacedWords, Plan } from "./plan";
import { windingOf } from "./winding";

/** Words drawn in the phone's own face: how much of each point of a box is ink, 0 to 255. */
export interface OwnFace {
  readonly words: string;
  readonly high: number;
  /** Points to a length, and the box in points. */
  readonly k: number;
  readonly wide: number;
  readonly tall: number;
  /** Where the words start and stand in it, in points. */
  readonly x: number;
  readonly y: number;
  /** How wide the words are, as a length. */
  readonly width: number;
  readonly ink: Uint8Array;
}
export interface Baked {
  readonly wide: number;
  readonly tall: number;
  /** Facing right, facing up, how high, how open. */
  readonly shape: Uint8Array<ArrayBuffer>;
  /** Red, green, blue, sheen. */
  readonly coat: Uint8Array<ArrayBuffer>;
  /** The brass pin, from the middle and as shares of the longer side: across, down, its radius. Null for none. */
  readonly pin: readonly [number, number, number] | null;
}

const { slab, disc: D, line: LINE, label: LABEL, names: N, pin: PIN } = NUMBERS;
const { sheen: SHEEN, cutter: CUTTER, baked: B } = NUMBERS;
const TURN = Math.PI * 2;
const FAR = 1e9;

const clamp = (v: number, a = 0, b = 1): number => (v < a ? a : v > b ? b : v);
const smooth = (a: number, b: number, v: number): number => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** The section of a round-nosed cutter, `e` in from its edge: steep at the lips and level along the bottom. */
const round = (e: number, half: number): number => {
  const t = 1 - Math.min(1, e / half);
  return Math.sqrt(1 - t * t);
};
/** Many times quicker than `Math.hypot`, which guards against numbers far larger than these. */
const length = (x: number, y: number): number => Math.sqrt(x * x + y * y);
type Rgb = readonly [number, number, number];
const rgb = (hex: string): Rgb => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
];

export function bake(
  plan: Plan,
  dark: boolean,
  faces: readonly OwnFace[] = [],
  points: number = NUMBERS.points,
): Baked {
  return new Bed(plan, dark, points).bake(faces);
}

class Bed {
  private readonly w: number;
  private readonly h: number;
  /** Points to a length as the plan has it. */
  private readonly k: number;
  /** How high each point stands, its colour and its sheen. */
  private readonly high: Float32Array;
  private readonly coat: Float32Array;
  private readonly near: Float32Array;

  constructor(
    private readonly plan: Plan,
    private readonly dark: boolean,
    private readonly points: number,
  ) {
    this.w = Math.round((plan.wide * points) / 1000);
    this.h = Math.round((plan.tall * points) / 1000);
    this.k = (plan.scale * points) / 1000;
    this.high = new Float32Array(this.w * this.h);
    this.coat = new Float32Array(this.w * this.h * 4);
    this.near = new Float32Array(this.w * this.h).fill(FAR);
  }

  bake(faces: readonly OwnFace[]): Baked {
    const { plan } = this;
    const pin = this.record();
    const ink = rgb(coloursOf(this.dark).ink);
    for (const { x, y, slot } of plan.drops) {
      const { r, deep } = N.drop;
      const colour = this.person(slot);
      this.round(x, y, r, (t) => -deep * (1 - t * t), colour, SHEEN.drop);
    }
    for (const placed of plan.words) {
      const { words, high, on, own } = placed;
      if (own) {
        const face = faces.find((f) => f.words === words && f.high === high);
        if (face !== undefined) this.press(placed, face, ink);
        continue;
      }
      const strokes =
        "r" in on
          ? cutRound(words, high, on)
          : cutWords(words, high).strokes.map((stroke) =>
              stroke.map(([x, y]) => [x + on.x, y + on.y] as const),
            );
      this.cut(strokes, high * CUTTER.wide, high * CUTTER.deep, ink);
    }
    this.roll();
    const { points } = this;
    const share = (v: number): number => (v * this.k) / points;
    return {
      ...{ wide: this.w, tall: this.h, shape: this.shape() },
      coat: this.bytes(),
      pin: pin && [share(pin[0]), share(pin[1]), share(PIN.r)],
    };
  }

  private bytes(): Uint8Array<ArrayBuffer> {
    const { coat } = this;
    const out = new Uint8Array(coat.length);
    for (let i = 0; i < coat.length; i += 1) out[i] = coat[i]! + 0.5;
    return out;
  }
  private person(slot: number | null): Rgb {
    const { people } = coloursOf(this.dark);
    return rgb(people[slot ?? NOBODY] ?? people[NOBODY]!);
  }
  /** Something over a point, `share` of it. */
  private lay(i: number, share: number, colour: Rgb, sheen: number): void {
    const { coat } = this;
    const at = i * 4;
    for (let c = 0; c < 3; c += 1)
      coat[at + c]! += (colour[c]! - coat[at + c]!) * share;
    coat[at + 3]! += (sheen * 255 - coat[at + 3]!) * share;
  }

  /** The clay, and in it the disc with its line, its label and its pin, whose middle this gives. */
  private record(): readonly [number, number] | null {
    const { w, h, k, plan, high } = this;
    const { unknown, placed } = plan.winding;
    const winding = windingOf(plan.winding);
    const { disc, outer, pitch, label, n, pin } = winding;
    const all = coloursOf(this.dark);
    const [clay, black, paper] = [rgb(all.clay), rgb(all.disc), rgb(all.label)];
    const empty = black.map((v) => v * LINE.empty.dark) as unknown as Rgb;
    const people = plan.pieces.map(({ slot }) => this.person(slot));
    const pieceOf = new Uint16Array(placed);
    plan.pieces.forEach(({ from, to }, i) => pieceOf.fill(i, from, to));
    const long = LINE.long * pitch;
    const half = (pitch * LINE.wide) / 2;
    const thin = (pitch * LINE.empty.wide) / 2;
    const [filled, cut] = [placed * long, n * long];
    const hollow = unknown > 0 ? cut - unknown * long : FAR;

    for (let j = 0; j < h; j += 1)
      for (let i = 0; i < w; i += 1) {
        const at = j * w + i;
        this.lay(at, 1, clay, SHEEN.clay);
        const [x, y] = [(i + 0.5 - w / 2) / k, (j + 0.5 - h / 2) / k];
        const d = length(x, y);
        const bed = clamp((disc + D.bed.wide - d) * k + 0.5);
        if (bed === 0) continue;
        high[at]! -= D.bed.deep * bed;
        const on = clamp((disc - d) * k + 0.5);
        if (on === 0) continue;
        high[at]! +=
          on * (D.up - D.edge.down * smooth(D.edge.from, 1, d / disc));
        this.lay(at, on, black, SHEEN.disc);
        const inside = clamp((label - d) * k + 0.5);
        if (inside > 0) {
          high[at]! += LABEL.up * inside;
          this.lay(at, inside, paper, SHEEN.label);
          const { hole } = LABEL;
          const gone = clamp((hole.r - d) * k + 0.5);
          high[at]! -= hole.deep * gone;
          this.lay(at, gone, black, SHEEN.label);
          continue;
        }
        // Which turn of the line is nearest, how far along that this is, and how far off its middle.
        let angle = Math.atan2(x, -y);
        if (angle < 0) angle += TURN;
        const turn = Math.round((outer - d) / pitch - angle / TURN);
        if (turn < 0) continue;
        const a = angle + turn * TURN;
        const off = Math.abs(d - winding.out(a));
        if (off > half + 1 / k) continue;
        const along = outer * a - (pitch * a * a) / (2 * TURN);
        if (along < filled) {
          const piece =
            pieceOf[Math.min(placed - 1, Math.floor(along / long))]!;
          const { from, to } = plan.pieces[piece]!;
          const e = this.within(
            along - from * long,
            to * long - along,
            off,
            half,
          );
          const share = clamp(e * k + 0.5);
          if (share === 0) continue;
          high[at]! -= LINE.deep * round(Math.max(0, e), half);
          this.lay(at, share, people[piece]!, SHEEN.line);
        } else if (along >= hollow && along < cut) {
          const e = this.within(along - hollow, cut - along, off, thin);
          high[at]! -= LINE.empty.deep * round(Math.max(0, e), thin);
          this.lay(at, clamp(e * k + 0.5), empty, SHEEN.empty);
        }
      }
    if (pin !== null) {
      const brass = rgb(all.brass);
      const { r, bed, up, round: domed } = PIN;
      this.round(...pin, r + bed.wide, () => -bed.deep, null, 0);
      const dome = (t: number): number =>
        up + r * domed * Math.sqrt(1 - t * t * 0.96);
      this.round(...pin, r, dome, brass, SHEEN.line);
    }
    return pin;
  }
  /** How far inside a piece of the line a point is: from its two ends, and off its middle. */
  private within(
    start: number,
    end: number,
    off: number,
    half: number,
  ): number {
    const corner = half * 2 * LINE.corner;
    const side = Math.min(start, end) - LINE.gap / 2;
    const [p, q] = [corner - side, corner - (half - off)];
    return p > 0 && q > 0 ? corner - length(p, q) : Math.min(side, half - off);
  }

  /** A round thing. `stands` gives its height from its middle, 0, to its edge, 1. */
  private round(
    x: number,
    y: number,
    r: number,
    stands: (t: number) => number,
    colour: Rgb | null,
    sheen: number,
  ): void {
    const { k } = this;
    this.box(x - r - 2, y - r - 2, x + r + 2, y + r + 2, (at, px, py) => {
      const d = length(px - x, py - y);
      const on = clamp((r - d) * k + 0.5);
      if (on === 0) return;
      this.high[at]! += stands(Math.min(1, d / r)) * on;
      if (colour !== null) this.lay(at, on, colour, sheen);
    });
  }
  private box(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    run: (at: number, x: number, y: number) => void,
  ): void {
    const { w, h, k } = this;
    const [a, b] = [
      Math.max(0, Math.floor(x0 * k + w / 2)),
      Math.max(0, Math.floor(y0 * k + h / 2)),
    ];
    const [c, d] = [
      Math.min(w, Math.ceil(x1 * k + w / 2)),
      Math.min(h, Math.ceil(y1 * k + h / 2)),
    ];
    for (let j = b; j < d; j += 1)
      for (let i = a; i < c; i += 1)
        run(j * w + i, (i + 0.5 - w / 2) / k, (j + 0.5 - h / 2) / k);
  }

  /** The cutter goes along these, once: where two cross it is no deeper. */
  private cut(
    strokes: readonly Stroke[],
    wide: number,
    deep: number,
    ink: Rgb,
  ): void {
    const { near, high, k } = this;
    const half = wide / 2;
    const reach = half + 1 / k;
    const touched: number[] = [];
    for (const stroke of strokes)
      for (let s = 0; s + 1 < stroke.length; s += 1) {
        const [ax, ay] = stroke[s]!;
        const [ex, ey] = stroke[s + 1]!;
        const [bx, by] = [ex - ax, ey - ay];
        const long = bx * bx + by * by;
        this.box(
          Math.min(ax, ex) - reach,
          Math.min(ay, ey) - reach,
          Math.max(ax, ex) + reach,
          Math.max(ay, ey) + reach,
          (at, x, y) => {
            const [px, py] = [x - ax, y - ay];
            const t = long === 0 ? 0 : clamp((px * bx + py * by) / long);
            const d = length(px - bx * t, py - by * t);
            if (d >= reach || d >= near[at]!) return;
            if (near[at] === FAR) touched.push(at);
            near[at] = d;
          },
        );
      }
    for (const at of touched) {
      const e = half - near[at]!;
      near[at] = FAR;
      if (e > 0) high[at]! -= deep * round(e, half);
      this.lay(at, clamp(e * k + 0.5), ink, SHEEN.ink);
    }
  }
  /** Words in the phone's own face, cut as deep. */
  private press({ high, on }: PlacedWords, face: OwnFace, ink: Rgb): void {
    const deep = high * CUTTER.deep;
    /** From the words' start and foot. */
    const at = (x: number, y: number): number => {
      const [i, j] = [
        Math.round(x * face.k + face.x - 0.5),
        Math.round(y * face.k + face.y - 0.5),
      ];
      return i < 0 || j < 0 || i >= face.wide || j >= face.tall
        ? 0
        : face.ink[j * face.wide + i]! / 255;
    };
    const put = (i: number, there: number): void => {
      if (there === 0) return;
      this.high[i]! -= deep * there;
      this.lay(i, smooth(0.25, 0.75, there), ink, SHEEN.ink);
    };
    const [over, under] = [high * 1.4, high * 0.5];
    if (!("r" in on)) {
      const { x, y } = on;
      this.box(x - 4, y - over, x + face.width + 4, y + under, (i, px, py) =>
        put(i, at(px - x, py - y)),
      );
      return;
    }
    const { r, foot } = on;
    const along = measuredOn(on, high);
    const middle = (on.at * Math.PI) / 180;
    const way = foot ? -1 : 1;
    const far = r + over;
    this.box(-far, -far, far, far, (i, px, py) => {
      const d = length(px, py);
      const up = (d - r) * way;
      if (up > over || up < -under) return;
      let turn = Math.atan2(py, px) - middle;
      turn -= Math.round(turn / TURN) * TURN;
      put(i, at(turn * along * way + face.width / 2, -up));
    });
  }

  /** The rolled edge every slab has. Its corners are cut by whoever draws it. */
  private roll(): void {
    const { w, h, points, high } = this;
    const { corner, roll } = slab;
    const k = points / 1000;
    const near = Math.ceil((corner + roll.over) * k);
    for (let j = 0; j < h; j += 1)
      for (let i = 0; i < w; i += 1) {
        if (i === near && j > near && j < h - near) i = w - near;
        const x = Math.abs(i + 0.5 - w / 2) / k - w / 2 / k + corner;
        const y = Math.abs(j + 0.5 - h / 2) / k - h / 2 / k + corner;
        const out =
          length(Math.max(x, 0), Math.max(y, 0)) + Math.min(Math.max(x, y), 0);
        const d = corner - out;
        if (d < roll.over)
          high[j * w + i]! -=
            roll.down * (1 - round(Math.max(0, d), roll.over));
      }
  }

  private shape(): Uint8Array<ArrayBuffer> {
    const { w, h, high } = this;
    const k = this.points / 1000;
    const about = blurred(high, w, h, Math.round(B.open.blur * k));
    const out = new Uint8Array(w * h * 4);
    for (let j = 0; j < h; j += 1)
      for (let i = 0; i < w; i += 1) {
        const at = j * w + i;
        const [l, r] = [i > 0 ? at - 1 : at, i < w - 1 ? at + 1 : at];
        const [u, d] = [j > 0 ? at - w : at, j < h - 1 ? at + w : at];
        const right = ((high[l]! - high[r]!) * k) / (r - l);
        const up = ((high[d]! - high[u]!) * k * w) / (d - u);
        const n = B.facing / Math.sqrt(right * right + up * up + 1);
        const { open } = B;
        const sky = clamp(
          1 - (about[at]! - high[at]!) / open.over,
          open.least,
          open.most,
        );
        out[at * 4] = Math.round(right * n) + 128;
        out[at * 4 + 1] = Math.round(up * n) + 128;
        out[at * 4 + 2] = Math.round(
          clamp((high[at]! + B.high.under) * B.high.times, 0, 255),
        );
        out[at * 4 + 3] = Math.round(sky * open.times);
      }
    return out;
  }
}

/** Three passes of a box, which are near enough to a gaussian. */
function blurred(
  from: Float32Array,
  w: number,
  h: number,
  r: number,
): Float32Array {
  let a = Float32Array.from(from);
  let b = new Float32Array(from.length);
  const share = 1 / (2 * r + 1);
  for (let pass = 0; pass < 3; pass += 1) {
    for (let j = 0; j < h; j += 1) {
      const [first, last] = [j * w, j * w + w - 1];
      let sum = a[first]! * (r + 1);
      for (let p = 1; p <= r; p += 1) sum += a[Math.min(last, first + p)]!;
      for (let at = first; at <= last; at += 1) {
        b[at] = sum * share;
        sum += a[Math.min(last, at + r + 1)]! - a[Math.max(first, at - r)]!;
      }
    }
    [a, b] = [b, a];
    // Down, a row at a time, so that memory is read in order.
    const sum = new Float32Array(w);
    for (let q = -r; q <= r; q += 1) {
      const row = clamp(q, 0, h - 1) * w;
      for (let i = 0; i < w; i += 1) sum[i]! += a[row + i]!;
    }
    for (let j = 0; j < h; j += 1) {
      const [add, off] = [
        Math.min(h - 1, j + r + 1) * w,
        Math.max(0, j - r) * w,
      ];
      for (let i = 0; i < w; i += 1) {
        b[j * w + i] = sum[i]! * share;
        sum[i]! += a[add + i]! - a[off + i]!;
      }
    }
    [a, b] = [b, a];
  }
  return a;
}
