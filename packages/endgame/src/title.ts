// The structured titles (design/post-game/ENDGAME.md section 5.9). A room's titles are chosen
// once, beside its picks, and stored as kinds and facts; the words are chosen on read
// (`titlesBody`), so wording can improve without re-crediting a room.
//
// Three layers. A credit is one person's single most telling act, or failing an act, their
// best word or region. A shared credit is a moment two or more people made together. The room
// title is one line for the whole game, when something earns it. Everyone who placed nothing,
// and anyone left without a kind, gets a bow: their name and colour, no words.
//
// INV-6: no field here can hold a letter. A title names a word by its clue, a region by name,
// and otherwise holds user ids, squares, seconds and whole numbers.

import type { ClueRef } from "./play-log";

/** The grid in nine regions, rows and columns each cut in thirds. */
export type Region =
  | "northwest"
  | "north"
  | "northeast"
  | "west"
  | "middle"
  | "east"
  | "southwest"
  | "south"
  | "southeast";

/** What every credit carries: who, when on the solve clock, and the squares to light. */
interface CreditBase {
  readonly userId: string;
  readonly atSeconds: number;
  readonly cells: readonly number[];
}

/** A run of placements (5.2's run): `count` squares in `spanSeconds`. */
export interface RunCredit extends CreditBase {
  readonly kind: "run";
  readonly count: number;
  readonly spanSeconds: number;
}

/** The placement that ended a qualifying stall (5.2), in `clue`. */
export interface BrokeQuietCredit extends CreditBase {
  readonly kind: "broke-quiet";
  readonly quiet: "silence" | "no-placement";
  readonly gapSeconds: number;
  readonly clue: ClueRef;
  readonly followed: number | null;
}

/**
 * `count` squares whose wrong letter someone else typed, put right by this person. `clue` is the
 * word that holds every one of them, across before down, or null when no one word does.
 */
export interface FixedCredit extends CreditBase {
  readonly kind: "fixed";
  readonly count: number;
  readonly clue: ClueRef | null;
}

/** One go over `count` finished squares someone else placed, all back `backSeconds` later. */
export interface WroteOverCredit extends CreditBase {
  readonly kind: "wrote-over";
  readonly count: number;
  readonly backSeconds: number;
}

/** Called the vote that led to an accepted check, or ran it; it marked `marked` squares. */
export interface CalledCheckCredit extends CreditBase {
  readonly kind: "called-check";
  readonly marked: number;
}

/** Typed first after a break between sittings, `gapSeconds` of wall clock. */
export interface FirstBackCredit extends CreditBase {
  readonly kind: "first-back";
  readonly gapSeconds: number;
  readonly followed: number | null;
}

/** Placed the last square, in `clue`. `fullSeconds` is when the grid was first full, wrong. */
export interface LastSquareCredit extends CreditBase {
  readonly kind: "last-square";
  readonly clue: ClueRef;
  readonly fullSeconds: number | null;
}

/** Every square of `clue`, the first word finished in `region`. */
export interface OpenedRegionCredit extends CreditBase {
  readonly kind: "opened-region";
  readonly clue: ClueRef;
  readonly region: Region;
}

/** `count` of `region`'s squares, at least REGION_SHARE of them. */
export interface TookRegionCredit extends CreditBase {
  readonly kind: "took-region";
  readonly region: Region;
  readonly count: number;
}

/** Every square of `clue`, `count` squares. */
export interface WholeWordCredit extends CreditBase {
  readonly kind: "whole-word";
  readonly clue: ClueRef;
  readonly count: number;
}

/** `count` placements one after another, nobody else's between. */
export interface InARowCredit extends CreditBase {
  readonly kind: "in-a-row";
  readonly count: number;
}

/**
 * The last square of `region` to go in, when the region held out: `left` squares of the grid
 * were still to go after it, HOLDOUT_SHARE of the grid or fewer. `cells` are its squares, that
 * one first.
 */
export interface ClosedRegionCredit extends CreditBase {
  readonly kind: "closed-region";
  readonly region: Region;
  readonly left: number;
}

/** The first placement in `clue`. */
export interface StartedWordCredit extends CreditBase {
  readonly kind: "started-word";
  readonly clue: ClueRef;
}

/** `count` of the squares of `clue`. */
export interface SquaresInCredit extends CreditBase {
  readonly kind: "squares-in";
  readonly clue: ClueRef;
  readonly count: number;
}

/** One person's title. Kinds are append-only. */
export type Credit =
  | RunCredit
  | BrokeQuietCredit
  | FixedCredit
  | WroteOverCredit
  | CalledCheckCredit
  | FirstBackCredit
  | LastSquareCredit
  | OpenedRegionCredit
  | TookRegionCredit
  | WholeWordCredit
  | InARowCredit
  | ClosedRegionCredit
  | StartedWordCredit
  | SquaresInCredit;

export type CreditKind = Credit["kind"];

interface SharedBase {
  readonly userIds: readonly string[];
  readonly atSeconds: number;
  readonly cells: readonly number[];
}

/** `count` people placed squares in `clue`. `userIds` in word order. */
export interface HandsCredit extends SharedBase {
  readonly kind: "hands";
  readonly clue: ClueRef;
  readonly count: number;
}

/** In a room of two, the owner of `clue` changed `count` times along it. */
export interface BackAndForthCredit extends SharedBase {
  readonly kind: "back-and-forth";
  readonly clue: ClueRef;
  readonly count: number;
}

/** Two people wrote one square in turn, `count` switches (5.2's traded). */
export interface TugOfWarCredit extends SharedBase {
  readonly kind: "tug-of-war";
  readonly clue: ClueRef;
  readonly count: number;
}

/** The last two squares, two people's, within TWO_HANDS. The square before the last first. */
export interface LastTwoCredit extends SharedBase {
  readonly kind: "last-two";
}

export type SharedCredit =
  HandsCredit | BackAndForthCredit | TugOfWarCredit | LastTwoCredit;

interface RoomBase {
  readonly atSeconds: number;
  readonly cells: readonly number[];
}

/** `count` finished squares wiped and all back `backSeconds` later; `seconds` rounded, 0 under 1. */
export interface BackInTitle extends RoomBase {
  readonly kind: "back-in";
  readonly count: number;
  readonly seconds: number;
  readonly backSeconds: number;
}

/** Every person who placed a square placed one in `clue`; `count` people. */
export interface EverybodyInTitle extends RoomBase {
  readonly kind: "everybody-in";
  readonly clue: ClueRef;
  readonly count: number;
}

/** A break of `gapSeconds` wall clock, `count` whole hours or days. */
export interface IntermissionTitle extends RoomBase {
  readonly kind: "intermission";
  readonly unit: "hours" | "days";
  readonly count: number;
  readonly gapSeconds: number;
}

/** Full with a wrong square at `fullSeconds`, finished `huntSeconds` later: `count` minutes. */
export interface HuntTitle extends RoomBase {
  readonly kind: "hunt";
  readonly count: number;
  readonly fullSeconds: number;
  readonly huntSeconds: number;
}

export type RoomTitle =
  BackInTitle | EverybodyInTitle | IntermissionTitle | HuntTitle;

/** A room's titles: credits in time order, shared credits in time order, bows, the room's line. */
export interface Titles {
  readonly credits: readonly Credit[];
  readonly shared: readonly SharedCredit[];
  readonly bows: readonly string[];
  readonly room: RoomTitle | null;
}
