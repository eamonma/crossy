// Prototype, throwaway: the same board as Board.tsx drawn into one canvas, for the cost of 225
// tiles. The same four stills and geometry as the shipped porcelain (Porcelain.tsx). Each glaze
// (its colours, at a glaze level in twelfths) is composited once into a sprite at the board's
// pixel size; a frame is then one drawImage a tile, its letter, and the squares under them, with
// every font and paint token set once.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Puzzle } from "../../domain/types";
import bisqueUrl from "../../endgame/titles/kiln/bisque.webp";
import shadeUrl from "../../endgame/titles/kiln/shade.webp";
import sheenUrl from "../../endgame/titles/kiln/sheen.webp";
import shadowUrl from "../../endgame/titles/kiln/shadow.webp";
import type { Tile } from "../../endgame/titles/glaze";
import type { Frame } from "./directions";

const HALF = 0.47;
const RC = 0.11;
const FRAME = 1.6;
const GROW = 0.12;
const LEAN = { x: -0.03, y: -0.06 };
const CAST = 0.13;
const PAD = 0.03;
/** Glaze levels a sprite is cached at. */
const STEPS = 12;

interface Stills {
  bisque: HTMLImageElement;
  shade: HTMLImageElement;
  sheen: HTMLImageElement;
  shadow: HTMLImageElement;
}

let stills: Promise<Stills> | null = null;
function loadStills(): Promise<Stills> {
  if (stills !== null) return stills;
  const one = (src: string) =>
    new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = src;
    });
  stills = Promise.all([
    one(bisqueUrl),
    one(shadeUrl),
    one(sheenUrl),
    one(shadowUrl),
  ]).then(([bisque, shade, sheen, shadow]) => ({
    bisque,
    shade,
    sheen,
    shadow,
  }));
  return stills;
}

interface Paint {
  of: (c: string) => string;
  cellFill: string;
  stroke: string;
  blockFill: string;
  letterInk: string;
  numInk: string;
  ground: string;
  frameInk: string;
  tileInk: string;
  sans: string;
}

/** The board's paint tokens and a resolver for any CSS colour (a token, color-mix), read once. */
function paintOf(el: HTMLElement): Paint {
  const cache = new Map<string, string>();
  const probe = document.createElement("span");
  probe.style.display = "none";
  (el.parentElement ?? el).appendChild(probe);
  const of = (c: string) => {
    let out = cache.get(c);
    if (out === undefined) {
      probe.style.color = "";
      probe.style.color = c;
      out = getComputedStyle(probe).color;
      cache.set(c, out);
    }
    return out;
  };
  const tok = getComputedStyle(el);
  const v = (name: string) =>
    of(tok.getPropertyValue(name).trim() || "transparent");
  return {
    of,
    cellFill: v("--cell-default"),
    stroke: v("--stroke"),
    blockFill: v("--cell-block"),
    letterInk: v("--letter"),
    numInk: v("--clue-number"),
    ground: v("--tr-ground"),
    frameInk: v("--board-frame"),
    tileInk: v("--tr-tile-ink"),
    sans: tok.getPropertyValue("--font-sans").trim() || "sans-serif",
  };
}

/** One tile's face, composited once: bisque, its glaze clipped to the tile, shade and satin. */
function sprite(
  kiln: Stills,
  px: number,
  colors: readonly string[],
  glaze: number,
  of: (c: string) => string,
): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = px;
  c.height = px;
  const g = c.getContext("2d")!;
  const k = px / FRAME;
  g.setTransform(k, 0, 0, k, px / 2, px / 2);
  g.imageSmoothingQuality = "high";
  g.drawImage(kiln.bisque, -FRAME / 2, -FRAME / 2, FRAME, FRAME);
  if (glaze > 0 && colors.length > 0) {
    g.save();
    g.beginPath();
    g.roundRect(-HALF, -HALF, HALF * 2, HALF * 2, RC);
    g.clip();
    g.globalAlpha = glaze;
    if (colors.length === 1) {
      g.fillStyle = of(colors[0]!);
      g.fillRect(-HALF, -HALF, HALF * 2, HALF * 2);
    } else {
      const lo = -2 * HALF;
      const span = (4 * HALF) / colors.length;
      colors.forEach((col, i) => {
        const p = lo + i * span;
        const q = p + span + 0.004;
        g.fillStyle = of(col);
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
    g.drawImage(kiln.shade, -FRAME / 2, -FRAME / 2, FRAME, FRAME);
    g.globalAlpha = glaze;
    g.drawImage(kiln.sheen, -FRAME / 2, -FRAME / 2, FRAME, FRAME);
  }
  return c;
}

const letterSize = (length: number): number =>
  length <= 1 ? 0.6 : length === 2 ? 0.4 : length === 3 ? 0.3 : 0.24;

export function CanvasBoard({
  puzzle,
  letters,
  frame,
  moon,
  dark,
}: {
  puzzle: Puzzle;
  letters: ReadonlyMap<number, string>;
  frame: Frame;
  moon: number;
  dark: boolean;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [kiln, setKiln] = useState<Stills | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0, dpr: 1 });
  useEffect(() => {
    void loadStills().then(setKiln);
  }, []);
  useLayoutEffect(() => {
    const el = canvas.current;
    if (el === null) return;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      setSize({ w: r.width, h: r.height, dpr: window.devicePixelRatio || 1 });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const cache = useRef<{
    key: string;
    paint: Paint;
    sprites: Map<string, HTMLCanvasElement>;
  } | null>(null);

  useLayoutEffect(() => {
    const el = canvas.current;
    if (el === null || kiln === null || size.w === 0) return;
    const pw = Math.round(size.w * size.dpr);
    const ph = Math.round(size.h * size.dpr);
    const { cols, rows } = puzzle;
    const u = pw / (cols + PAD * 2);
    const spritePx = Math.ceil(FRAME * u * (1 + GROW));
    const key = `${dark}:${spritePx}`;
    if (cache.current?.key !== key)
      cache.current = { key, paint: paintOf(el), sprites: new Map() };
    const { paint, sprites } = cache.current;
    const faceOf = (t: Tile): HTMLCanvasElement => {
      const gq = Math.round(t.glaze * STEPS) / STEPS;
      const k = `${t.colors.join("|")}@${gq}`;
      let s = sprites.get(k);
      if (s === undefined) {
        s = sprite(kiln, spritePx, t.colors, gq, paint.of);
        sprites.set(k, s);
      }
      return s;
    };

    if (el.width !== pw) el.width = pw;
    if (el.height !== ph) el.height = ph;
    const g = el.getContext("2d");
    if (g === null) return;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, pw, ph);
    const o = PAD * u;
    /** A square's top left, in canvas px. */
    const X = (x: number) => o + x * u;

    const covered = new Set<number>();
    for (const t of frame.under) if (t.opacity >= 0.999) covered.add(t.cell);
    const tiled = new Set(frame.under.map((t) => t.cell));

    // The squares: fills, then the grid's lines in one path, then tints, then text by font.
    g.fillStyle = paint.blockFill;
    for (const cell of puzzle.blocks)
      g.fillRect(X(cell % cols), X(Math.floor(cell / cols)), u, u);
    g.fillStyle = paint.cellFill;
    for (let cell = 0; cell < cols * rows; cell++) {
      if (puzzle.blocks.has(cell)) continue;
      g.fillRect(X(cell % cols), X(Math.floor(cell / cols)), u, u);
    }
    g.strokeStyle = paint.stroke;
    g.lineWidth = 0.017 * u;
    g.beginPath();
    for (let cell = 0; cell < cols * rows; cell++) {
      if (puzzle.blocks.has(cell)) continue;
      g.rect(X(cell % cols), X(Math.floor(cell / cols)), u, u);
    }
    g.stroke();
    const flats: { cell: number; letter: number }[] = [];
    for (let cell = 0; cell < cols * rows; cell++) {
      if (puzzle.blocks.has(cell) || covered.has(cell)) continue;
      const f = frame.flat(cell);
      if (f.tint > 0 && f.color !== null) {
        g.globalAlpha = Math.min(1, f.tint);
        g.fillStyle = paint.of(f.color);
        g.fillRect(
          X(cell % cols) + 0.01 * u,
          X(Math.floor(cell / cols)) + 0.01 * u,
          0.98 * u,
          0.98 * u,
        );
      }
      flats.push({ cell, letter: f.letter });
    }
    g.globalAlpha = 1;
    g.fillStyle = paint.numInk;
    g.font = `700 ${0.27 * u}px ${paint.sans}`;
    g.textAlign = "left";
    for (const { cell } of flats) {
      const num = puzzle.numbers.get(cell);
      if (num !== undefined)
        g.fillText(
          String(num),
          X(cell % cols) + 0.06 * u,
          X(Math.floor(cell / cols)) + 0.28 * u,
        );
    }
    g.fillStyle = paint.letterInk;
    g.textAlign = "center";
    let font = "";
    for (const { cell, letter } of flats) {
      const ch = letters.get(cell) ?? "";
      if (letter <= 0 || ch === "") continue;
      const f = `500 ${letterSize(ch.length) * u}px ${paint.sans}`;
      if (f !== font) g.font = font = f;
      g.globalAlpha = letter;
      g.fillText(
        ch,
        X(cell % cols) + 0.5 * u,
        X(Math.floor(cell / cols)) + (0.89 - (ch.length > 1 ? 0.17 : 0)) * u,
      );
    }
    g.globalAlpha = 1;

    /** A tile's transform, in canvas px, its origin the tile's centre in square units. */
    const place = (t: Tile) => {
      const s = (1 + GROW * t.lift) * u;
      const r = (t.turn * Math.PI) / 180;
      const cx = X((t.cell % cols) + 0.5 + LEAN.x * t.lift);
      const cy = X(Math.floor(t.cell / cols) + 0.5 + LEAN.y * t.lift);
      const cos = Math.cos(r) * s;
      const sin = Math.sin(r) * s;
      g.setTransform(cos, sin, -sin, cos, cx, cy);
    };
    const drawTiles = (tiles: readonly Tile[]) => {
      for (const t of tiles) {
        if (t.lift <= 0 || t.opacity <= 0) continue;
        const off = CAST * (t.lift - 1);
        g.setTransform(
          u,
          0,
          0,
          u,
          X((t.cell % cols) + 0.5 + off),
          X(Math.floor(t.cell / cols) + 0.5 + off),
        );
        g.globalAlpha = t.opacity * t.lift;
        g.drawImage(kiln.shadow, -FRAME / 2, -FRAME / 2, FRAME, FRAME);
      }
      const sorted = [...tiles].sort((a, b) => a.lift - b.lift);
      for (const t of sorted) {
        if (t.opacity <= 0) continue;
        place(t);
        g.globalAlpha = t.opacity;
        g.drawImage(faceOf(t), -FRAME / 2, -FRAME / 2, FRAME, FRAME);
      }
      // The letters and numbers on the tiles, a font set once each. The transform carries the
      // tile's lift and turn; the font is in square units.
      g.fillStyle = paint.tileInk;
      g.textAlign = "left";
      g.font = `400 0.24px ${paint.sans}`;
      for (const t of sorted) {
        const num = puzzle.numbers.get(t.cell);
        if (t.opacity <= 0 || num === undefined) continue;
        place(t);
        g.globalAlpha = t.opacity * 0.55;
        g.fillText(String(num), -0.41, -0.23);
      }
      g.textAlign = "center";
      let tf = "";
      for (const t of sorted) {
        const ch = letters.get(t.cell) ?? "";
        if (t.opacity <= 0 || ch === "") continue;
        const f = `600 ${letterSize(ch.length)}px ${paint.sans}`;
        if (f !== tf) g.font = tf = f;
        place(t);
        g.globalAlpha = t.opacity;
        g.fillText(ch, 0, 0.29 - (ch.length > 1 ? 0.12 : 0));
      }
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalAlpha = 1;
    };

    drawTiles(frame.under);
    // The veil, and the night's low key on resting porcelain.
    g.fillStyle = paint.ground;
    for (let cell = 0; cell < cols * rows; cell++) {
      const a = Math.max(frame.veil(cell), tiled.has(cell) ? moon : 0);
      if (a <= 0) continue;
      g.globalAlpha = Math.min(1, a);
      g.fillRect(X(cell % cols), X(Math.floor(cell / cols)), u, u);
    }
    g.globalAlpha = 1;
    g.strokeStyle = paint.frameInk;
    g.lineWidth = 0.05 * u;
    g.strokeRect(X(-0.015), X(-0.015), (cols + 0.03) * u, (rows + 0.03) * u);
    drawTiles(frame.over);
  });

  return (
    <canvas
      ref={canvas}
      className="tr-board pb-canvas ph-no-capture"
      aria-hidden
    />
  );
}
