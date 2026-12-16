// The follower (PROTOCOL.md §9a, "What a client may assume"): the pure fold every device runs to
// follow the room's playback, pinned by `vectors/party/follow.json`. Types only: the fold itself
// is each platform's (`packages/party` on the web, a Swift target, a Kotlin module).
//
//   follow(config, state, input) -> { state, effects }
//
// The fold has no clock, no IO and no randomness. A nonce arrives with the input that may send,
// and the only time it knows of is "2 s passed without this echo", as an input. Effects say what
// to do, never how long it takes: durations, curves and the look of the pill are the platform's.

import type {
  MovePlaybackMessage,
  PlaybackNotice,
  PlaybackState,
  PlaybackWord,
  RoomPlayback,
} from "./playback";

/** A row of the play's log, by kind: `vectors/endgame/log-rows.json`'s word, pick and end rows. */
export type LogRowKind = "word" | "pick" | "end";

/**
 * What never changes while the fold runs. `self` is a member (a person, by user id) or a screen
 * (a paired TV's seat, which has none). `log` is this device's rows of the play, as kinds in the
 * shared row index, and their fingerprint; `null` when it has none, which is a member who joined
 * after completion: that member can neither follow nor drive. `reduceMotion`: the device follows by
 * pick and moves by steps, never glides.
 */
export interface FollowConfig {
  readonly self:
    | { readonly kind: "member"; readonly userId: string }
    | { readonly kind: "screen" };
  readonly log: {
    readonly fp: string;
    readonly rows: readonly LogRowKind[];
  } | null;
  readonly reduceMotion: boolean;
}

/**
 * How a device relates to the room. `alone`: Watching together is off; the player is the
 * person's and nothing is sent. `following`: the screen mirrors the room and the person's
 * transport drives it. `out`: Watching together is on but the person stepped out; the pill offers
 * the way back. A screen is always `following`.
 */
export type FollowMode = "alone" | "following" | "out";

/**
 * The fold's state, all of it asserted by the vectors.
 *
 * - `screens`: connected screen seats in the room, as the room last said.
 * - `lastRev`, `room`: the last applied playback and its `rev` (§9a ordering).
 * - `pending`: the nonces of this device's touches sent and not yet echoed, oldest first.
 * - `myTouchRev`: the `rev` of this device's last echoed touch. The device paces the room while
 *   it equals `room.touchRev` and no screen is connected.
 * - `at`: the row the fold last knew the player at: the last touch, pick or end reached, or move
 *   it asked for.
 * - `holding`: the pick the player is held at, waiting for the room's cue, or `null`.
 * - `paceLost`: a hold lapsed with no cue, so no pick is held until a cue on this device's rows
 *   or a change in `screens` shows the pace is back.
 * - `dragging`: the person's finger is on the log (a scrub without its release yet).
 * - `peek`: a word's view is open; `moved` once a touch or snapshot moved the room meanwhile.
 */
export interface FollowState {
  readonly mode: FollowMode;
  readonly screens: number;
  readonly lastRev: number;
  readonly room: RoomPlayback | null;
  readonly pending: readonly string[];
  readonly myTouchRev: number | null;
  readonly at: number;
  readonly holding: number | null;
  readonly paceLost: boolean;
  readonly dragging: boolean;
  readonly peek: { readonly moved: boolean } | null;
}

/**
 * A touch, as the endgame player's handle classifies the person's gestures (each platform maps
 * its own gestures and its own rows; `row` here is the shared index). `state` is the player's once
 * the touch applied. `showWord` and `closeWord` are the phone's Show on TV and its Close: they
 * act on the room's screens, not the player, so they carry no row.
 */
export type FollowTouch =
  | {
      readonly kind: "press";
      readonly row: number;
      readonly state: PlaybackState;
    }
  | { readonly kind: "scrub"; readonly row: number }
  | {
      readonly kind: "release";
      readonly row: number;
      readonly state: PlaybackState;
    }
  | { readonly kind: "browse"; readonly row: number }
  | { readonly kind: "peekOpen" }
  | { readonly kind: "peekClose" }
  | { readonly kind: "showWord"; readonly word: PlaybackWord }
  | { readonly kind: "closeWord" };

/**
 * One input to the fold. A `nonce` rides every input that may send, fresh each time, and is used
 * only if it does.
 *
 * - `touch`: the person touched the player.
 * - `notice`: a `playback` frame arrived. `snapshot`: a `welcome` or `sync` carried
 *   `board.playback`.
 * - `reached`: the player, playing, arrived at a pick row or the end row.
 * - `watching`: the Watching together toggle. `pill`: one of the pill's two choices; Play from
 *   here carries the player's row.
 * - `screens`: the room's count of connected screen seats changed.
 * - `echoLate`: 2 s passed since the touch with this nonce was sent, as the platform measures it.
 * - `holdLapsed`: the hold at this row has lasted as long as the platform waits for a cue (its
 *   length is the platform's).
 */
export type FollowInput =
  | {
      readonly type: "touch";
      readonly touch: FollowTouch;
      readonly nonce: string;
    }
  | { readonly type: "notice"; readonly notice: PlaybackNotice }
  | { readonly type: "snapshot"; readonly playback: RoomPlayback | null }
  | { readonly type: "reached"; readonly row: number; readonly nonce: string }
  | { readonly type: "watching"; readonly on: boolean }
  | { readonly type: "pill"; readonly choice: "back" }
  | {
      readonly type: "pill";
      readonly choice: "playFromHere";
      readonly row: number;
      readonly nonce: string;
    }
  | { readonly type: "screens"; readonly count: number }
  | { readonly type: "echoLate"; readonly nonce: string }
  | { readonly type: "holdLapsed"; readonly row: number };

/** After a move, play on or rest. */
export type FollowThen = "play" | "pause";

/**
 * What the platform does. Abstract: each says where and in what order, never how long.
 *
 * - `glideTo`: travel to the row, then play or pause. `stepTo`: the same, landing at once
 *   (Reduce Motion), the row already the pick at or before the room's.
 * - `holdAtPick`: stay on this pick past its floor until released.
 * - `releaseHold`: play on from the held pick.
 * - `catchUpAfterFloor`: finish the current pick's floor, then travel through the routine rows to
 *   the row and play on; at the end row, rest there.
 * - `showPill`, `hidePill`: the out pill.
 * - `nameMover`: say who moved the room.
 * - `send`: send this `movePlayback`.
 * - `outOfDate`: this device's rows differ from the room's (`true`), or agree again (`false`).
 * - `showWord`, `hideWord`: a screen opens the word a member showed, by them, or closes it. A
 *   `showWord` for the word already open plays it again.
 * - `wordShown`, `wordCleared`: a member's phone says a word is up on the room's screens, and by
 *   whom, or that it is down. The phone is never opened to the word.
 */
export type FollowEffect =
  | { readonly glideTo: number; readonly then: FollowThen }
  | { readonly stepTo: number; readonly then: FollowThen }
  | { readonly holdAtPick: number }
  | { readonly releaseHold: number }
  | { readonly catchUpAfterFloor: number }
  | { readonly showPill: true }
  | { readonly hidePill: true }
  | { readonly nameMover: string }
  | { readonly send: MovePlaybackMessage }
  | { readonly outOfDate: boolean }
  | { readonly showWord: PlaybackWord; readonly by: string }
  | { readonly hideWord: true }
  | { readonly wordShown: PlaybackWord; readonly by: string }
  | { readonly wordCleared: true };

/** The result of one `follow` call. */
export interface FollowResult {
  readonly state: FollowState;
  readonly effects: readonly FollowEffect[];
}
