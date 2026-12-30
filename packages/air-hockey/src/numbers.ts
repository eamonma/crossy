// Every number the platforms have to agree on (air-hockey.json), as this package reads them. The file is the one
// place they are; the phones take it whole.
import file from "../air-hockey.json";

/** How an animal plays. */
export interface Way {
  readonly home: number;
  readonly follows: { readonly share: number; readonly most: number };
  readonly leans: readonly number[];
  readonly leansFor: readonly number[];
  readonly notices: readonly number[];
  readonly homeward: number;
  readonly across: number;
  readonly behind: number;
  readonly savesOver: number;
  readonly wrong: { readonly straight: number; readonly banked: number };
  readonly hard: readonly number[];
  readonly banks: { readonly left: number; readonly right: number };
  readonly takesTurns: boolean;
  readonly aims: readonly number[];
  readonly reach: number;
  readonly patience: number;
  readonly staysOut: number;
  readonly lesser: number;
}
export type WayName = keyof typeof file.ways;

export const NUMBERS = file;
export const WAYS: Readonly<Record<WayName, Way>> = file.ways;

/** How the animal of a title plays. One that is not in the file plays steadily. */
export function wayOf(kind: string): WayName {
  const plays: Readonly<Record<string, string>> = file.plays;
  return Object.hasOwn(plays, kind) ? (plays[kind] as WayName) : "steady";
}
