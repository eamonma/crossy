// What a thing of a look is drawn by: Crossy's own drawings, each made from the grid (packages/boards/looks). A look is
// one rule that makes a few things at once, and here each of them can be had by itself.
import { LOOKS } from "@crossy/boards/looks";
import type { Grid as Blocks } from "@crossy/boards/looks";
import type {
  Colors,
  Strip,
  Thing,
  ThingChange,
} from "@crossy/protocol/boards";
import type { StudioDocument } from "@crossy/protocol/studio";

/** Squares colored by hand. */
export const SQUARES = "squares";

/** Every drawing by the name a document keeps, and the look it is of. */
const LOOK_OF: Readonly<Record<string, string>> = {
  leaves: "window-box",
  flowers: "window-box",
  bee: "window-box",
  river: "current",
};
/** The looks, in the order they are offered. */
export const LOOK_NAMES: readonly string[] = Object.keys(LOOKS);
export const DRAWINGS: readonly string[] = Object.keys(LOOK_OF);
export const isDrawing = (drawn: string): boolean =>
  Object.hasOwn(LOOK_OF, drawn);
export const lookOfDrawing = (drawn: string): string | null =>
  Object.hasOwn(LOOK_OF, drawn) ? LOOK_OF[drawn]! : null;

/** It comes by going along its own way, from where nobody sees it. So it is never there and still to move. */
export const isTraveler = (drawn: string): boolean => drawn === "bee";
/** It lies over the top of the grid, and so can be put elsewhere. */
export const canMove = (drawn: string): boolean =>
  drawn === "flowers" || drawn === "bee";

/** The names of the colors a drawing comes in, the usual one first. */
export const colorNames = (drawn: string): readonly string[] =>
  Object.keys(LOOKS[lookOfDrawing(drawn) ?? ""]?.colors ?? {});
export function colorsNamed(drawn: string, name: string): Colors | null {
  const all = LOOKS[lookOfDrawing(drawn) ?? ""]?.colors;
  return all === undefined || !Object.hasOwn(all, name) ? null : all[name]!;
}

type Grid = StudioDocument["grid"];
const gridOf = ({ rows, cols, squares }: Grid): Blocks => ({
  rows,
  cols,
  blocks: new Set(squares.flatMap(({ kind }, i) => (kind === "open" ? [] : i))),
});

/** The looks as they were last drawn. A letter changes none of them, and a maker types many. */
const drawn = new Map<string, Strip>();
const KEPT = 8;
function stripOn(look: string, grid: Grid): Strip {
  const blocks = gridOf(grid);
  const key = `${look} ${blocks.cols} ${blocks.rows} ${[...blocks.blocks].join()}`;
  const found = drawn.get(key);
  if (found !== undefined) return found;
  const strip = LOOKS[look]!.draw(blocks);
  if (drawn.size >= KEPT) drawn.delete(drawn.keys().next().value!);
  drawn.set(key, strip);
  return strip;
}

export interface Drawn {
  readonly thing: Thing;
  /** Where it lies until the maker puts it elsewhere. */
  readonly frame: NonNullable<ThingChange["frame"]>;
  /** What is said of it to whoever cannot see it, before it has gone its way and after. */
  readonly alt: readonly [before: string | null, after: string | null];
  /** How long its own way takes. */
  readonly ms: number;
}
/** One of Crossy's drawings on this grid. Null for a name that nobody here knows. */
export function drawOn(name: string, grid: Grid): Drawn | null {
  const look = lookOfDrawing(name);
  if (look === null) return null;
  const { things, boards } = stripOn(look, grid);
  const thing = things.find(({ id }) => id === name)!;
  const said = boards.flatMap(({ things }) => things?.[name] ?? []);
  const alts = said.flatMap(({ alt }) => alt ?? []);
  return {
    thing,
    frame: said.find(({ frame }) => frame !== undefined)!.frame!,
    alt: [alts[0] ?? null, alts.at(-1) ?? null],
    ms: thing.ms ?? 0,
  };
}

/** A look as it comes: what it puts on the board people solve, and what is different on the one it ends with. */
export function recipeOf(look: string): {
  readonly things: readonly string[];
  readonly first: readonly string[];
  readonly last: Readonly<Record<string, number>>;
} {
  const plain = { rows: 1, cols: 1, squares: [{ kind: "open" as const }] };
  const { things, boards } = stripOn(look, plain);
  const shown = (k: number, id: string): boolean =>
    (boards[k]!.things?.[id]?.shown ?? 0) > 0;
  const ids = things.map(({ id }) => id);
  return {
    things: ids,
    first: ids.filter((id) => shown(0, id)),
    last: Object.fromEntries(
      ids.flatMap((id) => {
        const state = boards.at(-1)!.things?.[id]?.state;
        return state === undefined ? [] : [[id, state]];
      }),
    ),
  };
}

// ---- Night, for a color chosen by day

const parts = (hex: string): readonly number[] =>
  [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
export const mixed = (a: string, b: string, t: number): string => {
  const to = parts(b);
  return `#${parts(a)
    .map((v, i) =>
      Math.round(v + (to[i]! - v) * t)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
};
/** The color for theme entries is let down to the red of the petals, and not to the brown it would be. */
const BY_NIGHT: Readonly<Record<string, string>> = { "#ffc9a3": "#b0401a" };
export const byNight = (color: string): string =>
  BY_NIGHT[color.toLowerCase()] ?? mixed(color, "#0e1017", 0.45);
