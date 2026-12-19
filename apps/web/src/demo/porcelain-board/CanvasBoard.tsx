// Prototype, throwaway: the same board as Board.tsx drawn into one canvas, for the cost of 225
// tiles. The same four stills and the same geometry as the shipped porcelain (Porcelain.tsx); one
// draw per frame, no DOM per tile. The board's paint tokens are read from the page once a theme.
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

/** Any CSS colour (a token, color-mix) as the browser resolves it, cached. */
function resolver(el: HTMLElement): (c: string) => string {
  const cache = new Map<string, string>();
  const probe = document.createElement("span");
  probe.style.display = "none";
  el.appendChild(probe);
  return (c) => {
    let out = cache.get(c);
    if (out === undefined) {
      probe.style.color = "";
      probe.style.color = c;
      out = getComputedStyle(probe).color;
      cache.set(c, out);
    }
    return out;
  };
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
  const colorRef = useRef<{ dark: boolean; of: (c: string) => string } | null>(
    null,
  );

  useLayoutEffect(() => {
    const el = canvas.current;
    if (el === null || kiln === null || size.w === 0) return;
    if (colorRef.current?.dark !== dark)
      colorRef.current = { dark, of: resolver(el.parentElement ?? el) };
    const color = colorRef.current.of;
    const pw = Math.round(size.w * size.dpr);
    const ph = Math.round(size.h * size.dpr);
    if (el.width !== pw) el.width = pw;
    if (el.height !== ph) el.height = ph;
    const g = el.getContext("2d");
    if (g === null) return;
    const { cols, rows } = puzzle;
    const u = pw / (cols + PAD * 2);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, pw, ph);
    g.setTransform(u, 0, 0, u, PAD * u, PAD * u);
    g.imageSmoothingQuality = "high";

    const tok = getComputedStyle(el);
    const v = (name: string) =>
      color(tok.getPropertyValue(name).trim() || "transparent");
    const cellFill = v("--cell-default");
    const stroke = v("--stroke");
    const blockFill = v("--cell-block");
    const letterInk = v("--letter");
    const numInk = v("--clue-number");
    const ground = v("--tr-ground");
    const frameInk = v("--board-frame");
    const tileInk = v("--tr-tile-ink");
    const sans = tok.getPropertyValue("--font-sans").trim() || "sans-serif";

    const covered = new Set<number>();
    for (const t of frame.under) if (t.opacity >= 0.999) covered.add(t.cell);
    const tiled = new Set(frame.under.map((t) => t.cell));

    // The squares.
    g.lineWidth = 0.017;
    for (let cell = 0; cell < cols * rows; cell++) {
      const x = cell % cols;
      const y = Math.floor(cell / cols);
      if (puzzle.blocks.has(cell)) {
        g.fillStyle = blockFill;
        g.fillRect(x, y, 1, 1);
        continue;
      }
      g.fillStyle = cellFill;
      g.fillRect(x, y, 1, 1);
      g.strokeStyle = stroke;
      g.strokeRect(x, y, 1, 1);
      if (covered.has(cell)) continue;
      const f = frame.flat(cell);
      if (f.tint > 0 && f.color !== null) {
        g.globalAlpha = Math.min(1, f.tint);
        g.fillStyle = color(f.color);
        g.fillRect(x + 0.01, y + 0.01, 0.98, 0.98);
        g.globalAlpha = 1;
      }
      const num = puzzle.numbers.get(cell);
      if (num !== undefined) {
        g.fillStyle = numInk;
        g.font = `700 0.27px ${sans}`;
        g.textAlign = "left";
        g.fillText(String(num), x + 0.06, y + 0.28);
      }
      const ch = letters.get(cell) ?? "";
      if (f.letter > 0 && ch !== "") {
        g.globalAlpha = f.letter;
        g.fillStyle = letterInk;
        g.font = `500 ${letterSize(ch.length)}px ${sans}`;
        g.textAlign = "center";
        g.fillText(ch, x + 0.5, y + 0.89 - (ch.length > 1 ? 0.17 : 0));
        g.globalAlpha = 1;
      }
    }

    const drawTiles = (tiles: readonly Tile[]) => {
      for (const t of tiles) {
        if (t.lift <= 0 || t.opacity <= 0) continue;
        const off = CAST * (t.lift - 1);
        g.save();
        g.globalAlpha = t.opacity * t.lift;
        g.translate(
          (t.cell % cols) + 0.5 + off,
          Math.floor(t.cell / cols) + 0.5 + off,
        );
        g.drawImage(kiln.shadow, -FRAME / 2, -FRAME / 2, FRAME, FRAME);
        g.restore();
      }
      const sorted = [...tiles].sort((a, b) => a.lift - b.lift);
      for (const t of sorted) {
        if (t.opacity <= 0) continue;
        const x = t.cell % cols;
        const y = Math.floor(t.cell / cols);
        g.save();
        g.translate(x + 0.5 + LEAN.x * t.lift, y + 0.5 + LEAN.y * t.lift);
        if (t.turn !== 0) g.rotate((t.turn * Math.PI) / 180);
        const s = 1 + GROW * t.lift;
        if (s !== 1) g.scale(s, s);
        g.globalAlpha = t.opacity;
        g.drawImage(kiln.bisque, -FRAME / 2, -FRAME / 2, FRAME, FRAME);
        if (t.glaze > 0 && t.colors.length > 0) {
          const a = t.opacity * t.glaze;
          g.save();
          g.beginPath();
          g.roundRect(-HALF, -HALF, HALF * 2, HALF * 2, RC);
          g.clip();
          g.globalAlpha = a;
          if (t.colors.length === 1) {
            g.fillStyle = color(t.colors[0]!);
            g.fillRect(-HALF, -HALF, HALF * 2, HALF * 2);
          } else {
            const lo = -2 * HALF;
            const span = (4 * HALF) / t.colors.length;
            t.colors.forEach((c, i) => {
              const p = lo + i * span;
              const q = p + span + 0.004;
              g.fillStyle = color(c);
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
          g.globalAlpha = a * 0.75;
          g.drawImage(kiln.shade, -FRAME / 2, -FRAME / 2, FRAME, FRAME);
          g.globalAlpha = a;
          g.drawImage(kiln.sheen, -FRAME / 2, -FRAME / 2, FRAME, FRAME);
        }
        g.globalAlpha = t.opacity;
        g.fillStyle = tileInk;
        const num = puzzle.numbers.get(t.cell);
        if (num !== undefined) {
          g.globalAlpha = t.opacity * 0.55;
          g.font = `400 0.24px ${sans}`;
          g.textAlign = "left";
          g.fillText(String(num), -0.41, -0.23);
          g.globalAlpha = t.opacity;
        }
        const ch = letters.get(t.cell) ?? "";
        if (ch !== "") {
          g.font = `600 ${letterSize(ch.length)}px ${sans}`;
          g.textAlign = "center";
          g.fillText(ch, 0, 0.29 - (ch.length > 1 ? 0.12 : 0));
        }
        g.restore();
      }
    };

    drawTiles(frame.under);
    // The veil, and the night's low key on resting porcelain.
    g.fillStyle = ground;
    for (let cell = 0; cell < cols * rows; cell++) {
      const a = Math.max(frame.veil(cell), tiled.has(cell) ? moon : 0);
      if (a <= 0) continue;
      g.globalAlpha = Math.min(1, a);
      g.fillRect(cell % cols, Math.floor(cell / cols), 1, 1);
    }
    g.globalAlpha = 1;
    g.strokeStyle = frameInk;
    g.lineWidth = 0.05;
    g.strokeRect(-0.015, -0.015, cols + 0.03, rows + 0.03);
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
