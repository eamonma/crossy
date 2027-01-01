// The kiln board in one canvas (fired.ts decides what shows, kilnDraw.ts draws it). Two ways to sit:
//
//   fit     over a board box of the room (the finish's layer, the rest's glaze): the board fills
//           the box, and the canvas bleeds past it so an animal on the top row or the shelf under
//           the board is never cut
//   stage   filling the reveal's stage, the board at its box (`boxRef`), so a squareless title's
//           spare tile and its animal can stand in the caption band and walk to the board
//
// It redraws on every render: the caller renders once a frame while anything moves, and once at
// rest.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, RefObject } from "react";
import { ANIMALS, stillUrl, thrownUrl } from "./animals";
import type { Px } from "./animals";
import type { KilnFrame } from "./fired";
import { useHands } from "../../grid/hands";
import { KilnPainter, paintFrom } from "./kilnDraw";
import type { Board, FigureStills, Paint, TileStills } from "./kilnDraw";
import bisqueUrl from "./kiln/bisque.webp";
import shadeUrl from "./kiln/shade.webp";
import sheenUrl from "./kiln/sheen.webp";
import shadowUrl from "./kiln/shadow.webp";

const img = (src: string): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const el = new Image();
    el.decoding = "async";
    // Decoded before it is first drawn, so no frame of a wave pays for it.
    el.onload = () =>
      el.decode().then(
        () => resolve(el),
        () => resolve(el),
      );
    el.onerror = reject;
    el.src = src;
  });

let tileStills: Promise<TileStills> | null = null;
function loadTile(): Promise<TileStills> {
  tileStills ??= Promise.all(
    [bisqueUrl, shadeUrl, sheenUrl, shadowUrl].map(img),
  ).then(([bisque, shade, sheen, shadow]) => ({
    bisque: bisque!,
    shade: shade!,
    sheen: sheen!,
    shadow: shadow!,
  }));
  return tileStills;
}

const figures = new Map<string, Promise<FigureStills | null>>();
function loadFigure(kind: string, px: Px): Promise<FigureStills | null> {
  const key = `${kind}@${px}`;
  let p = figures.get(key);
  if (p !== undefined) return p;
  const names = ["bisque", "shade", "sheen", "shadow"] as const;
  const urls = names.map((n) => stillUrl(kind, px, n));
  const sheet = thrownUrl(kind);
  if (urls.some((u) => u === null)) p = Promise.resolve(null);
  else
    p = Promise.all([
      ...urls.map((u) => u!.then(img)),
      sheet === null ? Promise.resolve(null) : sheet.then(img),
    ]).then(
      ([bisque, shade, sheen, shadow, thrown]) => ({
        bisque: bisque!,
        shade: shade!,
        sheen: sheen!,
        shadow: shadow!,
        thrown: thrown ?? null,
      }),
      () => null,
    );
  figures.set(key, p);
  return p;
}

/** The night's animals, at the size the screen needs: the 512 px set where a figure's frame is
 * more than 256 device px across. */
function useFigures(kinds: readonly string[], px: Px) {
  const [, bump] = useState(0);
  const got = useRef(new Map<string, FigureStills | null>());
  const key = `${kinds.join(",")}@${px}`;
  useEffect(() => {
    let live = true;
    for (const kind of new Set(kinds)) {
      const k = `${kind}@${px}`;
      if (got.current.has(k) || !(kind in ANIMALS.kinds)) continue;
      void loadFigure(kind, px).then((f) => {
        if (!live) return;
        got.current.set(k, f);
        bump((n) => n + 1);
      });
    }
    return () => {
      live = false;
    };
    // Keyed on the kinds' content.
  }, [key]);
  return (kind: string): FigureStills | null =>
    got.current.get(`${kind}@${px}`) ?? got.current.get(`${kind}@256`) ?? null;
}

/** Bumps when the theme changes, so the paint is read again. */
function useThemeKey(): number {
  const [n, setN] = useState(0);
  useEffect(() => {
    const obs = new MutationObserver(() => setN((x) => x + 1));
    obs.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme", "data-palette", "class"],
    });
    return () => obs.disconnect();
  }, []);
  return n;
}

export interface Bleed {
  readonly top: number;
  readonly side: number;
  readonly bottom: number;
}

const NO_BLEED: Bleed = { top: 0, side: 0, bottom: 0 };
/** Room past the board for an animal on the top row and the shelf under it, in squares. */
export const REST_BLEED: Bleed = { top: 0.6, side: 0.4, bottom: 1.6 };

interface Size {
  readonly w: number;
  readonly h: number;
  readonly dpr: number;
  /** The board's box inside the canvas, CSS px (stage only). */
  readonly box: { x: number; y: number; w: number } | null;
}

export function KilnCanvas({
  board,
  frame,
  kinds,
  mode,
  boxRef,
  bleed = NO_BLEED,
  base,
  oy = 0,
  className,
  style,
}: {
  board: Board;
  frame: KilnFrame;
  /** The night's animals, to fetch. */
  kinds: readonly string[];
  mode: "fit" | "stage";
  /** The board's box, in stage mode. */
  boxRef?: RefObject<HTMLElement | null>;
  bleed?: Bleed;
  /** Draw the board itself under the porcelain. */
  base: boolean;
  /** The board's flinch, CSS px. */
  oy?: number;
  className?: string;
  style?: CSSProperties;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState<Size>({ w: 0, h: 0, dpr: 1, box: null });
  const [tile, setTile] = useState<TileStills | null>(null);
  const theme = useThemeKey();
  useEffect(() => {
    let live = true;
    void loadTile().then((t) => {
      if (live) setTile(t);
    });
    return () => {
      live = false;
    };
  }, []);

  useLayoutEffect(() => {
    const el = canvas.current;
    if (el === null || typeof ResizeObserver === "undefined") return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      const b = boxRef?.current?.getBoundingClientRect();
      setSize({
        w: r.width,
        h: r.height,
        dpr: Math.min(2, window.devicePixelRatio || 1),
        box:
          b === undefined
            ? null
            : { x: b.left - r.left, y: b.top - r.top, w: b.width },
      });
    };
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    if (boxRef?.current) ro.observe(boxRef.current);
    measure();
    return () => ro.disconnect();
  }, [boxRef]);

  // Where the board sits, in device px.
  const place = useMemo(() => {
    const { cols } = board;
    if (mode === "stage") {
      if (size.box === null || size.box.w <= 0) return null;
      const u = (size.box.w / (cols + 0.06)) * size.dpr;
      return {
        x: size.box.x * size.dpr + 0.03 * u,
        y: size.box.y * size.dpr + 0.03 * u,
        u,
      };
    }
    if (size.w <= 0) return null;
    const u = (size.w * size.dpr) / (cols + 2 * bleed.side);
    return { x: bleed.side * u, y: bleed.top * u, u };
  }, [board, mode, size, bleed]);

  const px: Px = place !== null && 1.6 * place.u > 300 ? 512 : 256;
  const figure = useFigures(kinds, px);
  const figureRef = useRef(figure);
  figureRef.current = figure;
  const painter = useMemo(
    () =>
      tile === null
        ? null
        : new KilnPainter(tile, (kind) => figureRef.current(kind)),
    [tile],
  );
  const hands = useHands();
  const paint = useRef<{ key: string; paint: Paint } | null>(null);

  useLayoutEffect(() => {
    const el = canvas.current;
    if (el === null || painter === null || place === null) return;
    const pw = Math.round(size.w * size.dpr);
    const ph = Math.round(size.h * size.dpr);
    if (pw <= 0 || ph <= 0) return;
    if (el.width !== pw) el.width = pw;
    if (el.height !== ph) el.height = ph;
    const key = `${theme}:${pw}x${ph}`;
    if (paint.current?.key !== key)
      paint.current = { key, paint: paintFrom(el.parentElement ?? el) };
    const g = el.getContext("2d");
    if (g === null) return;
    painter.draw(g, paint.current.paint, { ...board, hands }, place, frame, {
      base,
      oy: oy * size.dpr,
      key: `${key}:${board.letters.size}:${hands.size}`,
    });
  });

  const fit: CSSProperties | undefined =
    mode === "fit"
      ? {
          position: "absolute",
          left: `${(-bleed.side / board.cols) * 100}%`,
          width: `${((board.cols + 2 * bleed.side) / board.cols) * 100}%`,
          top: `${(-bleed.top / board.rows) * 100}%`,
          height: `${((board.rows + bleed.top + bleed.bottom) / board.rows) * 100}%`,
        }
      : undefined;
  return (
    <canvas
      ref={canvas}
      className={className}
      style={{ ...fit, ...style }}
      aria-hidden
    />
  );
}
