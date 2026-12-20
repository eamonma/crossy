// The structured titles (design/post-game/ENDGAME.md section 5.9), version 2. A room's titles are
// chosen once, beside its picks, and stored as kinds and facts; the words are chosen on read
// (`titlesBody`), so wording can improve without re-choosing a room.
//
// A title is a moment and the people in it: a kind, who it names (nobody, for a moment that is the
// whole room's), when it landed on the solve clock, the squares it lifts, and the counted facts its
// line reads. Up to five play, the rarest last. Nobody is ranked or compared, and no title is
// padding: a room that earned none hears none.
//
// INV-6: no field here can hold a letter. A title names a word by its clue, and otherwise holds
// user ids, squares, seconds, whole numbers and booleans.

import type { ClueRef } from "./play-log";

/** The kinds that can play in the reveal, in the catalogue's order (vectors kinds.json). */
export type TitleKind =
  | "sprinter"
  | "headliner"
  | "ice-breaker"
  | "can-opener"
  | "saboteur"
  | "proofreader"
  | "referee"
  | "house-sitter"
  | "bloodhound"
  | "closer"
  | "safecracker"
  | "cavalry"
  | "seesaw"
  | "pillow-fight"
  | "jinx"
  | "potluck"
  | "hinge"
  | "dominoes"
  | "all-hands"
  | "hunt"
  | "second-wind"
  | "slow-cooker"
  | "blitz"
  | "rush-hour"
  | "wave"
  | "slow-burn"
  | "full-house"
  | "veto";

/** One person's award, a moment two people made, something only the grid could show, the room's. */
export type TitleFamily = "feat" | "pair" | "grid" | "room";

/** What each kind counts: the facts its line reads. Seconds are unrounded `ms / 1000`. */
export interface TitleFacts {
  /** One person's placements, each joined to the last: `count` of them over `spanSeconds`. */
  readonly sprinter: { readonly count: number; readonly spanSeconds: number };
  /** Every square of one of the grid's longest answers, alone. */
  readonly headliner: {
    readonly clue: ClueRef;
    readonly count: number;
    readonly spanSeconds: number;
  };
  /** The placement, in `clue`, that ended `quietSeconds` without a new right square. */
  readonly "ice-breaker": {
    readonly clue: ClueRef;
    readonly quietSeconds: number;
  };
  /** The same, with `followed` placements by anyone in the minute after. */
  readonly "can-opener": {
    readonly clue: ClueRef;
    readonly quietSeconds: number;
    readonly followed: number;
  };
  /** `count` of someone else's right squares wiped in one go, all back `backSeconds` later. */
  readonly saboteur: { readonly count: number; readonly backSeconds: number };
  /** `count` wrong letters someone else left standing, put right in one pass. */
  readonly proofreader: { readonly count: number };
  /** An accepted check this person called; `marked` wrong squares standing when it ran. */
  readonly referee: { readonly marked: number };
  /** `count` placements in a sitting this person typed alone, in a shared room. */
  readonly "house-sitter": { readonly count: number };
  /** A full grid with `wrong` squares wrong, all put right by this person, `huntSeconds` later. */
  readonly bloodhound: { readonly wrong: number; readonly huntSeconds: number };
  /** The last square, in `clue`, after one to go for `heldSeconds`. */
  readonly closer: { readonly clue: ClueRef; readonly heldSeconds: number };
  /** One square in `clue`, right on try number `tries`. */
  readonly safecracker: { readonly clue: ClueRef; readonly tries: number };
  /** `count` placements after a first keystroke at `arrivedSeconds`, past half the grid. */
  readonly cavalry: { readonly count: number; readonly arrivedSeconds: number };
  /** Two people along `clue`, `handoffs` times; `every`: one between every two squares. */
  readonly seesaw: {
    readonly clue: ClueRef;
    readonly handoffs: number;
    readonly every: boolean;
  };
  /** One square in `clue`, written `writes` times by two people in turn. */
  readonly "pillow-fight": { readonly clue: ClueRef; readonly writes: number };
  /** A square in `clue` placed, and the same right letter typed by another `gapSeconds` later. */
  readonly jinx: { readonly clue: ClueRef; readonly gapSeconds: number };
  /** `people` people put letters in `clue`; `oneEach`: every square a different person's. */
  readonly potluck: {
    readonly clue: ClueRef;
    readonly people: number;
    readonly oneEach: boolean;
  };
  /** One letter that finished the across `clue` and the down `other` together. */
  readonly hinge: { readonly clue: ClueRef; readonly other: ClueRef };
  /** `answers` answers finished inside `spanSeconds`. */
  readonly dominoes: { readonly answers: number; readonly spanSeconds: number };
  /** Every one of the `people` who placed a square put a letter in `clue`. */
  readonly "all-hands": { readonly clue: ClueRef; readonly people: number };
  /** A full grid with `wrong` squares wrong, put right by more than one person. */
  readonly hunt: { readonly wrong: number; readonly huntSeconds: number };
  /** A break of `gapSeconds` of wall clock, leading into the last sitting. */
  readonly "second-wind": { readonly gapSeconds: number };
  /** `sittings` sittings over `wallSeconds` of wall clock; its squares are each sitting's first. */
  readonly "slow-cooker": {
    readonly sittings: number;
    readonly wallSeconds: number;
  };
  /** All `squares` squares in `spanSeconds` of play; its squares are the first and last placed. */
  readonly blitz: { readonly squares: number; readonly spanSeconds: number };
  /** `squares` placements in one minute, from `people` people. */
  readonly "rush-hour": { readonly squares: number; readonly people: number };
  /** Placements in a row from `people` different people, inside `spanSeconds`. */
  readonly wave: { readonly people: number; readonly spanSeconds: number };
  /** The longest sitting, `spanSeconds` of wall clock; its squares are its first and last placed. */
  readonly "slow-burn": { readonly spanSeconds: number };
  /** `people` people placed a square; its squares are each one's first, in the order they got in. */
  readonly "full-house": { readonly people: number };
  /** A check was voted down; its squares are the wrong ones standing then. */
  readonly veto: Readonly<Record<string, never>>;
}

/** One title, stored. `userIds` is empty for a moment that is the whole room's. */
export type Title = {
  [K in TitleKind]: {
    readonly kind: K;
    readonly userIds: readonly string[];
    readonly atSeconds: number;
    readonly cells: readonly number[];
    readonly facts: TitleFacts[K];
  };
}[TitleKind];

/**
 * A moment over its kind's floor, before any bar: a title and its `measure`, what the kind's bar
 * is set on. Larger is rarer within a kind.
 */
export type TitleCandidate = Title & { readonly measure: number };

/** A room's titles: whether one person solved it alone, and the reveal in playing order. */
export interface Titles {
  readonly solo: boolean;
  readonly reveal: readonly Title[];
}
