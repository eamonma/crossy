// What the New puzzle box makes. Sizes and limits as the outlets that print them have them.
import type {
  Command,
  DocumentRules,
  NewPuzzleOptions,
  StudioDocument,
  Symmetry,
} from "../contracts";

export const SIZES = { mini: 5, daily: 15, sunday: 21 } as const;
export type NamedSize = keyof typeof SIZES;
export const MIN_SIDE = 3;
/** The largest grid a room can play. */
export const MAX_SIDE = 25;

export interface NewPuzzle {
  cols: number;
  rows: number;
  symmetry: Symmetry;
  /** One answer a line, as written. */
  theme: string;
}

/** Symmetries that need as many rows as columns. */
export const needsSquare = (symmetry: Symmetry): boolean =>
  ["quarterTurn", "diagonal", "antiDiagonal"].includes(symmetry);

/** A side typed in a field; null when it is not a whole number that fits. */
export function readSide(text: string): number | null {
  if (!/^[0-9]{1,3}$/.test(text.trim())) return null;
  const side = Number(text.trim());
  return side >= MIN_SIDE && side <= MAX_SIDE ? side : null;
}

const letterCount = (answer: string): number =>
  answer.replace(/[^A-Za-z0-9]/g, "").length;
export const readTheme = (theme: string): string[] =>
  theme
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => letterCount(line) >= 2);
/** The first theme entry with no room in the grid. */
export const tooLong = ({ cols, rows, theme }: NewPuzzle): string | null =>
  readTheme(theme).find((line) => letterCount(line) > Math.max(cols, rows)) ??
  null;

/** The most entries a grid of this size usually has, or null where nobody has a number for it. */
const mostEntries = (cols: number, rows: number): number | null =>
  cols !== rows ? null : cols === 15 ? 78 : cols === 21 ? 140 : null;

export function makePuzzle(
  rules: DocumentRules,
  { cols, rows, symmetry, theme }: NewPuzzle,
): StudioDocument {
  const options: NewPuzzleOptions = {
    cols,
    rows,
    preset: Math.max(cols, rows) <= 7 ? "mini" : "american",
    symmetry,
    themeEntries: readTheme(theme),
  };
  const limit: Command = {
    type: "setRule",
    rules: { maxWordCount: mostEntries(cols, rows) },
  };
  return rules.apply(rules.createDocument(options), limit);
}
