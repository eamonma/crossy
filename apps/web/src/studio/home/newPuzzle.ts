// What the New puzzle box makes. Sizes and limits as the outlets that print them have them.
import { createDocument, lettersOf } from "@crossy/studio";
import type { StudioDocument, Symmetry } from "../contracts";
import { plain } from "../written";

export const SIZES = { mini: 5, daily: 15, sunday: 21 } as const;
export type NamedSize = keyof typeof SIZES;
export const MIN_SIDE = 3;
/** The largest grid a room can play. */
export const MAX_SIDE = 25;

export interface NewPuzzle {
  cols: number;
  rows: number;
  symmetry: Symmetry;
  /** One answer a line, as written, accents and all. */
  theme: string;
}

/** In the order they are offered. */
export const SYMMETRIES = [
  "rotational",
  "leftRight",
  "upDown",
  "quarterTurn",
  "diagonal",
  "antiDiagonal",
  "none",
] as const satisfies readonly Symmetry[];
/** Symmetries that need as many rows as columns. */
export const needsSquare = (symmetry: Symmetry): boolean =>
  ["quarterTurn", "diagonal", "antiDiagonal"].includes(symmetry);

/** A side typed in a field; null when it is not a whole number that fits. */
export function readSide(text: string): number | null {
  if (!/^[0-9]{1,3}$/.test(text.trim())) return null;
  const side = Number(text.trim());
  return side >= MIN_SIDE && side <= MAX_SIDE ? side : null;
}

const letterCount = (answer: string): number => lettersOf(answer).length;
export const readTheme = (theme: string): string[] =>
  theme
    .split("\n")
    .map((line) => plain(line).trim())
    .filter((line) => letterCount(line) >= 2);
/** The first theme entry with no room in the grid. */
export const tooLong = ({ cols, rows, theme }: NewPuzzle): string | null =>
  readTheme(theme).find((line) => letterCount(line) > Math.max(cols, rows)) ??
  null;

export const makePuzzle = ({
  cols,
  rows,
  symmetry,
  theme,
}: NewPuzzle): StudioDocument =>
  createDocument({
    cols,
    rows,
    preset: Math.max(cols, rows) <= 7 ? "mini" : "american",
    symmetry,
    themeEntries: readTheme(theme),
  });
