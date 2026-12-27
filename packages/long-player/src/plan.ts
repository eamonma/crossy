// A solved puzzle's back, laid out: every word, drop and piece with its place, as plain data that a worker can be
// sent (bake.ts). INV-6: names, a title and who placed what, and never a letter of the solution. Pure.
import { labelOf } from "./label";
import { canCut, measuredOn, widthOf } from "./letters";
import type { OwnWidth, Round } from "./letters";
import { lineOf } from "./line";
import type { Piece } from "./line";
import { ringsOf } from "./names";
import type { There } from "./names";
import { NUMBERS } from "./numbers";
import { windingOf } from "./winding";

/** What a back is made from: what the floor is sent, and its words as the reader's language has them. */
export interface BackFacts {
  /** "No. 47". */
  readonly number: string;
  readonly title: string;
  /** The day, and how long it took where that is known. */
  readonly facts: readonly string[];
  readonly there: There;
  readonly rows: number;
  readonly cols: number;
  /** A row to each, `#` where a square is black. */
  readonly mask: readonly string[];
  /** The slot each of those who placed a square wore. */
  readonly slots: readonly (number | null)[];
  readonly squares: readonly (number | null)[];
  readonly order: readonly number[];
}

/** Words and where they stand, from the puzzle's middle. */
export interface PlacedWords {
  readonly words: string;
  readonly high: number;
  /** Straight, the start of its foot; or round the middle. */
  readonly on: { readonly x: number; readonly y: number } | Round;
  /** They are drawn in the phone's own face. */
  readonly own: boolean;
}
export interface Plan {
  /** Its sides, the longer 1000. */
  readonly wide: number;
  readonly tall: number;
  /** How much smaller all of it is drawn, about the middle, on a very narrow puzzle. */
  readonly scale: number;
  readonly winding: {
    readonly half: number;
    readonly rings: number;
    readonly placed: number;
    readonly unknown: number;
  };
  readonly pieces: readonly Piece[];
  readonly words: readonly PlacedWords[];
  /** The drops of colour before the names. */
  readonly drops: readonly {
    readonly x: number;
    readonly y: number;
    readonly slot: number | null;
  }[];
}

export function planOf(back: BackFacts, own: OwnWidth): Plan {
  const { rows, cols, mask, slots, squares, order } = back;
  const longer = Math.max(rows, cols);
  const [wide, tall] = [(cols / longer) * 1000, (rows / longer) * 1000];
  const half = Math.max(NUMBERS.slab.least, Math.min(wide, tall) / 2);
  const scale = Math.min(wide, tall) / 2 / half;
  const white = mask.join("").replaceAll("#", "").length;
  const { pieces, unknown } = lineOf({ people: slots, squares, order, white });
  const { rings, said } = ringsOf(back.there, half, own);
  const winding = { half, rings, placed: order.length, unknown };
  const { label } = windingOf(winding);

  const { high: N } = NUMBERS.names;
  const { number } = NUMBERS;
  const place = (
    words: string,
    high: number,
    on: PlacedWords["on"],
  ): PlacedWords => ({ words, high, on, own: !canCut(words) });
  const lines = labelOf(
    { title: back.title, facts: back.facts, r: label },
    own,
  );
  return {
    ...{ wide, tall, scale, winding, pieces },
    words: [
      ...said.map(({ words, r, at, foot }) => place(words, N, { r, at, foot })),
      ...lines.map(({ words, high, y }) =>
        place(words, high, { x: -widthOf(words, high, own) / 2, y }),
      ),
      place(back.number, number.high, {
        x: number.x - wide / 2 / scale,
        y: number.y - tall / 2 / scale,
      }),
    ],
    drops: said.flatMap(({ drops, ...round }) =>
      drops.map(({ slot, at }) => {
        const on = measuredOn(round, N);
        const a = (at * Math.PI) / 180;
        return { slot, x: Math.cos(a) * on, y: Math.sin(a) * on };
      }),
    ),
  };
}
