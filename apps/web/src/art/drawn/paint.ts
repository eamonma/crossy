// Shapes onto a canvas: the whole of what this page knows of how a drawing is drawn (vectors/boards/README.md,
// "A drawing"). It is handed what `shapesAt` of @crossy/boards says is painted, and knows no look by name.
import type { Matrix, Shape } from "@crossy/boards";
import type { Drawing } from "@crossy/protocol/boards";

export type Paint = CanvasRenderingContext2D;

/** From the units of whatever is drawn to the canvas's own points, along and down. */
export interface Lie {
  readonly x: number;
  readonly y: number;
  readonly across: number;
  readonly down: number;
}

/** A drawing's paths as the browser reads them, once for each drawing. */
const read = new WeakMap<Drawing, readonly Path2D[]>();
function pathsOf(drawing: Drawing): readonly Path2D[] {
  let paths = read.get(drawing);
  if (paths === undefined) {
    paths = drawing.paths.map((d) => new Path2D(d));
    read.set(drawing, paths);
  }
  return paths;
}

const put = (paint: Paint, { x, y, across, down }: Lie, m: Matrix): void =>
  paint.setTransform(
    m[0] * across,
    m[1] * down,
    m[2] * across,
    m[3] * down,
    m[4] * across + x,
    m[5] * down + y,
  );

const sameCuts = (a: Shape["inside"], b: Shape["inside"]): boolean =>
  a === b ||
  (a.length === b.length &&
    a.every(
      ({ path, m }, i) =>
        path === b[i]!.path && m.every((v, j) => v === b[i]!.m[j]),
    ));

const NOT_CUT: Shape["inside"] = [];

/** Some of a drawing's shapes, in order, inside its box. The canvas is left as it was found. */
export function paintShapes(
  paint: Paint,
  drawing: Drawing,
  shapes: readonly Shape[],
  lie: Lie,
  from = 0,
  to = shapes.length,
): void {
  if (from >= to) return;
  const paths = pathsOf(drawing);
  const [x, y, w, h] = drawing.box;
  paint.save();
  paint.beginPath();
  paint.setTransform(lie.across, 0, 0, lie.down, lie.x, lie.y);
  paint.rect(x, y, w, h);
  paint.clip();
  paint.lineJoin = "round";
  // Marks that are cut alike come one after another, so the cut is made once for all of them.
  let cuts = NOT_CUT;
  for (let i = from; i < to; i += 1) {
    const { path, glow, m, color, see, line, cut, inside } = shapes[i]!;
    if (!sameCuts(inside, cuts)) {
      if (cuts.length > 0) paint.restore();
      if (inside.length > 0) paint.save();
      for (const one of inside) {
        put(paint, lie, one.m);
        paint.clip(paths[one.path]!);
      }
      cuts = inside;
    }
    put(paint, lie, m);
    paint.globalAlpha = see;
    if (glow !== undefined) {
      paint.fillStyle = light(paint, glow, color);
      paint.fillRect(-glow, -glow, 2 * glow, 2 * glow);
    } else if (line === undefined) {
      paint.fillStyle = color;
      paint.fill(paths[path!]!);
    } else {
      paint.strokeStyle = color;
      paint.lineWidth = line;
      paint.lineCap = cut ? "butt" : "round";
      paint.stroke(paths[path!]!);
    }
  }
  if (cuts.length > 0) paint.restore();
  paint.restore();
}

/** Soft light from a middle: whole there, 0.4 of that at 0.35 of the way out, and nothing at its edge. */
function light(paint: Paint, far: number, color: string): CanvasGradient {
  const gradient = paint.createRadialGradient(0, 0, 0, 0, 0, far);
  gradient.addColorStop(0, color);
  gradient.addColorStop(0.35, `${color}66`);
  gradient.addColorStop(1, `${color}00`);
  return gradient;
}
