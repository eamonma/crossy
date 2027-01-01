// A show: what a board puts on by itself once its puzzle is solved (PROTOCOL.md section 12, "A show";
// `vectors/stage/README.md` has every rule). Types alone: `packages/stage` reads one and works out what is where.

/** In squares from the grid's top left corner, both from 0. */
export type StagePlace = readonly [column: number, row: number];

export const STAGE_EASES = [
  "even",
  "glide",
  "settle",
  "past",
  "fall",
  "rush",
] as const;
export type StageEase = (typeof STAGE_EASES)[number];

export const STAGE_SOUNDS = [
  "step",
  "pluck",
  "pop",
  "bell",
  "honk",
  "squeak",
  "tick",
  "tock",
  "thud",
  "paper",
  "creak",
  "whoosh",
  "splash",
  "drone",
] as const;
export type StageSound = (typeof STAGE_SOUNDS)[number];

/** A filled path, or one that is drawn along with a `line` this wide. Both in squares. */
export interface PropShape {
  readonly path: string;
  readonly color: string;
  readonly line?: number;
}
/** Something that is not on the board until it is seen. Its own 0 0 stands at `at`. */
export interface Prop {
  readonly id: string;
  readonly at: StagePlace;
  readonly shapes: readonly PropShape[];
}

/** One thing that happens, from a time and for a time, in seconds. What it changes holds until it is said anew. */
export interface StageEvent {
  readonly at: number;
  readonly for: number;
  readonly who?: readonly string[];
  readonly to?: StagePlace;
  readonly row?: number;
  readonly by?: StagePlace;
  readonly hop?: number;
  readonly turn?: number;
  readonly swing?: number;
  readonly pivot?: StagePlace | string;
  readonly size?: number;
  readonly see?: number;
  readonly shake?: number;
  readonly glow?: number;
  readonly color?: string;
  readonly eyes?: number;
  readonly look?: StagePlace | string;
  readonly paper?: number;
  readonly each?: number;
  readonly ease?: StageEase;
  readonly dark?: number;
  readonly torch?: readonly [column: number, row: number, wide: number];
  readonly sound?: StageSound;
  readonly note?: number;
}

export interface Show {
  readonly props: readonly Prop[];
  readonly events: readonly StageEvent[];
  /** When everything starts to go back to its place, in seconds. */
  readonly home: number;
  /** The one moment that stands for the whole, for whoever asks for less motion. In seconds. */
  readonly still: number;
}

/**
 * A show as it is kept. It says how a puzzle ends and spells its letters, so it is an answer: the brand keeps it
 * out of every payload but the one below (INV-6).
 */
export type EndingShow = Show & { readonly __endingShowBrand: unique symbol };
/** One that may be shown: in the answer of `GET /games/{id}/ending`, which only a completed game gives. */
export type ShownShow = Show & { readonly __shownShowBrand: unique symbol };

/** That answer, for a puzzle that ends with a show. */
export interface StagedEnding {
  readonly art: readonly [];
  readonly show: ShownShow;
}

/** The one way a show leaves the server. Whoever calls it has made sure that the game is completed. */
export const showStaged = (show: EndingShow): StagedEnding => ({
  art: [],
  show: show as Show as ShownShow,
});
