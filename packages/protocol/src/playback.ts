// Room playback (PROTOCOL.md §9a): the room's place in the replay of a completed game. One
// presence-family command, one notice and one snapshot field. No time, no speed, no schedule: a
// position is a row and a state, and how long anything takes is each screen's.
//
// The command is a member of `ClientMessage` and the notice of `ServerMessage`. The codec checks
// their shape only; every field rule beyond shape is `stepPlayback`'s, which drops what it refuses.

/** Whether the room is playing on from `row` or resting on it (PROTOCOL.md §9a). */
export type PlaybackState = "playing" | "paused";

/**
 * What kind of touch a `movePlayback` is (PROTOCOL.md §9a): `press` (play, pause, a step, "play
 * from here for everyone"), `scrub` (an interim position under a finger, always `paused`),
 * `release` (the finger lifts), `cue` (the pacing device reached a pick's row or the end, always
 * `playing`).
 */
export type PlaybackVia = "press" | "scrub" | "release" | "cue";

/**
 * One word of the puzzle, shown on the room's screens (PROTOCOL.md §9a): a clue's direction and
 * number. Only ever on a paused state; carries no letters (INV-6). `dir` is board.ts's `Direction`,
 * spelled out because board.ts imports this file.
 */
export interface PlaybackWord {
  readonly dir: "across" | "down";
  readonly num: number;
}

/**
 * The room's playback, carried as `board.playback` (PROTOCOL.md §4, §9a). `rev` is per game actor,
 * 1 on the first accepted change and +1 on each after, independent of `seq`. `fp` is the
 * fingerprint of the log rows the room is anchored to (`vectors/endgame/log-rows.json`) and `row`
 * an index into those rows. `by` is the member whose touch made this state; a cue never changes it.
 * `touchRev` is the `rev` of the last accepted press, scrub or release: a cue moves `rev` and leaves
 * it, so a cue pacing an older touch (`since < touchRev`) is stale. `word` is the word `by` is
 * showing on the room's screens, absent when none is shown (never `null`); only a paused press
 * sets it and every other touch clears it. In actor memory only, never persisted.
 */
export interface RoomPlayback {
  readonly rev: number;
  readonly touchRev: number;
  readonly fp: string;
  readonly row: number;
  readonly state: PlaybackState;
  readonly by: string;
  readonly word?: PlaybackWord;
}

interface MovePlaybackBase {
  readonly type: "movePlayback";
  readonly fp: string;
  readonly row: number;
  readonly state: PlaybackState;
  readonly nonce: string;
}

/**
 * A touch: a press, scrub or release (PROTOCOL.md §9a). It carries no `since`; one sent is ignored.
 * `word` shows a word on the room's screens and is legal only on a `paused` press: on anything
 * else the step drops the whole command. A touch without it clears the word shown.
 */
export interface MovePlaybackTouch extends MovePlaybackBase {
  readonly via: "press" | "scrub" | "release";
  readonly word?: PlaybackWord;
}

/**
 * A cue from the pacing device (PROTOCOL.md §9a). `since` is the `rev` of the playback it is pacing,
 * its `lastRev`: the step drops the cue when `since` is below the room's `touchRev` (a touch has
 * replaced what it paced) or above the room's `rev`. Required, a positive integer.
 */
export interface MovePlaybackCue extends MovePlaybackBase {
  readonly via: "cue";
  readonly state: "playing";
  readonly since: number;
}

/**
 * Move the room's replay (PROTOCOL.md §5, §9a). Presence family: no `commandId`, no `seq`, no error
 * reply; anything invalid or illegal is dropped silently. `nonce` comes back on the sender's own
 * `playback` notice so it can resolve its prediction.
 */
export type MovePlaybackMessage = MovePlaybackTouch | MovePlaybackCue;

/**
 * The room's replay moved (PROTOCOL.md §6, §9a). Sent to every connection of the room, the
 * sender's included. Ordered by `rev` alone: a client applies it iff `rev > lastRev`, and a jump
 * in `rev` never causes a `requestSync`.
 */
export interface PlaybackNotice {
  readonly type: "playback";
  readonly rev: number;
  readonly touchRev: number;
  readonly fp: string;
  readonly row: number;
  readonly state: PlaybackState;
  readonly by: string;
  readonly via: PlaybackVia;
  readonly nonce: string;
  /** The word shown, as on `RoomPlayback`: present iff the new state carries one. */
  readonly word?: PlaybackWord;
}

/** A `movePlayback`'s `fp`: the log rows' fingerprint, `<n>-<hash>` (PROTOCOL.md §9a). */
export const PLAYBACK_FP_PATTERN = /^[1-9][0-9]{0,8}-[0-9a-f]{8}$/;

/** A `movePlayback`'s `nonce`: 1 to 64 of `[A-Za-z0-9_-]`, a UUIDv4 recommended (PROTOCOL.md §9a). */
export const PLAYBACK_NONCE_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

/** Per socket, at most this many `scrub`s a second; excess dropped (PROTOCOL.md §9a). */
export const PLAYBACK_SCRUB_MAX_PER_SECOND = 4;

/** Per socket, at most this many `press`, `release` and `cue` together a second (PROTOCOL.md §9a). */
export const PLAYBACK_TOUCH_MAX_PER_SECOND = 10;
