// A small picture of a dressed board at one moment: a board of the strip, a ready-made look, one thing by itself.
// It is drawn by the code that draws the large one, and its letters are written straight onto it.
import { memo, useLayoutEffect, useRef } from "react";
import { momentAt } from "@crossy/boards";
import { BoardPainter, css } from "../../../art/drawn/board";
import { Measure } from "../../../art/drawn/hold";
import { sheetOf } from "../../../art/drawn/ink";
import { whileSolving } from "../../../art/drawn/quiet";
import { inDark, paintLetters, paintLight } from "../../../art/ending/letters";
import { groundOf } from "../../../art/ground";
import { NO_HANDS } from "../../../grid/hands";
import { useTheme } from "../../../ui/useTheme";
import type { Scene } from "../scene";

/** What part of the plane is seen, in squares. */
export interface View {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** Smaller than this a line between squares is only noise. */
const LINES_FROM = 7;

function paintStill(
  canvas: HTMLCanvasElement,
  { squares, things, strip, board }: Scene,
  ms: number,
  view: View,
  written: boolean,
): void {
  const paint = canvas.getContext("2d");
  const ground = groundOf(canvas);
  const box = canvas.getBoundingClientRect();
  if (paint === null || ground === null || !(box.width > 0)) return;
  const fine = window.devicePixelRatio;
  const [w, h] = [Math.round(box.width * fine), Math.round(box.height * fine)];
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
  const unit = Math.min(w / view.w, h / view.h);
  const { cols, rows, blocks } = squares;

  const painter = new BoardPainter(squares, things);
  painter.size(unit, [
    Math.max(0, -view.y),
    Math.max(0, view.x + view.w - cols),
    Math.max(0, view.y + view.h - rows),
    Math.max(0, -view.x),
  ]);
  const sheet = sheetOf(painter.box.w, painter.box.h);
  const on = sheet.getContext("2d")!;
  const now = momentAt(strip, squares, ms);
  const veil = written
    ? new Measure(
        squares,
        things,
        ground,
        ms <= 0 ? whileSolving(ground) : undefined,
      ).at(now)
    : null;
  painter.under(on, now, ground, veil);
  const { x, y } = painter.box;
  const style = getComputedStyle(canvas);
  const face = {
    cols,
    letters: board.letters,
    // A maker types.
    hands: NO_HANDS,
    family: style.fontFamily,
    box: painter.box,
  };
  if (written) paintLight(on, face, now);
  const seen = inDark(now.dark);
  if (unit / fine >= LINES_FROM) {
    on.globalAlpha = seen;
    on.strokeStyle = style.getPropertyValue("--stroke");
    on.lineWidth = Math.max(1, unit / 60);
    on.beginPath();
    for (let cell = 0; cell < cols * rows; cell += 1) {
      if (blocks.has(cell)) continue;
      const [left, top] = [
        x + (cell % cols) * unit,
        y + Math.floor(cell / cols) * unit,
      ];
      if (cell % cols < cols - 1 && !blocks.has(cell + 1)) {
        on.moveTo(left + unit, top);
        on.lineTo(left + unit, top + unit);
      }
      if (cell + cols < cols * rows && !blocks.has(cell + cols)) {
        on.moveTo(left, top + unit);
        on.lineTo(left + unit, top + unit);
      }
    }
    on.stroke();
    on.globalAlpha = 1;
  }
  if (written) {
    const own = new Set([...now.gone, ...now.lit].map(([cell]) => cell));
    on.globalAlpha = seen;
    on.fillStyle = css(ground.letter);
    on.textAlign = "center";
    on.font = `${unit * 0.66}px ${style.fontFamily}`;
    for (const [cell, letters] of board.letters)
      if (!own.has(cell))
        on.fillText(
          letters.charAt(0),
          x + ((cell % cols) + 0.5) * unit,
          y + (Math.floor(cell / cols) + 0.78) * unit,
        );
    on.globalAlpha = 1;
    paintLetters(on, face, now, ground);
  }
  on.strokeStyle = style.getPropertyValue("--board-frame");
  on.lineWidth = Math.max(1, unit / 24);
  on.strokeRect(x, y, cols * unit, rows * unit);

  paint.clearRect(0, 0, w, h);
  // In the middle, where the picture has another shape than what is seen.
  const [dx, dy] = [(w - view.w * unit) / 2, (h - view.h * unit) / 2];
  paint.save();
  paint.beginPath();
  paint.rect(dx, dy, view.w * unit, view.h * unit);
  paint.clip();
  paint.drawImage(sheet, dx - view.x * unit - x, dy - view.y * unit - y);
  paint.restore();
}

export const Still = memo(function Still({
  scene,
  ms,
  view,
  written = false,
}: {
  scene: Scene;
  ms: number;
  view: View;
  /** With its letters. */
  written?: boolean;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const { theme, palette } = useTheme();
  const { x, y, w, h } = view;
  useLayoutEffect(() => {
    const sheet = canvas.current!;
    const draw = (): void =>
      paintStill(sheet, scene, ms, { x, y, w, h }, written);
    // A frame later: a theme is put on the page after this hears of it, and a slide of a hand asks for many.
    const frame = requestAnimationFrame(draw);
    const watch = new ResizeObserver(draw);
    watch.observe(sheet);
    return () => {
      cancelAnimationFrame(frame);
      watch.disconnect();
    };
  }, [scene, ms, x, y, w, h, written, theme, palette]);
  return <canvas ref={canvas} className="sl-still" aria-hidden />;
});
