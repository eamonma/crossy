// Draws a shared picture: the crew's own record (packages/long-player), half out of a sleeve that is the finished board,
// in the crew's own light. What stands where is setOut.ts's. It takes about a second and is meant for a painting thread
// (painterThread.ts), never for the one that answers requests.
import { Resvg } from "@resvg/resvg-js";
import {
  Bed,
  NUMBERS,
  canCut,
  light,
  lineOf,
  widthOf,
} from "@crossy/long-player";
import type { Inlay } from "@crossy/long-player";
import {
  BRAND,
  LOCKUP_BAND,
  LOCKUP_WIDTH,
  lockupSvg,
  wordmarkBandSvg,
} from "@crossy/share-card";
import { HELD, tableOf } from "./ground";
import { ownFace, ownWidth, sayable } from "./ownFace";
import { png } from "./png";
import { setOut } from "./setOut";
import type { Line, SetOut } from "./setOut";
import { SHAPES } from "./solve";
import type { Asked, SharedSolve } from "./solve";

/** A record with one ring of names about it, though none are said here. */
const LAID = { half: 500, rings: 1 } as const;
const RADIUS = LAID.half - NUMBERS.names.edge - NUMBERS.disc.under;
/** How high the sleeve stands off the table: over the record it is drawn over. */
const STANDS = 14;
/** A name is darker than what is under it. */
const NAME = "#2B261D";
/** What words are inked with: a title, names, and what each person was like. Undefined is the ink of the record itself. */
interface Inks {
  readonly title?: string;
  readonly name: string;
  readonly persona?: string;
}
const ON_CLAY: Inks = { name: NAME };
const ON_DARK: Inks = {
  title: BRAND.bone,
  name: BRAND.bone,
  persona: "#B9B5AC",
};

export function draw({
  solve: given,
  shape,
  dark,
}: Asked): Uint8Array<ArrayBuffer> {
  const solve = sayableIn(given);
  const [W, H] = SHAPES[shape];
  const set = setOut(solve, shape);
  const { record, label, sleeve, board, maker } = set;
  /** Pixels to a length, and lengths to a pixel. */
  const k = record[2] / RADIUS;
  const bed = new Bed({
    ...{ wide: W, tall: H, k, from: [0, 0] },
    dark: false,
    table: tableOf(dark),
  });
  const write = (line: Line, ink?: string): void => {
    const { words } = line;
    const [high, x, y] = [line.high / k, line.x / k, line.y / k];
    const face = canCut(words) ? undefined : ownFace(words, high, k);
    bed.write({ words, high, on: { x, y } }, face, ink);
  };

  const [x, y] = [record[0] / k, record[1] / k];
  const { pieces, winding } = lineOn(solve);
  const pin = bed.record({ x, y, winding, pieces, loose: true });
  if (label) labelled(bed, solve.facts, x, y, k);
  bed.sleeve({
    ...{ x: sleeve[0] / k, y: sleeve[1] / k },
    ...{ wide: sleeve[2] / k, tall: sleeve[3] / k, up: STANDS },
    board: { ...solve, slots: solve.people.map(({ slot }) => slot) },
    at: [board[0] / k, board[1] / k],
    side: board[2] / k,
  });
  // The tall one's are printed on the sleeve, which is clay on either ground.
  const inks = dark && shape !== "tall" ? ON_DARK : ON_CLAY;
  for (const line of set.lines) write(line, inks.title);
  for (const { slot, drop, name, persona } of set.credits) {
    bed.drop(drop[0] / k, drop[1] / k, slot, drop[2] / k);
    for (const line of name) write(line, inks.name);
    if (persona) write(persona, inks.persona);
  }
  if (maker) mark(bed, maker[0] / k, maker[1] / k, maker[2] / k, k, dark);

  const longer = Math.max(W, H);
  const seen = light(
    {
      ...bed.baked(),
      // The brass is where the line ends, unless the sleeve is over it.
      pin:
        pin === null || under(set, pin[0] * k, pin[1] * k)
          ? null
          : [
              (pin[0] * k - W / 2) / longer,
              (pin[1] * k - H / 2) / longer,
              (NUMBERS.pin.r * k) / longer,
            ],
    },
    {
      ...{ held: HELD, dark: false, k },
      record: [record[0], record[1]],
    },
  );
  return png(W, H, seen);
}
/** With every name and the title in characters there are faces for. */
function sayableIn(solve: SharedSolve): SharedSolve {
  const { title, people, instead } = solve;
  return {
    ...solve,
    title: sayable(title) || instead.title,
    people: people.map((person) => ({
      ...person,
      name: sayable(person.name) || instead.name,
    })),
  };
}
const under = ({ sleeve: [x, y, w, h] }: SetOut, a: number, b: number) =>
  a >= x && b >= y && a <= x + w && b <= y + h;

/** The line and how it winds. For a game with no log all of it is cut and none of it filled. */
function lineOn({ mask, people, squares, order }: SharedSolve) {
  const white = mask.join("").replaceAll("#", "").length;
  const slots = people.map(({ slot }) => slot);
  const { pieces, unknown } = lineOf({ people: slots, squares, order, white });
  return { pieces, winding: { ...LAID, placed: order.length, unknown } };
}

/** The label: whose record it is over the hole, and under it the day and how long it took. */
function labelled(
  bed: Bed,
  facts: readonly string[],
  x: number,
  y: number,
  k: number,
): void {
  const wide = 236;
  mark(bed, x - wide / 2, y - 108, wide, k, false);
  facts.forEach((words, i) => {
    const high = 38;
    const on = {
      x: x - widthOf(words, high, ownWidth) / 2,
      y: y + 78 + i * 53,
    };
    const face = canCut(words) ? undefined : ownFace(words, high, k);
    bed.write({ words, high, on }, face);
  });
}

/** The mark, `wide` lengths across: Crosstopher asleep with the gold beside him, level, and the word, cut in. */
function mark(
  bed: Bed,
  x: number,
  y: number,
  wide: number,
  k: number,
  dark: boolean,
): void {
  const scale = (wide * k) / LOCKUP_WIDTH;
  const word = LOCKUP_BAND.mark + LOCKUP_BAND.gap;
  const ink = dark ? BRAND.bone : BRAND.ink;
  const picture = (across: number, inner: string): Inlay => {
    const { width, height, pixels } = new Resvg(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.ceil(across * scale)}" height="${Math.ceil(LOCKUP_BAND.height * scale)}">${inner}</svg>`,
      { font: { loadSystemFonts: false } },
    ).render();
    return { wide: width, tall: height, rgba: pixels };
  };
  const size = LOCKUP_BAND.height * scale;
  const him = picture(word, lockupSvg(0, 0, size, dark ? "dark" : "light").svg);
  const crossy = `<g transform="scale(${scale})">${wordmarkBandSvg(ink)}</g>`;
  bed.inlay(x, y, him, 0);
  bed.inlay(x + (word * scale) / k, y, picture(LOCKUP_BAND.word, crossy), 1.6);
}
