// A help article as data: what parse.ts makes of a file in help/, before any name in it is looked up.
// The format, for whoever writes one, is in ../README.md.
import type { Direction } from "@crossy/engine";
import type { Feature } from "@crossy/protocol";

/** What an article can speak of: the website, and the app on each phone. */
export const DEVICES = ["web", "ios", "android"] as const;
export type Device = (typeof DEVICES)[number];

/** Something wrong with the help, where it is, and what to do about it. */
export interface Problem {
  readonly rule: string;
  /** `help/join.md:34`, or a file alone. */
  readonly where: string;
  readonly message: string;
}

export type Inline =
  | { readonly kind: "text"; readonly text: string }
  | {
      readonly kind: "name";
      readonly key: string;
      readonly args: Readonly<Record<string, string>>;
    }
  | { readonly kind: "keys"; readonly shortcut: string }
  | { readonly kind: "link"; readonly text: string; readonly to: string };

export type Words = readonly Inline[];

/** A square, and the way somebody on it is facing. */
export interface Place {
  readonly square: number;
  readonly direction: Direction;
}

/** A board the product draws. Its squares are numbered from 0, along each row. */
export interface Board {
  /** A room as somebody in it sees it, a maker's grid, or a board the reader can type on. */
  readonly shows: "room" | "making" | "try";
  readonly cols: number;
  readonly rows: number;
  readonly blocks: readonly number[];
  readonly letters: Readonly<Record<number, string>>;
  readonly you: Place | null;
  /** Who else is on the board, by name. */
  readonly friends: Readonly<Record<string, Place>>;
  /** Squares of the theme entries, and of the words not accepted yet, in a maker's grid. */
  readonly theme: readonly number[];
  readonly suggested: readonly number[];
  /** What the reader has to put where, on a board to try. */
  readonly wants: Readonly<Record<number, string>>;
  /** What the board shows, in words. */
  readonly says: string;
  /** What is said once the reader has done what the board asks. Only on a board to try. */
  readonly done: string | null;
}

export type Block = { readonly line: number } & (
  | { readonly kind: "text"; readonly words: Words }
  | {
      readonly kind: "list";
      readonly ordered: boolean;
      readonly items: readonly Words[];
    }
  | { readonly kind: "board"; readonly board: Board }
);

export interface Part {
  /** The heading's own address in the article, or null for what stands before the first. */
  readonly id: string | null;
  readonly title: string | null;
  readonly line: number;
  readonly flag: Feature | null;
  /** The devices this part speaks of, or null for all of the article's. */
  readonly platforms: readonly Device[] | null;
  readonly blocks: readonly Block[];
}

export interface Answer {
  readonly devices: readonly Device[];
  readonly words: Words;
}

export interface Article {
  readonly slug: string;
  readonly title: string;
  readonly group: string;
  readonly platforms: readonly Device[];
  readonly flag: Feature | null;
  /** The article's word in the crossword on the first page. */
  readonly entry: string;
  /** Words that hold a place until they are written. */
  readonly standIn: boolean;
  readonly watches: {
    readonly vectors: readonly string[];
    readonly keys: readonly string[];
  };
  readonly why: string;
  /** Who the article was written for, for whoever reads it again. Not given to the site. */
  readonly reader: string | null;
  /** The first line of the article. One for all its devices, or several that share them out. */
  readonly answers: readonly Answer[];
  readonly parts: readonly Part[];
}

export const fileOf = (slug: string): string => `help/${slug}.md`;
