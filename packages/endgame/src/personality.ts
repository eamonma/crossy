// A personality (design/post-game/PERSONALITIES.md): what one person was like over a whole finished
// game, one for everyone who placed a square. A kind and the counted facts its line reads. The words
// are chosen apart from it (personalities-body.ts), as a title's are.
//
// INV-6: no field here can hold a letter. A personality names a word by its clue, and otherwise
// holds a user id and whole numbers.

import type { ClueRef } from "./play-log";

/** The kinds, in the table's order (vectors/endgame/personalities/rules.json). */
export type PersonalityKind =
  | "cameo"
  | "metronome"
  | "regular"
  | "homebody"
  | "steady-hand"
  | "scribbler"
  | "late-bloomer"
  | "early-bird"
  | "workhorse"
  | "opening-act"
  | "meddler"
  | "wanderer"
  | "top-billing"
  | "all-rounder";

/** What each kind counts. `count` is the person's squares unless it says otherwise. */
export interface PersonalityFacts {
  /** `clue`: the word of the first of their squares that is in one. */
  readonly cameo: { readonly count: number; readonly clue: ClueRef };
  /** The game's sittings, every one of which they typed in. */
  readonly regular: { readonly sittings: number };
  /** `here` of their squares in one quarter. */
  readonly homebody: { readonly here: number; readonly count: number };
  readonly "steady-hand": { readonly count: number };
  /** The squares they placed in their thinnest tenth of the solve. */
  readonly metronome: { readonly each: number };
  /** Letters typed, right or wrong. No erasures. */
  readonly scribbler: { readonly letters: number };
  /** `after` of their squares once the late stretch had begun. */
  readonly "late-bloomer": { readonly after: number; readonly count: number };
  /** `before` of their squares while the early stretch lasted. */
  readonly "early-bird": { readonly before: number; readonly count: number };
  readonly workhorse: { readonly count: number };
  /** Answers they began and someone else finished. */
  readonly "opening-act": { readonly answers: number };
  /** Answers they finished and someone else began. */
  readonly meddler: { readonly answers: number };
  /** The grid's rows their squares are in, of its `count` rows. */
  readonly wanderer: { readonly rows: number; readonly count: number };
  /** Long answers they placed more than half of. */
  readonly "top-billing": { readonly answers: number };
  /** Answers with a square of theirs. */
  readonly "all-rounder": { readonly answers: number };
}

/** One person's personality. */
export type Personality = {
  [K in PersonalityKind]: {
    readonly userId: string;
    readonly kind: K;
    readonly facts: PersonalityFacts[K];
  };
}[PersonalityKind];
