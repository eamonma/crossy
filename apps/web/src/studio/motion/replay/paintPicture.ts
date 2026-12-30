// Draws a picture on the canvas over the board, in the board's own units.
import { rebusFace } from "../../../grid/parts/rebusFace";
import { PLACE } from "../../../grid/corners";
import { colOf, rowOf, UNIT, xOf, yOf } from "../../../grid/units";
import { LOOSE } from "../../board/BlackSquares";
import { fitCanvas, readPaints } from "../paint";
import type { Paints, Painter } from "../paint";
import { easeOut } from "./pictureView";
import type { PictureView } from "./pictureView";
import type { Run } from "./run";

const FACE = rebusFace("A");

/** A count in the room of a square: 812, 3.4k, 21k. */
export const brief = (words: number): string =>
  words < 1000
    ? String(words)
    : words < 10_000
      ? `${(Math.floor(words / 100) / 10).toFixed(1)}k`
      : `${Math.floor(words / 1000)}k`;

export function paintPicture(
  g: CanvasRenderingContext2D,
  view: PictureView,
  run: Run,
  /** The entry being followed, for its outline. */
  followed: () => readonly number[] | null,
): Painter {
  const { canvas } = g;
  const { shape, now } = view;
  /** A grid that was made is drawn whole. A fill is drawn over the board, which has its own paper,
   * lines, black squares and marks. */
  const whole = run.build !== null;
  const size = fitCanvas(canvas, shape);
  let paints: Paints;
  const refresh = () => {
    paints = readPaints(canvas);
    size.again();
  };
  refresh();
  const W = shape.cols * UNIT;
  const H = shape.rows * UNIT;

  const wash = (
    paint: string,
    by: Float32Array,
    most: number,
    under?: Float32Array,
  ) => {
    g.fillStyle = paint;
    for (let q = 0; q < by.length; q++) {
      const strength = by[q]! * (1 - Math.max(under?.[q] ?? 0, now.black[q]!));
      if (strength < 0.015) continue;
      g.globalAlpha = strength * most;
      g.fillRect(xOf(shape, q), yOf(shape, q), UNIT, UNIT);
    }
  };

  const lines = () => {
    g.globalAlpha = 1;
    g.strokeStyle = paints.rule;
    g.lineWidth = 0.6;
    g.beginPath();
    if (whole) {
      for (let c = 0; c <= shape.cols; c++) {
        g.moveTo(c * UNIT, 0);
        g.lineTo(c * UNIT, H);
      }
      for (let r = 0; r <= shape.rows; r++) {
        g.moveTo(0, r * UNIT);
        g.lineTo(W, r * UNIT);
      }
    } else
      for (let q = 0; q < now.hand.length; q++)
        // The board's own lines are under a wash.
        if (Math.max(now.hand[q]!, now.between[q]!, now.dead[q]!) > 0.02)
          g.rect(xOf(shape, q), yOf(shape, q), UNIT, UNIT);
    g.stroke();
  };

  /** The board's frame, where a wash is over it. */
  const edges = () => {
    g.strokeStyle = paints.frame;
    g.lineWidth = 2;
    g.beginPath();
    for (let q = 0; q < now.hand.length; q++) {
      if (Math.max(now.hand[q]!, now.between[q]!, now.dead[q]!) < 0.02)
        continue;
      const [x, y] = [xOf(shape, q), yOf(shape, q)];
      for (const [at, x1, y1, x2, y2] of [
        [x === 0, 1, y, 1, y + UNIT],
        [x + UNIT === W, W - 1, y, W - 1, y + UNIT],
        [y === 0, x, 1, x + UNIT, 1],
        [y + UNIT === H, x, H - 1, x + UNIT, H - 1],
      ] as const) {
        if (!at) continue;
        g.moveTo(x1, y1);
        g.lineTo(x2, y2);
      }
    }
    g.stroke();
  };

  const letters = () => {
    g.textAlign = "center";
    g.fillStyle = paints.ink;
    g.globalAlpha = 1;
    for (const [q, value] of run.own) {
      const face = rebusFace(value);
      g.font = `400 ${face.size}px ${paints.font}`;
      face.lines.forEach((line, i) =>
        g.fillText(
          line,
          xOf(shape, q) + face.x,
          yOf(shape, q) + face.baselines[i]!,
        ),
      );
    }
    g.font = `400 ${FACE.size}px ${paints.font}`;
    for (let q = 0; q < view.letter.length; q++) {
      const ink = now.ink[q]!;
      if (ink < 0.02 || view.letter[q] === 0) continue;
      // Gray, as it is in the grid, but for a word that is being looked at.
      const looked = Math.max(now.hand[q]!, now.between[q]!, now.dead[q]!);
      g.fillStyle = looked > 0.3 ? paints.ink : paints.suggestion;
      g.globalAlpha = ink;
      g.fillText(
        String.fromCharCode(view.letter[q]!),
        xOf(shape, q) + FACE.x,
        yOf(shape, q) + FACE.baselines[0]! + (1 - ink) * 3,
      );
    }
  };

  const counts = () => {
    for (const { count, words, ink, red } of view.counts()) {
      const x = xOf(shape, count.square);
      const y = yOf(shape, count.square);
      const none = count.kind === "none";
      if (none && red > 0) {
        const side = UNIT * (1 + (1 - easeOut(red)) * 0.25);
        g.globalAlpha = red;
        g.fillStyle = paints.wrong;
        g.fillRect(x - (side - UNIT) / 2, y - (side - UNIT) / 2, side, side);
      }
      const text = brief(words);
      // As large as its digits leave room for, so it grows as it counts down.
      const size = Math.min(none ? 24 : 14, 20 / (text.length * 0.42));
      g.globalAlpha = ink;
      g.font = `${none ? 700 : 650} ${size}px ${paints.font}`;
      g.fillStyle =
        count.kind === "hand"
          ? paints.ink
          : red > 0.4
            ? paints.paper
            : paints.ring;
      g.fillText(text, x + UNIT / 2, y + (none ? 18 : 20) + size * 0.36);
    }
  };

  const outline = (squares: readonly number[]) => {
    const [first, last] = [squares[0]!, squares.at(-1)!];
    g.globalAlpha = 1;
    g.strokeStyle = paints.ring;
    g.lineWidth = 2.5;
    g.strokeRect(
      xOf(shape, first),
      yOf(shape, first),
      (colOf(shape, last) - colOf(shape, first) + 1) * UNIT,
      (rowOf(shape, last) - rowOf(shape, first) + 1) * UNIT,
    );
  };

  return {
    refresh,
    draw() {
      const scale = size.fit();
      if (scale === 0) return;
      g.setTransform(scale, 0, 0, scale, 0, 0);
      g.clearRect(0, 0, W, H);
      g.globalAlpha = 1;
      g.textBaseline = "alphabetic";
      if (whole) {
        g.fillStyle = paints.paper;
        g.fillRect(0, 0, W, H);
        wash(paints.theme, now.theme, 1);
      }
      wash(paints.heat, now.heat, 0.42, now.ink);
      wash(paints.heat, now.between, 0.55);
      wash(paints.light, now.hand, 1);
      wash(paints.dead, now.dead, 1);
      wash(paints.dead, view.spark, 0.95);
      if (whole) {
        for (let q = 0; q < now.black.length; q++) {
          const dark = now.black[q]!;
          if (dark < 0.01) continue;
          const own = run.fixedBlack.has(q);
          const side = UNIT * (0.82 + 0.18 * dark) * (own ? 1 : LOOSE);
          g.fillStyle = own ? paints.block : paints.loose;
          const edge = (UNIT - side) / 2;
          g.globalAlpha = dark;
          g.fillRect(xOf(shape, q) + edge, yOf(shape, q) + edge, side, side);
        }
      }
      lines();
      if (view.picture.numbered) {
        const { x, y, size: tall, weight } = PLACE.number;
        g.textAlign = "left";
        g.font = `${weight} ${tall}px ${paints.font}`;
        g.fillStyle = paints.number;
        for (const [q, number] of run.numbers)
          g.fillText(String(number), xOf(shape, q) + x, yOf(shape, q) + y);
      }
      letters();
      counts();
      const ring = followed();
      if (ring !== null) outline(ring);
      if (whole) {
        g.globalAlpha = 1;
        g.strokeStyle = paints.frame;
        g.lineWidth = 2;
        g.strokeRect(1, 1, W - 2, H - 2);
      } else edges();
      g.globalAlpha = 1;
    },
  };
}
