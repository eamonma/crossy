// The clay a record lies on, and everything that is cut into it or stands on it: for each point of a picture which way
// it faces, how high it stands, how open it lies to the sky, its colour, and how it takes the light. The back of a
// puzzle (bake.ts) is one such picture, and so is a puzzle's sleeve with its record half out of it. Two pictures, a
// byte to a channel. Plain arithmetic and no drawing library, so that the same picture comes out of Swift and Kotlin
// (vectors/long-player/baked.json; design/crews/LONG-PLAYER.md). Pure, and meant for a worker.
import { canCut, cutRound, cutWords, measuredOn } from "./letters";
import type { Stroke } from "./letters";
import type { Piece } from "./line";
import { NOBODY, NUMBERS, coloursOf } from "./numbers";
import type { Colours } from "./numbers";
import type { PlacedWords } from "./plan";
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

/** What only a picture has, and no phone draws: a board laid on a slab, and letters larger than a back's. */
const GLAZE = {
  /** How much of a colour is over the clay, and how far one runs into the next, in squares. */
  over: 0.88,
  runs: 0.14,
  /** How much darker the lines between squares are, and from how many points to a square they show. */
  line: 0.1,
  shows: [5, 14],
} as const;
/** Over this a letter is cut finer, and no deeper than this, or a title is all cutter. */
const LARGE = { from: 44, wide: 0.06, deep: 7 } as const;

/** How far in from its edge a record that lies on something is at its height. */
const BEVEL = 5;

/** The finished board. INV-6: who placed each square, and never a letter. */
export interface Glazed {
  readonly rows: number;
  readonly cols: number;
  /** A row to each, `#` where a square is black. */
  readonly mask: readonly string[];
  readonly squares: readonly (number | null)[];
  /** The slot each of those who placed a square wore. */
  readonly slots: readonly (number | null)[];
}
export interface Record {
  /** Its middle. */
  readonly x: number;
  readonly y: number;
  readonly winding: Parameters<typeof windingOf>[0];
  readonly pieces: readonly Piece[];
  /** It lies on the clay, and is not let into it. */
  readonly loose?: boolean;
}
export interface Sleeve {
  readonly x: number;
  readonly y: number;
  readonly wide: number;
  readonly tall: number;
  /** How high it stands. */
  readonly up: number;
  readonly board: Glazed;
  /** The board's middle, and its longer side. */
  readonly at: readonly [number, number];
  readonly side: number;
}
/** A flat picture to be let in, such as a mark: red, green, blue and how much there is of it, a byte each. */
export interface Inlay {
  readonly wide: number;
  readonly tall: number;
  readonly rgba: Uint8Array;
}

export class Bed {
  private readonly w: number;
  private readonly h: number;
  /** Points to a length, and to a thousandth of the picture's own scale. */
  private readonly k: number;
  private readonly rise: number;
  /** Where 0, 0 is, in points. */
  private readonly ox: number;
  private readonly oy: number;
  private readonly all: Colours;
  /** How high each point stands, its colour and its sheen. */
  private readonly high: Float32Array;
  private readonly coat: Float32Array;
  private readonly near: Float32Array;

  constructor({
    wide,
    tall,
    k,
    rise = k,
    from,
    dark,
    table,
  }: {
    /** In points. */
    readonly wide: number;
    readonly tall: number;
    /** Points to a length. */
    readonly k: number;
    /** Points to a thousandth of a puzzle, where a length is drawn smaller than one. */
    readonly rise?: number;
    /** Where 0, 0 is, in points. */
    readonly from: readonly [number, number];
    readonly dark: boolean;
    /** What everything lies on, `#rrggbb` and matt, where that is not the clay. */
    readonly table?: string | undefined;
  }) {
    [this.w, this.h, this.k, this.rise] = [wide, tall, k, rise];
    [this.ox, this.oy] = from;
    this.all = coloursOf(dark);
    this.high = new Float32Array(wide * tall);
    this.coat = new Float32Array(wide * tall * 4);
    this.near = new Float32Array(wide * tall).fill(FAR);
    const under = rgb(table ?? this.all.clay);
    const sheen = table === undefined ? SHEEN.clay : 0;
    for (let i = 0; i < wide * tall; i += 1) this.lay(i, 1, under, sheen);
  }

  /** The two pictures, when everything is on it. */
  baked(): Omit<Baked, "pin"> {
    const { coat } = this;
    const out = new Uint8Array(coat.length);
    for (let i = 0; i < coat.length; i += 1) out[i] = coat[i]! + 0.5;
    return { wide: this.w, tall: this.h, shape: this.shape(), coat: out };
  }
  private person(slot: number | null): Rgb {
    const { people } = this.all;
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

  /** The disc with its line, its label and its pin, whose middle this gives. */
  record({
    x: cx,
    y: cy,
    winding: given,
    pieces,
    loose = false,
  }: Record): readonly [number, number] | null {
    const { k, high, all } = this;
    const { unknown, placed } = given;
    const winding = windingOf(given);
    const { disc, outer, pitch, label, n, pin } = winding;
    const [black, paper] = [rgb(all.disc), rgb(all.label)];
    const empty = black.map((v) => v * LINE.empty.dark) as unknown as Rgb;
    const people = pieces.map(({ slot }) => this.person(slot));
    const pieceOf = new Uint16Array(placed);
    pieces.forEach(({ from, to }, i) => pieceOf.fill(i, from, to));
    const long = LINE.long * pitch;
    const half = (pitch * LINE.wide) / 2;
    const thin = (pitch * LINE.empty.wide) / 2;
    const [filled, cut] = [placed * long, n * long];
    const hollow = unknown > 0 ? cut - unknown * long : FAR;

    const reach = disc + D.bed.wide + 1 / k;
    this.box(cx - reach, cy - reach, cx + reach, cy + reach, (at, px, py) => {
      const [x, y] = [px - cx, py - cy];
      const d = length(x, y);
      if (!loose) {
        const bed = clamp((disc + D.bed.wide - d) * k + 0.5);
        if (bed === 0) return;
        high[at]! -= D.bed.deep * bed;
      }
      const on = clamp((disc - d) * k + 0.5);
      if (on === 0) return;
      const up = D.up - D.edge.down * smooth(D.edge.from, 1, d / disc);
      high[at]! += on * up * (loose ? smooth(0, BEVEL, disc - d) : 1);
      this.lay(at, on, black, SHEEN.disc);
      const inside = clamp((label - d) * k + 0.5);
      if (inside > 0) {
        high[at]! += LABEL.up * inside;
        this.lay(at, inside, paper, SHEEN.label);
        const { hole } = LABEL;
        const gone = clamp((hole.r - d) * k + 0.5);
        high[at]! -= hole.deep * gone;
        this.lay(at, gone, black, SHEEN.label);
        return;
      }
      // Which turn of the line is nearest, how far along that this is, and how far off its middle.
      let angle = Math.atan2(x, -y);
      if (angle < 0) angle += TURN;
      const turn = Math.round((outer - d) / pitch - angle / TURN);
      if (turn < 0) return;
      const a = angle + turn * TURN;
      const off = Math.abs(d - winding.out(a));
      if (off > half + 1 / k) return;
      const along = outer * a - (pitch * a * a) / (2 * TURN);
      if (along < filled) {
        const piece = pieceOf[Math.min(placed - 1, Math.floor(along / long))]!;
        const { from, to } = pieces[piece]!;
        const e = this.within(
          along - from * long,
          to * long - along,
          off,
          half,
        );
        const share = clamp(e * k + 0.5);
        if (share === 0) return;
        high[at]! -= LINE.deep * round(Math.max(0, e), half);
        this.lay(at, share, people[piece]!, SHEEN.line);
      } else if (along >= hollow && along < cut) {
        const e = this.within(along - hollow, cut - along, off, thin);
        high[at]! -= LINE.empty.deep * round(Math.max(0, e), thin);
        this.lay(at, clamp(e * k + 0.5), empty, SHEEN.empty);
      }
    });
    if (pin !== null) {
      const brass = rgb(all.brass);
      const { r, bed, up, round: domed } = PIN;
      const middle = [pin[0] + cx, pin[1] + cy] as const;
      this.round(...middle, r + bed.wide, () => -bed.deep, null, 0);
      const dome = (t: number): number =>
        up + r * domed * Math.sqrt(1 - t * t * 0.96);
      this.round(...middle, r, dome, brass, SHEEN.line);
      return middle;
    }
    return null;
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
    const { w, h, k, ox, oy } = this;
    const [a, b] = [
      Math.max(0, Math.floor(x0 * k + ox)),
      Math.max(0, Math.floor(y0 * k + oy)),
    ];
    const [c, d] = [
      Math.min(w, Math.ceil(x1 * k + ox)),
      Math.min(h, Math.ceil(y1 * k + oy)),
    ];
    for (let j = b; j < d; j += 1)
      for (let i = a; i < c; i += 1)
        run(j * w + i, (i + 0.5 - ox) / k, (j + 0.5 - oy) / k);
  }

  /** A drop of somebody's colour, as deep for its size as any. */
  drop(x: number, y: number, slot: number | null, r: number = N.drop.r): void {
    const deep = N.drop.deep * (r / N.drop.r);
    const colour = this.person(slot);
    this.round(x, y, r, (t) => -deep * (1 - t * t), colour, SHEEN.drop);
  }

  /** Words cut in, starting and standing at a place or round 0, 0. `face` is of those that no letters are cut for. */
  write(
    { words, high, on }: Pick<PlacedWords, "words" | "high" | "on">,
    face?: OwnFace,
    ink: string = this.all.ink,
  ): void {
    const large = Math.max(0, high - LARGE.from);
    const deep = Math.min(high * CUTTER.deep, LARGE.deep);
    if (!canCut(words)) {
      if (face !== undefined) this.press(high, on, face, rgb(ink), deep);
      return;
    }
    const strokes =
      "r" in on
        ? cutRound(words, high, on)
        : cutWords(words, high).strokes.map((stroke) =>
            stroke.map(([x, y]) => [x + on.x, y + on.y] as const),
          );
    const wide = (high - large) * CUTTER.wide + large * LARGE.wide;
    this.cut(strokes, wide, deep, rgb(ink));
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
  private press(
    high: number,
    on: PlacedWords["on"],
    face: OwnFace,
    ink: Rgb,
    deep: number,
  ): void {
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

  /** The rolled edge every slab has, round the whole of this one. Its corners are cut by whoever draws it. */
  roll(): void {
    const { w, h, high, rise: k } = this;
    const { corner, roll } = slab;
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

  /** A slab that stands on everything so far, with the finished board on it. */
  sleeve({ x, y, wide, tall, up, board, at, side }: Sleeve): void {
    const { high, k } = this;
    const { corner, roll } = slab;
    const clay = rgb(this.all.clay);
    const glaze = this.glaze(board, side, clay);
    this.box(x - 2, y - 2, x + wide + 2, y + tall + 2, (i, px, py) => {
      const a = Math.abs(px - x - wide / 2) - wide / 2 + corner;
      const b = Math.abs(py - y - tall / 2) - tall / 2 + corner;
      const out =
        length(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0);
      const d = corner - out;
      const on = clamp(d * k + 0.5);
      if (on === 0) return;
      const down =
        d < roll.over ? roll.down * (1 - round(Math.max(0, d), roll.over)) : 0;
      high[i]! += (up - down - high[i]!) * on;
      this.lay(i, on, clay, SHEEN.clay);
      if (on === 1) glaze(i, px - at[0], py - at[1]);
    });
  }
  /** One glaze that runs from square to square, and the black squares, about the board's middle. */
  private glaze(
    { rows, cols, mask, squares, slots }: Glazed,
    side: number,
    clay: Rgb,
  ): (at: number, x: number, y: number) => void {
    const { k } = this;
    const black = mask.join("");
    const ink = rgb(this.all.disc);
    const cell = side / Math.max(rows, cols);
    const [wide, tall] = [cols * cell, rows * cell];
    const colours = slots.map((slot) => this.person(slot));
    const melt = (v: number): number =>
      smooth(0.5 - GLAZE.runs / 2, 0.5 + GLAZE.runs / 2, v);
    const inside = (c: number, r: number): boolean =>
      c >= 0 && r >= 0 && c < cols && r < rows;
    const dark = (c: number, r: number): number =>
      inside(c, r) && black[r * cols + c] === "#" ? 1 : 0;
    const mixed: [number, number, number] = [0, 0, 0];
    const shows = GLAZE.line * smooth(...GLAZE.shows, cell * k);
    return (at, x, y) => {
      const on = clamp(
        Math.min(wide / 2 - Math.abs(x), tall / 2 - Math.abs(y)) * k + 0.5,
      );
      if (on === 0) return;
      const gx = (x + wide / 2) / cell;
      const gy = (y + tall / 2) / cell;
      const qx = Math.floor(gx - 0.5);
      const qy = Math.floor(gy - 0.5);
      const mx = melt(gx - 0.5 - qx);
      const my = melt(gy - 0.5 - qy);
      let r = 0;
      let g = 0;
      let b = 0;
      let there = 0;
      let white = 0;
      for (let n = 0; n < 4; n += 1) {
        const c = qx + (n & 1);
        const d = qy + (n >> 1);
        // A black square lends no colour, so none goes grey beside one.
        if (!inside(c, d) || dark(c, d) === 1) continue;
        const w = (n & 1 ? mx : 1 - mx) * (n >> 1 ? my : 1 - my);
        white += w;
        const who = squares[d * cols + c] ?? null;
        if (who === null) continue;
        there += w;
        const p = colours[who]!;
        r += p[0] * w;
        g += p[1] * w;
        b += p[2] * w;
      }
      const a = white > 0 ? (GLAZE.over * there) / white : 0;
      // How near a point is to where four squares meet, and to the line between two.
      const hx = Math.round(gx);
      const hy = Math.round(gy);
      const fx = clamp((gx - hx) * cell * k + 0.5);
      const fy = clamp((gy - hy) * cell * k + 0.5);
      const night =
        (dark(hx - 1, hy - 1) * (1 - fx) + dark(hx, hy - 1) * fx) * (1 - fy) +
        (dark(hx - 1, hy) * (1 - fx) + dark(hx, hy) * fx) * fy;
      const near = Math.min(Math.abs(gx - hx), Math.abs(gy - hy)) * cell * k;
      const line = 1 - (1 - clamp(near)) * shows;
      const bare = (1 - a) * line;
      const its = there > 0 ? (a / there) * line : 0;
      mixed[0] = clay[0] * bare + r * its;
      mixed[1] = clay[1] * bare + g * its;
      mixed[2] = clay[2] * bare + b * its;
      this.lay(at, on, mixed, SHEEN.clay);
      this.lay(at, on * night, ink, SHEEN.clay);
    };
  }
  /** A flat picture let in, `deep` down: its left and top. It is as fine as the bed is. */
  inlay(x: number, y: number, { wide, tall, rgba }: Inlay, deep: number): void {
    const { w, h, k, ox, oy, high } = this;
    const [a, b] = [Math.round(x * k + ox), Math.round(y * k + oy)];
    for (let j = Math.max(0, -b); j < Math.min(tall, h - b); j += 1)
      for (let i = Math.max(0, -a); i < Math.min(wide, w - a); i += 1) {
        const its = (j * wide + i) * 4;
        const there = rgba[its + 3]! / 255;
        if (there === 0) continue;
        const at = (b + j) * w + a + i;
        high[at]! -= deep * there;
        const colour = [rgba[its]!, rgba[its + 1]!, rgba[its + 2]!] as const;
        this.lay(at, there, colour, SHEEN.ink);
      }
  }

  private shape(): Uint8Array<ArrayBuffer> {
    const { w, h, high, rise: k } = this;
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
