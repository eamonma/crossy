// The board people solve on, where its maker had it drawn (PROTOCOL.md section 12, "A strip of boards"): one
// canvas under the board's own squares, painted once and then left alone. It is painted again for another size,
// theme or puzzle, and never for a letter.
import { memo, useLayoutEffect, useMemo, useRef } from "react";
import { useTheme } from "../../ui/useTheme";
import type { BoardArt } from "../BoardArt";
import { groundOf } from "../ground";
import { roomRound } from "../room";
import { BoardPainter } from "./board";
import type { Past, Squares, Thing } from "./board";
import { fit, widthOf } from "./fit";
import { Measure } from "./hold";
import { whileSolving } from "./quiet";
import "./drawn.css";

/** How much of what passes the grid is drawn while people solve: as much as there is room for, where that is
 * most of it, and else none. A flower's stalk cut off at the clue is worse than no flower, and the board is not
 * made smaller for one. */
const inRoom = (past: number, room: number): number =>
  room >= past * MOST ? Math.min(past, room) : 0;
const MOST = 0.8;

export const DrawnBoard = memo(function DrawnBoard({
  cols,
  rows,
  blocks,
  art,
}: Squares & { art: BoardArt }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const { theme, palette } = useTheme();
  const painted = useRef(false);
  const all = useMemo(() => {
    const squares = { cols, rows, blocks };
    const things = art.map((layer, i): Thing => {
      const { on } = layer;
      return "drawing" in layer
        ? { id: `${i}`, on, drawing: layer.drawing }
        : { id: `${i}`, on, image: layer.image };
    });
    const board = {
      dark: 0,
      things: art.map((layer, i) => ({
        id: `${i}`,
        shown: 1,
        way: "once" as const,
        state: 0,
        strength: layer.strength ?? 1,
        colors: "drawing" in layer ? layer.colors : null,
        frame: layer.frame,
      })),
    };
    return {
      squares,
      things,
      board,
      painter: new BoardPainter(squares, things),
    };
  }, [cols, rows, blocks, art]);

  useLayoutEffect(() => {
    const sheet = canvas.current;
    const board = sheet?.parentElement;
    const paint = sheet?.getContext("2d");
    if (!sheet || !board || !paint) return;
    const { squares, things, board: moment, painter } = all;
    let veil: Float32Array | null = null;
    const draw = (): void => {
      const unit = widthOf(board) / cols;
      const room = roomRound(board);
      const past = art
        .map(({ frame: { x, y, w, h } }) => [
          -y,
          x + w - cols,
          y + h - rows,
          -x,
        ])
        .reduce(
          (most, of) => most.map((v, i) => Math.max(v, of[i]!)),
          [0, 0, 0, 0],
        )
        .map((v, i) => inRoom(v, room[i]! / unit)) as unknown as Past;
      if (!fit(painter, squares, board, past, [sheet])) return;
      const ground = groundOf(sheet)!;
      veil ??= new Measure(squares, things, ground, whileSolving(ground)).at(
        moment,
      );
      painter.under(paint, moment, ground, veil);
      painted.current = true;
    };
    // The first time at once, so that the board is never seen without it. A theme is put on the page a moment
    // after this hears of it.
    let frame = 0;
    if (painted.current) frame = requestAnimationFrame(draw);
    else draw();
    let first = true;
    const watch = new ResizeObserver(() => {
      if (!first) draw();
      first = false;
    });
    watch.observe(board);
    return () => {
      cancelAnimationFrame(frame);
      watch.disconnect();
    };
  }, [all, art, cols, rows, theme, palette]);
  return <canvas ref={canvas} className="drawn-sheet" data-drawn aria-hidden />;
});
