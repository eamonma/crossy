// A dressed puzzle's boards (PROTOCOL.md section 12, "A strip of boards"; `vectors/boards/README.md` has every
// rule). Types alone: `packages/boards` reads them, plays them and cuts a strip in two.
import type { ArtFrame, ArtLayer, EndingPicture } from "./art";

// ---- A drawing

/** One value, or several that a mark passes through, evenly spaced. */
export type Track = number | readonly number[];

/** Where a mark is drawn: the last ones may be left off. `late` moves its part of the way. */
export type Place = readonly [
  x: number,
  y: number,
  turn?: number,
  size?: number,
  late?: number,
];

export const EASES = ["even", "gentle", "settle", "past"] as const;
export type Ease = (typeof EASES)[number];

/** What a mark is: a path that is filled or drawn along, soft light this far out, or a group of marks. */
interface PathInk {
  readonly path: number;
  readonly glow?: never;
  readonly marks?: never;
}
interface GlowInk {
  readonly glow: number;
  readonly path?: never;
  readonly marks?: never;
}
interface StillGroup {
  readonly marks: readonly StillMark[];
  readonly path?: never;
  readonly glow?: never;
}
interface MovingGroup {
  readonly marks: readonly Mark[];
  readonly path?: never;
  readonly glow?: never;
}

interface Where {
  /** Every place it is drawn at. One, where its own numbers say, when there are none. */
  readonly at?: readonly Place[];
  /** The path it is seen inside of. */
  readonly in?: number;
  /** The ends of its line are cut off square. */
  readonly cut?: true;
}
/** A mark that never moves. What everybody is sent has no others, so how a board will end has no way in (INV-6). */
export type StillMark = (PathInk | GlowInk | StillGroup) &
  Where & {
    readonly color?: number;
    readonly line?: number;
    readonly see?: number;
  };
export type Mark = (PathInk | GlowInk | MovingGroup) &
  Where & {
    readonly color?: Track;
    readonly line?: Track;
    readonly see?: Track;
    readonly x?: Track;
    readonly y?: Track;
    readonly turn?: Track;
    readonly size?: Track;
    /** Which part of `state` it moves in. */
    readonly when?: Part;
    readonly ease?: Ease;
  };
export interface Drawing<M = Mark> {
  /** What is laid on the frame: `[x, y, w, h]`. Nothing outside it is drawn. */
  readonly box: readonly [x: number, y: number, w: number, h: number];
  readonly paths: readonly string[];
  readonly marks: readonly M[];
}

/** By day and by night, `#rrggbb`, as many of one as of the other. */
export interface Colors {
  readonly day: readonly string[];
  readonly night: readonly string[];
}

// ---- The first board, which everybody is sent

/** A layer of `ClientPuzzle.art` that is drawn from shapes, beside `ArtLayer`, which is a picture. */
export interface DrawnLayer {
  readonly drawing: Drawing<StillMark>;
  readonly colors: Colors;
  readonly alt: string | null;
  readonly frame: ArtFrame;
  readonly on?: On;
  readonly strength?: number;
}

/** Which squares something keeps to. Without it, it is drawn wherever it lies. */
export const ONS = ["black", "open"] as const;
export type On = (typeof ONS)[number];

/** A layer of `ClientPuzzle.art`, whatever draws it. */
export type BoardLayer =
  (ArtLayer & { readonly on?: On; readonly strength?: number }) | DrawnLayer;

// ---- The strip

/** How something comes or goes. Anything but `once` is over the squares, one after another. */
export const WAYS = [
  "once",
  "top",
  "foot",
  "left",
  "right",
  "centre",
  "scatter",
] as const;
export type Way = (typeof WAYS)[number];

/** From when to when, in parts of the whole. */
export type Part = readonly [from: number, to: number];

export const OVERS = ["dark", "letters"] as const;
export type Over = (typeof OVERS)[number];

export type Thing<Picture = string> = {
  readonly id: string;
  readonly on?: On;
  readonly over?: Over;
  /** How long its own way takes, for working out what a maker has not said. It is never sent. */
  readonly ms?: number;
} & (
  | { readonly drawing: Drawing; readonly picture?: never }
  | { readonly picture: Picture; readonly drawing?: never }
);

/** What a board says of a thing. What it does not say is as on the board before. */
export interface ThingChange {
  readonly shown?: number;
  readonly way?: Way;
  readonly state?: number;
  readonly strength?: number;
  readonly colors?: Colors;
  readonly frame?: ArtFrame;
  readonly alt?: string | null;
  /** Of this board alone. */
  readonly when?: Part;
  readonly moves?: Part;
}
export interface SquaresChange {
  readonly cells: readonly number[];
  /** One after another as they are listed, where it is not said. */
  readonly way?: Way;
  readonly when?: Part;
}
export interface Board {
  /** How long it takes to come from the board before. */
  readonly ms?: number;
  /** How long it then stays. */
  readonly hold?: number;
  readonly things?: Readonly<Record<string, ThingChange>>;
  readonly dark?: { readonly to: number; readonly when?: Part };
  /** The squares whose letters have left. */
  readonly gone?: SquaresChange;
  /** The squares whose letters shine, and what they spell. */
  readonly lit?: SquaresChange & { readonly line?: string };
}
export interface Strip<Picture = string> {
  readonly things: readonly Thing<Picture>[];
  /** Two or more. People solve on the first, and the puzzle ends on the last. */
  readonly boards: readonly Board[];
}

/**
 * A whole strip, ready to be played: an answer, which a completed game alone may tell (INV-6). It is made by
 * `cutStrip` and by nothing else.
 */
export type EndingStrip = Strip<EndingPicture> & {
  readonly __endingStripBrand: unique symbol;
};

// ---- What a drawing is made from, where a puzzle is made. Nobody who plays one is sent any of this.

/**
 * What a maker has in place of plain black squares: a few marks on one square, 12 by 12 from its top left corner, that
 * come again on the next. The squares are windows on one paper, so a mark over an edge comes in at the edge beside it.
 *
 * Color 0 is the ground. A color belongs to one part, so a part can have another without the rest changing.
 */
export interface LookPattern {
  /** It lies on the open squares, and has no ground there. Otherwise on the black ones. */
  over?: "open";
  /** It comes round again every two squares by two, 24 by 24, and not every one. */
  size?: 2;
  /** How round the corners of a group of black squares are, 0 to 6. */
  round?: number;
  /** Where its change begins, square by square. All at once where nothing is said. */
  from?: Way;
  /** The first lies lowest. */
  parts: PatternPart[];
}
/** What a maker has one word for: the bars of a fence, or its ivy. */
export interface PatternPart {
  id: string;
  name?: string;
  /** On every square. */
  every?: PatternMark[];
  /** In place of `every` on a black square with no other beside it. An empty list is nothing there. */
  alone?: PatternMark[];
  /** On each side that meets an open square, drawn as if that side were the top. */
  side?: PatternMark[];
  /** On each corner that stands out, drawn as if it were the top left one. */
  corner?: PatternMark[];
  /** Lines that follow the outside of a group: how far in, and how wide. */
  edge?: PatternEdge[];
}
/**
 * One shape, by its numbers `n`. `dot`: x, y, radius, and from and to for a slice. `ring`: x, y, radius, width, and the
 * same. `line`: width, then two points or more. `leaf`: from, to, width. `block`: three points or more. Degrees are
 * clockwise from the right.
 */
export interface PatternMark {
  shape: string;
  color: number;
  n: number[];
  /** On this share of the squares alone. Marks with the same share are on the same squares. */
  some?: number;
  /** What is different about it once the pattern has changed (`{thing}/state`). */
  then?: {
    turn?: number;
    move?: [number, number];
    grow?: number;
    color?: number;
  };
  /** It is not there until then, and grows from its middle. */
  later?: true;
}
export interface PatternEdge {
  color: number;
  at: number;
  width: number;
}
