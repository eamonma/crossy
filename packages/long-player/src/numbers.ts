// Every number that decides how the back of a solved puzzle looks (long-player.json), as this package reads
// them. The file is the one place they are; the phones take it whole.
import file from "../long-player.json";

/** `>` is an open side of a letter, `/` one that leans. */
type Side = "|" | ")" | ">" | "/";
interface Cut {
  readonly wide: number;
  readonly sides: string;
  readonly cut: string;
}
interface Letters {
  readonly step: number;
  readonly space: number;
  readonly unspaced: number;
  readonly room: Readonly<Record<Side, number>>;
  readonly tall: { readonly of: string; readonly by: number };
  readonly middle: Readonly<Record<string, number>>;
  readonly cuts: Readonly<Record<string, Cut>>;
  readonly crossed: Readonly<Record<string, readonly string[]>>;
  readonly marks: Readonly<
    Record<string, { readonly cut: string; readonly under: boolean }>
  >;
  readonly accented: Readonly<Record<string, readonly string[]>>;
  readonly closer: Readonly<Record<string, number>>;
}
export type NumberedSide = Side;

export const NUMBERS = file;
export const LETTERS: Letters = file.letters;

/** What a back is painted with: `#rrggbb`. */
export interface Colours {
  /** The twelve, and somebody whose colour nobody remembers. */
  readonly people: readonly string[];
  readonly clay: string;
  readonly disc: string;
  readonly label: string;
  readonly ink: string;
  readonly brass: string;
}
export const coloursOf = (dark: boolean): Colours =>
  dark ? file.colours.night : file.colours.day;
/** Somebody whose colour nobody remembers, among `people`. */
export const NOBODY = 12;
