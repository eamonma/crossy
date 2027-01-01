// Whether anything that will ever lie under a letter needs the letter's square to hold back (hold.ts), worked out
// from the strip alone. To measure a board while it moves costs as much as to draw it, and most strips move in
// colors that any letter can be read on. Those are measured once, and never again while they play.
import type { ArtFrame } from "@crossy/protocol";
import type { Colors, Drawing, Mark, Strip } from "@crossy/protocol/boards";
import type { Rgb } from "../veil";
import type { Squares, Thing } from "./board";

/** Anything that can come under a letter. */
export const comesUnder = ({ on, over }: Thing): boolean =>
  over === undefined && on !== "black";
export const isOnGrid = (
  { x, y, w, h }: ArtFrame,
  { cols, rows }: Squares,
): boolean => x < cols && y < rows && x + w > 0 && y + h > 0;
/** And is on the grid on some board of the strip, or on its way from one to the next. */
export function everUnder(
  thing: Thing,
  { boards }: Strip,
  squares: Squares,
): boolean {
  const frames = boards.flatMap(
    ({ things }) => things?.[thing.id]?.frame ?? [],
  );
  if (!comesUnder(thing) || frames.length === 0) return false;
  const [x, y] = [
    Math.min(...frames.map((f) => f.x)),
    Math.min(...frames.map((f) => f.y)),
  ];
  const w = Math.max(...frames.map((f) => f.x + f.w)) - x;
  const h = Math.max(...frames.map((f) => f.y + f.h)) - y;
  return isOnGrid({ x, y, w, h }, squares);
}

const isMoving = ({ x, y, turn, size, see, line, color }: Mark): boolean =>
  [x, y, turn, size, see, line, color].some((one) => typeof one === "object");

/** Every color a mark is ever in, by its number, and those of all the marks in it. */
const inksOf = (mark: Mark): readonly number[] =>
  mark.marks === undefined
    ? [mark.color ?? 0].flat()
    : mark.marks.flatMap(inksOf);

/** A drawing's marks in two: the ones that never move, and the inks of the rest. */
function parted(marks: readonly Mark[]): { still: Mark[]; inks: number[] } {
  const still: Mark[] = [];
  const inks: number[] = [];
  for (const mark of marks) {
    if (isMoving(mark)) inks.push(...inksOf(mark));
    else if (mark.marks === undefined) still.push(mark);
    else {
      const within = parted(mark.marks);
      inks.push(...within.inks);
      if (within.still.length > 0) still.push({ ...mark, marks: within.still });
    }
  }
  return { still, inks };
}

const rgbOf = (hex: string): Rgb =>
  [1, 3, 5].map((at) =>
    Number.parseInt(hex.slice(at, at + 2), 16),
  ) as unknown as Rgb;

/**
 * The strip's things as they are under everything that moves or comes, or null where something that does is in a
 * color a letter cannot be read on. A color that is laid over a square for a while, in part or whole, never makes
 * it worse than what is there without it or than the color itself.
 */
export function underneath(
  { boards }: Strip,
  things: readonly Thing[],
  light: keyof Colors,
  isFine: (color: Rgb) => boolean,
): readonly Thing[] | null {
  const found: Thing[] = [];
  for (const thing of things) {
    const said = boards.map(({ things }) => things?.[thing.id]);
    const all = said.flatMap((change) => change?.colors?.[light] ?? []);
    const fine = (colors: readonly string[]): boolean =>
      colors.every((color) => isFine(rgbOf(color)));
    /** It comes, goes, or is different on a later board in some other way than along its own. */
    const changes = said
      .slice(1)
      .some(
        (change) =>
          change !== undefined &&
          [change.shown, change.strength, change.colors, change.frame].some(
            (one) => one !== undefined,
          ),
      );
    if (thing.drawing === undefined) {
      if (changes) return null;
      found.push(thing);
      continue;
    }
    if (changes) {
      if (!fine(all)) return null;
      continue;
    }
    const { still, inks } = parted(thing.drawing.marks);
    const colors = said[0]?.colors?.[light] ?? [];
    if (!fine(inks.flatMap((ink) => colors[ink] ?? []))) return null;
    const drawing: Drawing = { ...thing.drawing, marks: still };
    found.push({ ...thing, drawing });
  }
  return found;
}
