// The kiln board's painter (fired.ts decides, this draws): the whole board in one canvas, every
// glaze composited once into a sprite and cached, so a frame is a drawImage a tile, an animal and a
// glyph. The porcelain is the shipped stills: the tile's four (kiln/, as the SVG tiles laid them before)
// and each animal's five (animals/, Fable's post.glazed): bisque, the colour under the mask, the
// deep glaze under the shade, the satin over both.
//
// Measured on the prototype (proto/porcelain-board): an SVG node per tile cannot hold a 225-tile
// wave on a mid phone (56 ms a frame at a 4x CPU throttle); one canvas with each glaze a cached
// sprite can.
import { rebusAround } from "../../grid/parts/rebusFace";
import { ANIMALS } from "./animals";
import type { AnimalPose, BandTile, KilnFrame, KilnTile } from "./fired";
import { SATIN, deepOf, guardOf, hexOf, parseRgb, thinOf } from "./kilnColor";
import type { Rgb } from "./kilnColor";

/** The tile's render (kiln/tile.py): half its side, its corner, the frame it is drawn in, how it
 * grows and leans up, and where its shadow lies. */
const HALF = 0.47;
const RC = 0.11;
const FRAME = 1.6;
const GROW = 0.12;
const LEAN = { x: -0.03, y: -0.06 };
const CAST = 0.13;
/** A wave tile's glaze is cached at this many levels. */
const STEPS = 12;
/** A figure's shading runs this far toward the deep glaze; its shadow lies at this much. */
const SHADE = 0.9;
const FIGURE_SHADOW = 0.6;
/** Where two bands meet on a figure they run into each other over this share of its width. */
const BAND_SOFT = 0.07;
/** The glaze runs down a figure with a soft edge this share of its height. */
const POUR_SOFT = 0.22;

export interface TileStills {
  readonly bisque: CanvasImageSource;
  readonly shade: CanvasImageSource;
  readonly sheen: CanvasImageSource;
  readonly shadow: CanvasImageSource;
}

export interface FigureStills {
  readonly bisque: HTMLImageElement;
  readonly mask: HTMLImageElement;
  readonly shade: HTMLImageElement;
  readonly sheen: HTMLImageElement;
  readonly shadow: HTMLImageElement;
  readonly thrown: HTMLImageElement | null;
}

/** The board's paint, read from its tokens once. */
export interface Paint {
  readonly cellFill: string;
  readonly stroke: string;
  readonly blockFill: string;
  readonly letterInk: string;
  readonly numInk: string;
  readonly ground: string;
  readonly frameInk: string;
  readonly tileInk: string;
  readonly sans: string;
  /** Any CSS colour (a token, a var()) as sRGB. */
  readonly rgb: (css: string) => Rgb;
}

/** The board's paint from the element it is drawn in. */
export function paintFrom(el: HTMLElement): Paint {
  const probe = document.createElement("span");
  probe.style.display = "none";
  const pixel = document.createElement("canvas");
  pixel.width = 1;
  pixel.height = 1;
  const px = pixel.getContext("2d", { willReadFrequently: true });
  const cache = new Map<string, Rgb>();
  // Resolved against the board's own element, so a token or var() reads as it paints there.
  const computed = (c: string): string => {
    if (!probe.isConnected) el.appendChild(probe);
    probe.style.color = "";
    probe.style.color = c;
    const out = getComputedStyle(probe).color;
    probe.remove();
    return out;
  };
  const rgb = (css: string): Rgb => {
    let out = cache.get(css);
    if (out !== undefined) return out;
    const c = computed(css);
    out = parseRgb(c) ?? undefined;
    if (out === undefined && px !== null) {
      // A colour the parse does not read (oklch, color()): let the canvas resolve it.
      px.clearRect(0, 0, 1, 1);
      px.fillStyle = c;
      px.fillRect(0, 0, 1, 1);
      const d = px.getImageData(0, 0, 1, 1).data;
      out = [d[0]! / 255, d[1]! / 255, d[2]! / 255];
    }
    cache.set(css, out ?? [0.5, 0.5, 0.5]);
    return out ?? [0.5, 0.5, 0.5];
  };
  const tok = getComputedStyle(el);
  const v = (name: string, fallback: string) => {
    const raw = tok.getPropertyValue(name).trim();
    return raw === "" ? fallback : computed(raw);
  };
  const paint: Paint = {
    cellFill: v("--cell-default", "white"),
    stroke: v("--stroke", "silver"),
    blockFill: v("--cell-block", "black"),
    letterInk: v("--letter", "black"),
    numInk: v("--clue-number", "dimgray"),
    ground: v(
      "--tr-ground",
      computed("var(--eg-ground, var(--color-panel, white))"),
    ),
    frameInk: v("--board-frame", v("--stroke", "silver")),
    tileInk: v("--tr-tile-ink", "black"),
    sans: tok.getPropertyValue("--font-sans").trim() || "sans-serif",
    rgb,
  };
  return paint;
}

export interface Board {
  readonly cols: number;
  readonly rows: number;
  readonly blocks: ReadonlySet<number>;
  readonly numbers: ReadonlyMap<number, number>;
  readonly letters: ReadonlyMap<number, string>;
  /** Who wrote each square: the wash's colour. */
  readonly writers: ReadonlyMap<number, string> | null;
  readonly colorOf: (userId: string | null) => string;
}

/** Where the board sits in the canvas, in device px: its top left and a square's side. */
export interface Place {
  readonly x: number;
  readonly y: number;
  readonly u: number;
}

/** A single letter's size and baseline, in squares: on the flat board, and on a tile, which sits it
 * higher. A rebus sets round it on the solve board's ladder (design/solve/REBUS.md R24). */
const FLAT_LETTER = { size: 0.6, baseline: 0.89 };
const TILE_LETTER = { size: 0.6, baseline: 0.79 };
/** A letter's sprite is this many squares wide. */
const GLYPH_FRAME = 1.2;

const make = (w: number, h: number): HTMLCanvasElement => {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  return c;
};

/** Each still's opaque rows, for the pour: the top of the figure and its height, as shares. */
function rowsOf(img: HTMLImageElement): { top: number; span: number } {
  const n = 64;
  const c = make(n, n);
  const g = c.getContext("2d", { willReadFrequently: true });
  if (g === null) return { top: 0.15, span: 0.55 };
  g.drawImage(img, 0, 0, n, n);
  const d = g.getImageData(0, 0, n, n).data;
  let lo = n;
  let hi = 0;
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++)
      if (d[(y * n + x) * 4 + 3]! > 12) {
        lo = Math.min(lo, y);
        hi = Math.max(hi, y);
      }
  return lo > hi
    ? { top: 0.15, span: 0.55 }
    : { top: lo / n, span: (hi - lo + 1) / n };
}

interface Rect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

const grow = (r: Rect, side: number, below: number): Rect => ({
  x: r.x - side,
  y: r.y - side,
  w: r.w + 2 * side,
  h: r.h + side + below,
});

const union = (a: Rect, c: Rect): Rect => {
  const x = Math.min(a.x, c.x);
  const y = Math.min(a.y, c.y);
  return {
    x,
    y,
    w: Math.max(a.x + a.w, c.x + c.w) - x,
    h: Math.max(a.y + a.h, c.y + c.h) - y,
  };
};

/** A cached layer's `from` rect drawn at `to`, clipped to the layer. */
function blit(
  g: CanvasRenderingContext2D,
  layer: HTMLCanvasElement,
  from: Rect,
  to: Rect,
): void {
  const x = Math.max(0, Math.floor(from.x));
  const y = Math.max(0, Math.floor(from.y));
  const w = Math.min(layer.width - x, Math.ceil(from.w));
  const h = Math.min(layer.height - y, Math.ceil(from.h));
  if (w <= 0 || h <= 0) return;
  g.drawImage(
    layer,
    x,
    y,
    w,
    h,
    x + (to.x - from.x),
    y + (to.y - from.y),
    w,
    h,
  );
}

/** Draws kiln frames. One per canvas; its caches live as long as the size and paint do. */
export class KilnPainter {
  private sprites = new Map<string, HTMLCanvasElement>();
  private figures = new Map<string, HTMLCanvasElement>();
  private glyphs = new Map<string, HTMLCanvasElement>();
  private pours = new Map<string, { top: number; span: number }>();
  private base: HTMLCanvasElement | null = null;
  private text: HTMLCanvasElement | null = null;
  private key = "";
  /** What the last frame drew over, device px: the next frame clears only that and its own. */
  private dirty: Rect | null = null;

  constructor(
    private readonly tile: TileStills,
    private readonly figure: (kind: string) => FigureStills | null,
  ) {}

  /** Forget every cache: a new size or a new paint. */
  private reset(key: string): void {
    if (key === this.key) return;
    this.key = key;
    this.sprites.clear();
    this.figures.clear();
    this.glyphs.clear();
    this.base = null;
    this.text = null;
    this.dirty = null;
  }

  /** A glaze's colours as the porcelain wears them: guarded, and thinned for the board's own. */
  private glazeHex(paint: Paint, colors: readonly string[], thin: boolean) {
    return colors.map((c) => {
      const g = guardOf(paint.rgb(c));
      return hexOf(thin ? thinOf(g) : g);
    });
  }

  /** One tile's face: bisque, its glaze clipped to the tile, the shading and the satin over it. */
  private face(
    paint: Paint,
    u: number,
    t: KilnTile,
    letter = "",
  ): HTMLCanvasElement {
    if (letter !== "") {
      // The face with its letter set on it, once per glaze and letter: a tile is one draw.
      const plain = this.face(paint, u, t);
      const k = `${this.faceKey(paint, t)}#${letter}`;
      let s = this.sprites.get(k);
      if (s !== undefined) return s;
      s = make(plain.width, plain.height);
      const g = s.getContext("2d")!;
      g.drawImage(plain, 0, 0);
      const unit = plain.width / FRAME;
      g.setTransform(unit, 0, 0, unit, plain.width / 2, plain.height / 2);
      g.drawImage(
        this.glyph(paint, u, letter, false),
        -0.5,
        -0.5,
        GLYPH_FRAME,
        GLYPH_FRAME,
      );
      this.sprites.set(k, s);
      return s;
    }
    const glaze =
      t.colors.length === 0 ? 0 : Math.round(t.glaze * STEPS) / STEPS;
    const hex =
      glaze > 0 ? this.glazeHex(paint, t.colors, t.thin === true) : [];
    const k = this.faceKey(paint, t);
    let s = this.sprites.get(k);
    if (s !== undefined) return s;
    const px = Math.ceil(FRAME * u * (1 + GROW));
    s = make(px, px);
    const g = s.getContext("2d")!;
    const unit = px / FRAME;
    g.setTransform(unit, 0, 0, unit, px / 2, px / 2);
    g.imageSmoothingQuality = "high";
    g.drawImage(this.tile.bisque, -FRAME / 2, -FRAME / 2, FRAME, FRAME);
    if (glaze > 0) {
      g.save();
      g.beginPath();
      g.roundRect(-HALF, -HALF, HALF * 2, HALF * 2, RC);
      g.clip();
      g.globalAlpha = glaze;
      if (hex.length === 1) {
        g.fillStyle = hex[0]!;
        g.fillRect(-HALF, -HALF, HALF * 2, HALF * 2);
      } else {
        // Equal diagonal bands, one per person: no one's share larger.
        const lo = -2 * HALF;
        const span = (4 * HALF) / hex.length;
        hex.forEach((col, i) => {
          const p = lo + i * span;
          const q = p + span + 0.004;
          g.fillStyle = col;
          g.beginPath();
          g.moveTo(p + 2, -2);
          g.lineTo(q + 2, -2);
          g.lineTo(q - 2, 2);
          g.lineTo(p - 2, 2);
          g.closePath();
          g.fill();
        });
      }
      g.restore();
      g.globalAlpha = glaze * 0.75;
      g.drawImage(this.tile.shade, -FRAME / 2, -FRAME / 2, FRAME, FRAME);
      g.globalAlpha = glaze;
      g.drawImage(this.tile.sheen, -FRAME / 2, -FRAME / 2, FRAME, FRAME);
    }
    this.sprites.set(k, s);
    return s;
  }

  private faceKey(paint: Paint, t: KilnTile): string {
    const glaze =
      t.colors.length === 0 ? 0 : Math.round(t.glaze * STEPS) / STEPS;
    const hex =
      glaze > 0 ? this.glazeHex(paint, t.colors, t.thin === true) : [];
    return `${hex.join("|")}@${glaze}`;
  }

  /** A letter or a number, set once in the tile's ink at a square's size. */
  private glyph(paint: Paint, u: number, text: string, num: boolean) {
    const k = `${num ? "n" : "l"}${text}`;
    let s = this.glyphs.get(k);
    if (s !== undefined) return s;
    const px = Math.ceil(u * GLYPH_FRAME);
    s = make(px, px);
    const g = s.getContext("2d")!;
    g.fillStyle = paint.tileInk;
    g.setTransform(px, 0, 0, px, 0, 0);
    if (num) {
      g.font = `400 0.2px ${paint.sans}`;
      g.textAlign = "left";
      g.globalAlpha = 0.55;
      g.fillText(text, 0.01, 0.2);
    } else if (text.length > 1) {
      // A rebus sets at the square's own scale, so it fits, and in device px: a canvas rounds the
      // tracking of type set at a fraction of one.
      const unit = px / GLYPH_FRAME;
      const face = rebusAround(text, TILE_LETTER, 600);
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.font = `600 ${face.size * unit}px ${paint.sans}`;
      g.letterSpacing = `${face.tracking * unit}px`;
      g.textAlign = "center";
      face.lines.forEach((line, i) =>
        g.fillText(line, 0.5 * unit, face.baselines[i]! * unit),
      );
    } else {
      g.font = `600 ${TILE_LETTER.size}px ${paint.sans}`;
      g.textAlign = "center";
      g.fillText(text, 0.5, TILE_LETTER.baseline);
    }
    this.glyphs.set(k, s);
    return s;
  }

  /** A figure's glaze, in its colours, in equal bands: the colour under the mask, the deep glaze
   * where the shade says, the satin over both (post.glazed). Bisque not included. */
  private figureGlaze(
    paint: Paint,
    kind: string,
    st: FigureStills,
    colors: readonly string[],
    px: number,
  ): HTMLCanvasElement {
    const rgb = colors.map((c) => guardOf(paint.rgb(c)));
    const k = `${kind}:${px}:${rgb.map(hexOf).join("|")}`;
    let s = this.figures.get(k);
    if (s !== undefined) return s;
    s = make(px, px);
    const g = s.getContext("2d")!;
    g.imageSmoothingQuality = "high";
    const fill = (cols: readonly Rgb[]): string | CanvasGradient => {
      if (cols.length === 1) return hexOf(cols[0]!);
      const span = ANIMALS.kinds[kind]?.glazed ?? [0.2, 0.8];
      const grad = g.createLinearGradient(span[0] * px, 0, span[1] * px, 0);
      const n = cols.length;
      cols.forEach((c, i) => {
        const a = i === 0 ? 0 : i / n + BAND_SOFT / 2;
        const b = i === n - 1 ? 1 : (i + 1) / n - BAND_SOFT / 2;
        grad.addColorStop(Math.min(1, Math.max(0, a)), hexOf(c));
        grad.addColorStop(Math.min(1, Math.max(0, b)), hexOf(c));
      });
      return grad;
    };
    // The colour.
    g.fillStyle = fill(rgb);
    g.fillRect(0, 0, px, px);
    // The deep glaze where the shade says.
    const deep = make(px, px);
    const d = deep.getContext("2d")!;
    d.fillStyle = fill(rgb.map(deepOf));
    d.fillRect(0, 0, px, px);
    d.globalCompositeOperation = "destination-in";
    d.drawImage(st.shade, 0, 0, px, px);
    g.globalAlpha = SHADE;
    g.drawImage(deep, 0, 0);
    // The satin.
    d.globalCompositeOperation = "source-over";
    d.clearRect(0, 0, px, px);
    d.fillStyle = hexOf(SATIN);
    d.fillRect(0, 0, px, px);
    d.globalCompositeOperation = "destination-in";
    d.drawImage(st.sheen, 0, 0, px, px);
    g.globalAlpha = 1;
    g.drawImage(deep, 0, 0);
    // Only where the glaze lies.
    g.globalCompositeOperation = "destination-in";
    g.drawImage(st.mask, 0, 0, px, px);
    g.globalCompositeOperation = "source-over";
    this.figures.set(k, s);
    return s;
  }

  /** The cells, the blocks and the frame, once; the numbers and letters over them, once. */
  private layers(paint: Paint, b: Board, at: Place, w: number, h: number) {
    if (this.base !== null && this.text !== null)
      return { base: this.base, text: this.text };
    const { cols, rows } = b;
    const base = make(w, h);
    const g = base.getContext("2d")!;
    const X = (x: number) => at.x + x * at.u;
    const Y = (y: number) => at.y + y * at.u;
    g.fillStyle = paint.blockFill;
    for (const cell of b.blocks)
      g.fillRect(X(cell % cols), Y(Math.floor(cell / cols)), at.u, at.u);
    g.fillStyle = paint.cellFill;
    for (let cell = 0; cell < cols * rows; cell++)
      if (!b.blocks.has(cell))
        g.fillRect(X(cell % cols), Y(Math.floor(cell / cols)), at.u, at.u);
    g.strokeStyle = paint.stroke;
    g.lineWidth = Math.max(1, 0.017 * at.u);
    g.beginPath();
    for (let cell = 0; cell < cols * rows; cell++)
      if (!b.blocks.has(cell))
        g.rect(X(cell % cols), Y(Math.floor(cell / cols)), at.u, at.u);
    g.stroke();
    g.strokeStyle = paint.frameInk;
    g.lineWidth = 0.05 * at.u;
    g.strokeRect(
      X(-0.015),
      Y(-0.015),
      (cols + 0.03) * at.u,
      (rows + 0.03) * at.u,
    );

    const text = make(w, h);
    const t = text.getContext("2d")!;
    t.fillStyle = paint.numInk;
    t.font = `700 ${0.27 * at.u}px ${paint.sans}`;
    t.textAlign = "left";
    for (const [cell, n] of b.numbers)
      t.fillText(
        String(n),
        X(cell % cols) + 0.06 * at.u,
        Y(Math.floor(cell / cols)) + 0.28 * at.u,
      );
    t.fillStyle = paint.letterInk;
    t.textAlign = "center";
    let font = "";
    for (const [cell, ch] of b.letters) {
      if (b.blocks.has(cell) || ch === "") continue;
      const face = rebusAround(ch, FLAT_LETTER, 500);
      const f = `500 ${face.size * at.u}px ${paint.sans}`;
      if (f !== font) t.font = font = f;
      t.letterSpacing = `${face.tracking * at.u}px`;
      face.lines.forEach((line, i) =>
        t.fillText(
          line,
          X(cell % cols) + 0.5 * at.u,
          Y(Math.floor(cell / cols)) + face.baselines[i]! * at.u,
        ),
      );
    }
    this.base = base;
    this.text = text;
    return { base, text };
  }

  /** One frame. `base` draws the board itself (its cells, wash and letters) under the porcelain;
   * without it only the porcelain and the animals are drawn, over a board already there. `oy`
   * moves the board (the stage's flinch). */
  draw(
    g: CanvasRenderingContext2D,
    paint: Paint,
    b: Board,
    place: Place,
    frame: KilnFrame,
    opts: { base: boolean; oy?: number; key: string },
  ): void {
    const w = g.canvas.width;
    const h = g.canvas.height;
    this.reset(`${opts.key}:${w}x${h}:${place.x},${place.y},${place.u}`);
    const oy = opts.oy ?? 0;
    const at: Place = { ...place, y: place.y + oy };
    const { u } = at;
    const { cols } = b;
    const X = (x: number) => at.x + x * u;
    const Y = (y: number) => at.y + y * u;
    g.setTransform(1, 0, 0, 1, 0, 0);
    // Only the board, a square round it, and whatever stands off it (the band's spare tile, an
    // animal on its way home) is touched: a stage's canvas is mostly empty margin and band.
    const board: Rect = {
      x: at.x - 0.1 * u,
      y: at.y - 0.1 * u,
      w: (cols + 0.2) * u,
      h: (b.rows + 0.2) * u,
    };
    let now = grow(board, u * 0.9, u * (frame.shelf > 0 ? 2.1 : 0.9));
    if (frame.band !== null) {
      const r = FRAME * frame.band.size * u * 0.75;
      now = union(now, {
        x: at.x + frame.band.x * u - r,
        y: at.y + frame.band.y * u - r,
        w: 2 * r,
        h: 2 * r,
      });
    }
    for (const a of frame.animals) {
      const r = FRAME * a.scale * u * 0.8;
      now = union(now, {
        x: at.x + a.x * u - r,
        y: at.y + a.y * u - 1.4 * r,
        w: 2 * r,
        h: 2 * r,
      });
    }
    const clear = this.dirty === null ? now : union(now, this.dirty);
    this.dirty = now;
    g.clearRect(clear.x, clear.y, clear.w, clear.h);
    g.globalAlpha = 1;
    if (opts.base) {
      const { base, text } = this.layers(paint, b, place, w, h);
      const src = { ...board, y: board.y - oy };
      blit(g, base, src, board);
      // The flat mosaic: each square's writer's colour, washed over its face.
      for (let cell = 0; cell < cols * b.rows; cell++) {
        const a = frame.wash(cell);
        if (a <= 0) continue;
        const who = b.writers?.get(cell) ?? null;
        if (who === null) continue;
        g.globalAlpha = Math.min(1, a);
        g.fillStyle = hexOf(paint.rgb(b.colorOf(who)));
        g.fillRect(
          X(cell % cols) + 0.01 * u,
          Y(Math.floor(cell / cols)) + 0.01 * u,
          0.98 * u,
          0.98 * u,
        );
      }
      g.globalAlpha = 1;
      blit(g, text, src, board);
    }
    this.tiles(g, paint, b, at, frame.under, false);
    for (const a of frame.animals) if (!a.over) this.animal(g, paint, at, a);
    // The veil: the board stepped back to the ground, square by square.
    const veils = new Map<number, number[]>();
    for (let cell = 0; cell < cols * b.rows; cell++) {
      const v = Math.round(Math.min(1, frame.veil(cell)) * 100) / 100;
      if (v <= 0) continue;
      const list = veils.get(v) ?? [];
      list.push(cell);
      veils.set(v, list);
    }
    g.fillStyle = paint.ground;
    for (const [v, cells] of veils) {
      g.globalAlpha = v;
      g.beginPath();
      for (const cell of cells)
        g.rect(X(cell % cols), Y(Math.floor(cell / cols)), u, u);
      g.fill();
    }
    g.globalAlpha = 1;
    if (frame.shelf > 0 && frame.animals.some((a) => a.y > b.rows)) {
      // The shelf under a board with no black square to stand on.
      g.fillStyle = paint.stroke;
      g.fillRect(X(0), Y(b.rows + 0.92), cols * u, Math.max(1, 0.03 * u));
    }
    this.tiles(g, paint, b, at, frame.over, true);
    if (frame.band !== null) this.bandTile(g, paint, at, frame.band);
    for (const a of frame.animals) if (a.over) this.animal(g, paint, at, a);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
  }

  private tiles(
    g: CanvasRenderingContext2D,
    paint: Paint,
    b: Board,
    at: Place,
    tiles: readonly KilnTile[],
    shadows: boolean,
  ): void {
    const { u } = at;
    const { cols } = b;
    if (shadows)
      for (const t of tiles) {
        if (t.lift <= 0 || t.opacity <= 0) continue;
        const off = CAST * (t.lift - 1);
        g.setTransform(
          u,
          0,
          0,
          u,
          at.x + ((t.cell % cols) + 0.5 + off) * u,
          at.y + (Math.floor(t.cell / cols) + 0.5 + off) * u,
        );
        g.globalAlpha = t.opacity * t.lift;
        g.drawImage(this.tile.shadow, -FRAME / 2, -FRAME / 2, FRAME, FRAME);
      }
    const sorted = shadows ? [...tiles].sort((a, c) => a.lift - c.lift) : tiles;
    for (const t of sorted) {
      if (t.opacity <= 0) continue;
      const s = (1 + GROW * t.lift) * u;
      const r = (t.turn * Math.PI) / 180;
      const cx = at.x + ((t.cell % cols) + 0.5 + LEAN.x * t.lift) * u;
      const cy = at.y + (Math.floor(t.cell / cols) + 0.5 + LEAN.y * t.lift) * u;
      const cos = Math.cos(r) * s;
      const sin = Math.sin(r) * s;
      g.setTransform(cos, sin, -sin, cos, cx, cy);
      g.globalAlpha = t.opacity;
      const block = b.blocks.has(t.cell);
      const ch = block ? "" : (b.letters.get(t.cell) ?? "");
      g.drawImage(
        this.face(paint, u, t, ch),
        -FRAME / 2,
        -FRAME / 2,
        FRAME,
        FRAME,
      );
      if (block) continue;
      const num = b.numbers.get(t.cell);
      if (num !== undefined)
        g.drawImage(
          this.glyph(paint, u, String(num), true),
          -0.43,
          -0.45,
          1.2,
          1.2,
        );
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
  }

  private bandTile(
    g: CanvasRenderingContext2D,
    paint: Paint,
    at: Place,
    band: BandTile,
  ): void {
    const u = at.u * band.size;
    const off = CAST * (band.lift - 1);
    const cx = at.x + band.x * at.u;
    const cy = at.y + band.y * at.u;
    if (band.lift > 0) {
      g.setTransform(u, 0, 0, u, cx + off * u, cy + off * u);
      g.globalAlpha = band.opacity * band.lift;
      g.drawImage(this.tile.shadow, -FRAME / 2, -FRAME / 2, FRAME, FRAME);
    }
    const s = (1 + GROW * band.lift) * u;
    g.setTransform(
      s,
      0,
      0,
      s,
      cx + LEAN.x * band.lift * u,
      cy + LEAN.y * band.lift * u,
    );
    g.globalAlpha = band.opacity;
    g.drawImage(
      this.face(paint, at.u, {
        cell: -1,
        opacity: 1,
        lift: 0,
        glaze: 0,
        colors: [],
        turn: 0,
      }),
      -FRAME / 2,
      -FRAME / 2,
      FRAME,
      FRAME,
    );
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
  }

  private animal(
    g: CanvasRenderingContext2D,
    paint: Paint,
    at: Place,
    a: AnimalPose,
  ): void {
    if (a.opacity <= 0) return;
    const st = this.figure(a.kind);
    if (st === null) return;
    const size = FRAME * at.u * a.scale;
    const w = size * a.sx;
    const h = size * a.sy;
    const fx = at.x + a.x * at.u;
    const fy = at.y + a.y * at.u;
    const left = fx - w / 2;
    const top = fy - ANIMALS.foot[1] * h;
    g.setTransform(1, 0, 0, 1, 0, 0);
    if (a.shadow > 0) {
      g.globalAlpha = FIGURE_SHADOW * a.shadow * a.opacity;
      g.drawImage(st.shadow, fx - size / 2, fy - size / 2, size, size);
    }
    g.globalAlpha = a.opacity;
    if (a.frame !== null && st.thrown !== null) {
      const { columns, px } = ANIMALS.thrown;
      g.drawImage(
        st.thrown,
        (a.frame % columns) * px,
        Math.floor(a.frame / columns) * px,
        px,
        px,
        left,
        top,
        w,
        h,
      );
      g.globalAlpha = 1;
      return;
    }
    g.drawImage(st.bisque, left, top, w, h);
    if (a.glaze > 0 && a.colors.length > 0) {
      const px = Math.max(16, Math.ceil(FRAME * at.u));
      const glaze = this.figureGlaze(paint, a.kind, st, a.colors, px);
      if (a.pour === null) g.drawImage(glaze, left, top, w, h);
      else {
        // The glaze runs down the figure: its layer cut by a soft edge moving down it.
        let rows = this.pours.get(a.kind);
        if (rows === undefined) {
          rows = rowsOf(st.mask);
          this.pours.set(a.kind, rows);
        }
        const tmp = make(px, px);
        const t = tmp.getContext("2d")!;
        t.drawImage(glaze, 0, 0);
        const soft = POUR_SOFT * rows.span;
        const edge = rows.top + a.pour * (rows.span + soft);
        const grad = t.createLinearGradient(0, 0, 0, px);
        const lo = Math.min(1, Math.max(0, edge - soft));
        const hi = Math.min(1, Math.max(lo, edge));
        grad.addColorStop(0, "black");
        grad.addColorStop(lo, "black");
        grad.addColorStop(hi, "transparent");
        grad.addColorStop(1, "transparent");
        t.globalCompositeOperation = "destination-in";
        t.fillStyle = grad;
        t.fillRect(0, 0, px, px);
        g.drawImage(tmp, left, top, w, h);
      }
    }
    g.globalAlpha = 1;
  }
}
