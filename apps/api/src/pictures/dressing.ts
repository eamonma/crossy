// The one place a strip of boards comes in (PROTOCOL.md section 12, "A strip of boards"), for whatever makes a
// puzzle here. No route takes one from outside.
//
// What a maker has is read as though anybody had written it, every time in it is worked out, it is held to the
// limits that every player holds it to, and it is cut in two: what the board looks like while people solve, which
// goes to everybody, and the whole strip, which waits with the answers (INV-6).
//
// A strip that is refused, or a part of one that is passed over, is for whoever makes the puzzle to hear, and for
// nobody who solves it: that there is something to refuse says that the puzzle has an ending.
import {
  cutStrip,
  overLimits,
  readLayers,
  readStrip,
  timed,
} from "@crossy/boards";
import type { Limit } from "@crossy/boards";
import type { ServerPuzzle } from "@crossy/protocol";
import type { Strip } from "@crossy/protocol/boards";

/** A limit that it is over, squares that hold no letter of this puzzle, or nothing that is a strip. */
export type Refusal = Limit | "squares" | "unreadable";
export type Dressed =
  | {
      readonly ok: true;
      readonly puzzle: ServerPuzzle;
      /** Where the maker said something that nobody knows, such as `boards.1.things.river.sound`. */
      readonly passedOver: readonly string[];
    }
  | { readonly ok: false; readonly refused: readonly Refusal[] };

const no = (...refused: readonly Refusal[]): Dressed => ({
  ok: false,
  refused,
});

export function dressPuzzle(puzzle: ServerPuzzle, made: unknown): Dressed {
  const strip = readStrip(made);
  if (strip === null) return no(...whyNot(made));
  if (!hasSquares(puzzle, strip)) return no("squares");
  const over = overLimits(timed(strip));
  if (over.length > 0) return no(...over);
  const { art, ending } = cutStrip(strip);
  // A drawing at rest can be longer to write down than one that moves.
  if (art !== null && readLayers(art).length !== art.length) return no("bytes");
  const { art: wasArt, ending: wasEnding, ...bare } = puzzle;
  void [wasArt, wasEnding];
  return {
    ok: true,
    puzzle: {
      ...bare,
      ...(art !== null && { art }),
      ...(ending !== null && { ending: { art: [], strip: ending } }),
    },
    passedOver: missingFrom(made, strip),
  };
}

/** `readStrip` says only that there is none. Counting what came says whether it was too much. */
function whyNot(made: unknown): readonly Refusal[] {
  try {
    const over = overLimits(made as Strip);
    return over.length > 0 ? over : ["unreadable"];
  } catch {
    return ["unreadable"];
  }
}

function hasSquares(
  { rows, cols, blocks }: ServerPuzzle,
  { boards }: Strip,
): boolean {
  const black = new Set(blocks);
  return boards
    .flatMap(({ gone, lit }) => [...(gone?.cells ?? []), ...(lit?.cells ?? [])])
    .every((cell) => cell < rows * cols && !black.has(cell));
}

/** Where `made` says what `read` does not have. A list that came out shorter is named whole. */
function missingFrom(made: unknown, read: unknown, at = ""): string[] {
  if (read === undefined || (read === "" && made !== "")) return [at];
  if (typeof made !== "object" || made === null) return [];
  if (Array.isArray(made) && made.length !== (read as unknown[]).length)
    return [at];
  return Object.entries(made).flatMap(([key, value]) =>
    missingFrom(
      value,
      (read as Record<string, unknown>)[key],
      at === "" ? key : `${at}.${key}`,
    ),
  );
}
