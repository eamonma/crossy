// A player in its smallest form, to look at what the format draws. It paints a moment as SVG, in the order
// PROTOCOL.md section 12 gives.
import type { ArtLayer } from "@crossy/protocol";
import type {
  Colors,
  Drawing,
  DrawnLayer,
  On,
  Strip,
  Way,
} from "@crossy/protocol/boards";
import { momentAt, shapesAt, squareAt } from "./index";
import type { Frame, Matrix } from "./index";

export type Light = "day" | "night";
export interface Solved {
  readonly cols: number;
  readonly rows: number;
  readonly blocks: ReadonlySet<number>;
  readonly letters: readonly string[];
}
const U = 100;
const PAINT = {
  day: { open: "#fdfdfc", black: "#21201c", ink: "#21201c", rule: "#dad9d6" },
  night: { open: "#303640", black: "#040408", ink: "#e8ebf1", rule: "#474d59" },
} as const;

const matrix = (m: Matrix): string =>
  `matrix(${m.map((v) => Math.round(v * 1e5) / 1e5).join(" ")})`;
const box = (x: number, y: number, w: number, h = w): string =>
  `M${x} ${y}h${w}v${h}h${-w}z`;
const cellsOf = (grid: Solved, black: boolean): string =>
  Array.from({ length: grid.cols * grid.rows }, (_, i) => i)
    .filter((i) => grid.blocks.has(i) === black)
    .map((i) => box((i % grid.cols) * U, Math.floor(i / grid.cols) * U, U))
    .join("");

/** One picture after another has its own names for what it cuts by. */
let ids = 0;

export function drawingSvg(
  drawing: Drawing,
  state: number,
  colors: Colors,
  light: Light,
  frame: Frame,
): string {
  const [x, y, w, h] = drawing.box;
  const at = `translate(${frame.x * U} ${frame.y * U}) scale(${(frame.w * U) / w} ${(frame.h * U) / h}) translate(${-x} ${-y})`;
  const id = `d${(ids += 1)}`;
  let svg = `<clipPath id="${id}"><path d="${box(x, y, w, h)}"/></clipPath>`;
  for (const shape of shapesAt(drawing, state, colors[light])) {
    let ink: string;
    const solid = `opacity="${Math.round(shape.see * 1e3) / 1e3}"`;
    const moved = `transform="${matrix(shape.m)}"`;
    if (shape.glow !== undefined) {
      const glow = `g${(ids += 1)}`;
      const stop = (offset: number, see: number): string =>
        `<stop offset="${offset}" stop-color="${shape.color}" stop-opacity="${see}"/>`;
      ink = `<radialGradient id="${glow}">${stop(0, 1)}${stop(0.35, 0.4)}${stop(1, 0)}</radialGradient><circle r="${shape.glow}" fill="url(#${glow})" ${moved} ${solid}/>`;
    } else {
      const d = drawing.paths[shape.path!]!;
      ink =
        shape.line === undefined
          ? `<path d="${d}" fill="${shape.color}" ${moved} ${solid}/>`
          : `<path d="${d}" fill="none" stroke="${shape.color}" stroke-width="${shape.line}" stroke-linejoin="round" stroke-linecap="${shape.cut ? "butt" : "round"}" ${moved} ${solid}/>`;
    }
    for (const { path, m } of [...shape.inside].reverse()) {
      const cut = `c${(ids += 1)}`;
      ink = `<clipPath id="${cut}"><path d="${drawing.paths[path]!}" transform="${matrix(m)}"/></clipPath><g clip-path="url(#${cut})">${ink}</g>`;
    }
    svg += ink;
  }
  return `<g transform="${at}"><g clip-path="url(#${id})">${svg}</g></g>`;
}

/** What is there of a thing that is coming: all of it, fainter, or the squares that are open so far. */
function comeSvg(
  grid: Solved,
  ink: string,
  frame: Frame,
  way: Way,
  p: number,
): string {
  if (p >= 1) return ink;
  if (way === "once")
    return `<g opacity="${squareAt(grid, 0, 0, way, p)}">${ink}</g>`;
  const id = `w${(ids += 1)}`;
  let d = "";
  for (let r = Math.floor(frame.y); r < frame.y + frame.h; r += 1)
    for (let c = Math.floor(frame.x); c < frame.x + frame.w; c += 1) {
      const side = U * squareAt(grid, c, r, way, p);
      if (side > 0)
        d += box((c + 0.5) * U - side / 2, (r + 0.5) * U - side / 2, side);
    }
  return `<clipPath id="${id}"><path d="${d || "M0 0"}"/></clipPath><g clip-path="url(#${id})">${ink}</g>`;
}
const keptTo = (on: On | undefined, ink: string): string =>
  on === undefined ? ink : `<g clip-path="url(#${on})">${ink}</g>`;
const solidly = (strength: number, ink: string): string =>
  strength >= 1 ? ink : `<g opacity="${strength}">${ink}</g>`;

export interface Shown {
  readonly letters?: boolean;
  /** How much of the open squares' own color lies over what is under the letters. */
  readonly veil?: number;
  /** Squares over the grid that there is room for. */
  readonly over?: number;
}
function page(
  grid: Solved,
  light: Light,
  { letters = true, veil = 0, over = 0 }: Shown,
  under: string,
  above: string,
  dark = 0,
  lit: ReadonlyMap<number, number> = new Map(),
  gone: ReadonlyMap<number, number> = new Map(),
): string {
  const paint = PAINT[light];
  const [w, h] = [grid.cols * U, grid.rows * U];
  const [open, black] = [cellsOf(grid, false), cellsOf(grid, true)];
  const text = letters
    ? grid.letters
        .map((letter, i) => {
          if (grid.blocks.has(i)) return "";
          const [x, y] = [
            ((i % grid.cols) + 0.5) * U,
            Math.floor(i / grid.cols) * U,
          ];
          const s = lit.get(i) ?? 0;
          const shine =
            s > 0
              ? `<circle cx="${x}" cy="${y + 50}" r="${41 * s}" fill="#ffd25a"/>`
              : "";
          return `${shine}<text x="${x}" y="${y + 73}" font-size="66" font-family="Helvetica" text-anchor="middle" fill="${s > 0.5 ? "#1d1708" : paint.ink}" opacity="${(1 - (gone.get(i) ?? 0)) * (s > 0 ? 1 : 1 - 0.62 * dark)}">${letter}</text>`;
        })
        .join("")
    : "";
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-6 ${-over * U - 6} ${w + 12} ${h + over * U + 12}">` +
    `<clipPath id="open"><path d="${open}"/></clipPath><clipPath id="black"><path d="${black}"/></clipPath>` +
    `<path d="${open}" fill="${paint.open}"/><path d="${black}" fill="${paint.black}"/>${under}` +
    `<path d="${open}" fill="${paint.open}" opacity="${veil * (1 - dark)}"/>` +
    `<path d="${open}" fill="#17152b" opacity="${0.9 * dark}"/>${above}` +
    `<path d="${open}" fill="none" stroke="${paint.rule}" stroke-width="2"/>${text}` +
    `<path d="${box(-3, -3, w + 6, h + 6)}" fill="none" stroke="${paint.rule}" stroke-width="6"/></svg>`
  );
}

/** A strip at one moment, as whoever solved it sees it. */
export function momentSvg(
  strip: Strip,
  grid: Solved,
  ms: number,
  light: Light,
  shown: Shown = {},
): string {
  const moment = momentAt(strip, grid, ms);
  const all = moment.things.map((at) => {
    const thing = strip.things.find(({ id }) => id === at.id)!;
    const ink =
      thing.drawing && at.colors
        ? drawingSvg(thing.drawing, at.state, at.colors, light, at.frame)
        : "";
    return {
      over: thing.over,
      ink: keptTo(
        thing.on,
        solidly(at.strength, comeSvg(grid, ink, at.frame, at.way, at.shown)),
      ),
    };
  });
  const of = (over: "dark" | undefined): string =>
    all
      .filter((one) => one.over === over)
      .map(({ ink }) => ink)
      .join("");
  return page(
    grid,
    light,
    shown,
    of(undefined),
    of("dark"),
    moment.dark,
    new Map(moment.lit),
    new Map(moment.gone),
  );
}
/** The board that is being solved, from what everybody is sent. */
export const artSvg = (
  art: readonly (ArtLayer | DrawnLayer)[],
  grid: Solved,
  light: Light,
  shown: Shown = {},
): string =>
  page(
    grid,
    light,
    shown,
    art
      .map((layer) =>
        "drawing" in layer
          ? keptTo(
              layer.on,
              solidly(
                layer.strength ?? 1,
                drawingSvg(layer.drawing, 0, layer.colors, light, layer.frame),
              ),
            )
          : "",
      )
      .join(""),
    "",
  );
