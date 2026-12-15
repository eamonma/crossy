// The contract of `stepPlayback(prev, command, ctx)`, the one pure function the session runs on a
// `movePlayback` (PROTOCOL.md §9a), pinned by `vectors/party/playback.json`. Types only: the
// function itself is the session's, through its own package.

import type { GameStatus } from "./board";
import type { PlaybackNotice, RoomPlayback } from "./playback";

/**
 * Who sent a `movePlayback`, as the session knows it (PROTOCOL.md §9a). A member carries whether
 * they may drive: true iff they were a member when the game completed (the keystrokes gate). A
 * screen seat has no user id and may only cue.
 */
export type PlaybackSender =
  | {
      readonly kind: "member";
      readonly userId: string;
      readonly mayDrive: boolean;
    }
  | { readonly kind: "seat" };

/**
 * The puzzle's words, as the step checks a shown word against them (PROTOCOL.md §9a): the clue
 * numbers of each direction. Numbers only, no text and no letters (INV-6).
 */
export interface PuzzleWords {
  readonly across: readonly number[];
  readonly down: readonly number[];
}

/** Everything outside the command that the step reads, as data (PROTOCOL.md §9a; no clock, no IO). */
export interface PlaybackContext {
  readonly status: GameStatus;
  readonly sender: PlaybackSender;
  /**
   * Whether a screen seat with the play-log entitlement holds a socket to the room (PROTOCOL.md
   * §12b), which is `board.screens > 0`; a seat without it never counts. True whenever the sender
   * is a seat, since only an entitled seat's cue passes the gate.
   */
  readonly seatConnected: boolean;
  /** The puzzle's words: a shown word that is not one of them is dropped. */
  readonly words?: PuzzleWords;
}

/**
 * The result of `stepPlayback(prev, command, ctx)` (PROTOCOL.md §9a): the next playback and the
 * notice to fan out, or a silent drop. The command is passed as parsed JSON, not pre-validated,
 * because the step owns every field rule.
 */
export type PlaybackStepResult =
  | { readonly next: RoomPlayback; readonly notice: PlaybackNotice }
  | { readonly drop: true };
