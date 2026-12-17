// The structured pick (design/post-game/ENDGAME.md section 8, "The stored pick"). A pick is
// one moment the endgame stops on: where it sits on the solve clock, the squares to light, and
// its kind's facts. The facts are what `sentences` reads to choose words, and what Wave 18.4
// stores once per room, so that a retune of the picker or a rewording never changes an old
// room behind its back.
//
// This file is types only. Every kind of section 8's table is here, the kinds no code picks
// any more included, because `sentences` covers them all: a room keeps the picks the version
// that chose it made. Kinds are append-only, so a rule that picks a different moment for a slot
// is a new kind (`first-letter` beside version 1's `first-square`), never a redefinition.
//
// INV-6: a pick holds no letter. Its fields are user ids, squares, clues, seconds and whole
// numbers, so a typed value in one would be a type error, not a missed strip.
//
// A sentence about a wrong letter never names who typed it (section 6.1), and the rule is
// kept here, where there is nothing to forget: `WrongLetterPick` has no field for the typist.
// Its one person is whoever replaced or erased the letter, and null when that is the typist.

import type { ClueRef } from "./play-log";

/**
 * Where a pick sits in the order that breaks a tie in time. Versions 1 and 2 had eight slots
 * (section 5.3); version 3 adds one for each new kind (section 5.8), and a slot may hold
 * several beats, never two at one time.
 */
export type PickSlot =
  | "opening"
  | "everyone"
  | "stall"
  | "holdout"
  | "clash"
  | "run"
  | "hands"
  | "double"
  | "long"
  | "halfway"
  | "togo"
  | "decision"
  | "break"
  | "finish";

/**
 * Version 3's two tiers (section 5.8): a full moment keeps today's treatment, a beat is one
 * short line that never stops or slows the play. Absent on a pick versions 1 and 2 stored,
 * which reads as full.
 */
export type PickTier = "full" | "beat";

/**
 * What every pick carries. Seconds are on the solve clock (section 4), `ms / 1000`.
 *
 * `atSeconds` is when the moment landed and where its row sits. `fromSeconds` is where it
 * began, equal to `atSeconds` for an instant. `playFromSeconds` is where its lead-in starts
 * (section 5.4). `cells` are the squares to light, the first being the one to look at.
 */
interface PickBase {
  readonly tier?: PickTier;
  readonly atSeconds: number;
  readonly fromSeconds: number;
  readonly playFromSeconds: number;
  readonly cells: readonly number[];
}

/**
 * The opening from version 2: the game's first letter, right or wrong. `userId` typed it and
 * `clue` is its square's word. It holds nothing about whether the letter was right, so its one
 * sentence reads true either way.
 */
export interface FirstLetterPick extends PickBase {
  readonly slot: "opening";
  readonly kind: "first-letter";
  readonly userId: string;
  readonly clue: ClueRef;
}

/**
 * Version 1's opening: the first placement. No picker makes it any more; rooms version 1 chose
 * keep it as stored. `firstWord` is the first word row; it is a stored fact that no sentence
 * reads since `opening.word` was retired.
 */
export interface FirstSquarePick extends PickBase {
  readonly slot: "opening";
  readonly kind: "first-square";
  readonly userId: string;
  readonly clue: ClueRef;
  readonly firstWord: {
    readonly clue: ClueRef;
    readonly atSeconds: number;
  } | null;
}

/**
 * Nobody typed. `userId` typed next, in `clue`; `erased` when that keystroke was an erasure.
 * `followed` is the placements in the window after it, or null when under the floor.
 */
export interface SilencePick extends PickBase {
  readonly slot: "stall";
  readonly kind: "silence";
  readonly gapSeconds: number;
  readonly userId: string;
  readonly erased: boolean;
  readonly clue: ClueRef;
  readonly followed: number | null;
}

/** People typed `typed` letters and no square went in. `userId` placed the next, in `clue`. */
export interface NoPlacementPick extends PickBase {
  readonly slot: "stall";
  readonly kind: "no-placement";
  readonly gapSeconds: number;
  readonly typed: number;
  readonly userId: string;
  readonly clue: ClueRef;
  readonly followed: number | null;
}

/**
 * A wrong letter that stood. `userId` is who replaced or erased it, never who typed it: it
 * is null when the typist fixed their own letter, which is most wrong letters, and the
 * sentences then take their nameless forms. `passes` are the letters typed in the words
 * through it while it stood.
 */
export interface WrongLetterPick extends PickBase {
  readonly slot: "holdout";
  readonly kind: "wrong-letter";
  readonly stoodSeconds: number;
  readonly userId: string | null;
  readonly erased: boolean;
  readonly clue: ClueRef;
  readonly passes: number;
  readonly wordsFinished: number;
}

/**
 * `userId` wrote over `count` finished squares. `count` is distinct squares, the length of
 * `cells`, not the keystrokes that did it: OVERWRITE_MIN is a floor on keystrokes, so a go of
 * two keystrokes in one square has a `count` of 1. `ownerId` is their one owner, or null when
 * they had more than one. `stayedWrong` is stored, not derived from `restoredSeconds`, so a
 * later change to the floor between the two sentences does not reword a stored room.
 */
export interface WrittenOverPick extends PickBase {
  readonly slot: "clash";
  readonly kind: "written-over";
  readonly userId: string;
  readonly count: number;
  readonly ownerId: string | null;
  readonly restoredSeconds: number;
  readonly stayedWrong: boolean;
}

/** Two people wrote over each other `count` times in one square of `clue`. */
export interface TradedPick extends PickBase {
  readonly slot: "clash";
  readonly kind: "traded";
  readonly userIds: readonly [string, string];
  readonly count: number;
  readonly clue: ClueRef;
}

/** `userId` placed `count` squares between `fromSeconds` and `atSeconds`. */
export interface RunPick extends PickBase {
  readonly slot: "run";
  readonly kind: "run";
  readonly userId: string;
  readonly count: number;
  readonly wordsFinished: number;
}

/**
 * An accepted room check. `vote` is the passing vote that led to it, or null for a check
 * older than check votes. `marked` squares were wrong, and all stood correct
 * `clearedSeconds` later.
 */
export interface CheckPick extends PickBase {
  readonly slot: "decision";
  readonly kind: "check";
  readonly userId: string;
  readonly vote: {
    readonly approvals: number;
    readonly electorate: number;
  } | null;
  readonly marked: number;
  readonly clearedSeconds: number;
}

/** A check vote that did not pass. `userId` called it at `calledSeconds`. */
export interface VotePick extends PickBase {
  readonly slot: "decision";
  readonly kind: "vote";
  readonly userId: string;
  readonly calledSeconds: number;
  readonly approvals: number;
  readonly electorate: number;
  readonly outcome: "failed" | "cancelled";
}

/**
 * The break between sittings. `gapSeconds` is wall clock, the one span here that is not on
 * the solve clock. `userId` typed first in sitting `sitting`, which counts from 2.
 */
export interface BreakPick extends PickBase {
  readonly slot: "break";
  readonly kind: "break";
  readonly gapSeconds: number;
  readonly userId: string;
  readonly sitting: number;
  readonly followed: number | null;
}

/**
 * The finish: the last keystroke. `finished` is the words it finished, across first: two,
 * one, or none when it restored a square whose words were finished earlier.
 */
export interface LastSquarePick extends PickBase {
  readonly slot: "finish";
  readonly kind: "last-square";
  readonly userId: string;
  readonly clue: ClueRef;
  readonly finished: readonly ClueRef[];
}

// ---- Version 3's new kinds (section 5.8).

/**
 * The room's densest window: `count` placements by anyone. `userIds` are the people who placed
 * SURGE_EACH or more in it, most first, then by who placed first in it. `everyone` when they
 * are every person who placed a square in the game.
 */
export interface SurgePick extends PickBase {
  readonly slot: "run";
  readonly kind: "surge";
  readonly count: number;
  readonly userIds: readonly string[];
  readonly everyone: boolean;
}

/**
 * A word whose owners were everyone who had placed a square when it was finished. `userIds`
 * are its owners in word order of first appearance; `count` is how many. `fromSeconds` is its
 * first placement, `atSeconds` the keystroke that finished it.
 */
export interface ManyHandsPick extends PickBase {
  readonly slot: "hands";
  readonly kind: "many-hands";
  readonly clue: ClueRef;
  readonly userIds: readonly string[];
  readonly count: number;
}

/**
 * The placement that gave the last person their first square. `count` is the people who
 * placed a square in the game. `late` when it came after EVERYONE_SHARE of the solve: then it
 * is that person's arrival, not the room being all in.
 */
export interface EveryoneInPick extends PickBase {
  readonly slot: "everyone";
  readonly kind: "everyone-in";
  readonly userId: string;
  readonly count: number;
  readonly late: boolean;
}

/** The placement numbered half the grid, rounded up. Its time is the fact. */
export interface HalfwayPick extends PickBase {
  readonly slot: "halfway";
  readonly kind: "halfway";
}

/** The grid's longest word, `count` squares, at its first completion. */
export interface LongOnePick extends PickBase {
  readonly slot: "long";
  readonly kind: "long-one";
  readonly clue: ClueRef;
  readonly count: number;
}

/** One keystroke finished an across word and a down word, `clues` across first. Names nobody. */
export interface TwoAtOncePick extends PickBase {
  readonly slot: "double";
  readonly kind: "two-at-once";
  readonly clues: readonly [ClueRef, ClueRef];
}

/** The placement after which `count` squares were left. */
export interface TenToGoPick extends PickBase {
  readonly slot: "togo";
  readonly kind: "ten-to-go";
  readonly count: number;
}

/**
 * The finish when every square held a letter, `wrong` of them wrong, at `fullSeconds`, and
 * the solve ended FOUND_AFTER or more later. The rest is the last square's.
 */
export interface FullNotDonePick extends PickBase {
  readonly slot: "finish";
  readonly kind: "full-not-done";
  readonly userId: string;
  readonly clue: ClueRef;
  readonly finished: readonly ClueRef[];
  readonly fullSeconds: number;
  readonly wrong: number;
}

/**
 * The finish when the last two placements were two people's, TWO_HANDS apart or closer.
 * `userId` placed the last square, `otherId` the one before. The rest is the last square's.
 */
export interface TwoHandsPick extends PickBase {
  readonly slot: "finish";
  readonly kind: "two-hands";
  readonly userId: string;
  readonly otherId: string;
  readonly clue: ClueRef;
  readonly finished: readonly ClueRef[];
}

/** A structured pick of any kind. Kinds are append-only: none is removed or redefined. */
export type EndgamePick =
  | FirstLetterPick
  | FirstSquarePick
  | SilencePick
  | NoPlacementPick
  | WrongLetterPick
  | WrittenOverPick
  | TradedPick
  | RunPick
  | CheckPick
  | VotePick
  | BreakPick
  | LastSquarePick
  | SurgePick
  | ManyHandsPick
  | EveryoneInPick
  | HalfwayPick
  | LongOnePick
  | TwoAtOncePick
  | TenToGoPick
  | FullNotDonePick
  | TwoHandsPick;

export type PickKind = EndgamePick["kind"];
