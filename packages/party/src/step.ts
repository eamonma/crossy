// stepPlayback(prev, command, ctx): the one pure function the session runs on a `movePlayback`
// (PROTOCOL.md section 9a), pinned by vectors/party/playback.json. The contract's types are
// packages/protocol's playback-step.ts; this is the function behind them.
//
// The command arrives as parsed JSON, not pre-validated: the step owns every field rule. The
// six drop rules are checked in the section's order, and the first that holds is the reason.

import {
  PLAYBACK_FP_PATTERN,
  PLAYBACK_NONCE_PATTERN,
  type PlaybackContext,
  type PlaybackNotice,
  type PlaybackState,
  type PlaybackStepResult,
  type PlaybackVia,
  type PlaybackWord,
  type RoomPlayback,
} from "@crossy/protocol";

/**
 * Why a `movePlayback` was dropped, one per rule of PROTOCOL.md section 9a's step, with rule 6
 * split by the cue check that failed. For the session's logs only: the wire and the vectors
 * never carry it.
 */
export type PlaybackDropReason =
  /** Rule 1: the game is not `completed`. */
  | "not-completed"
  /** Rule 2: the command is not an object, or a field is missing, mistyped or out of range. */
  | "malformed"
  /** Rule 2: a well-formed shown word that is not one of the puzzle's words. */
  | "no-such-word"
  /** Rule 3: a member who may not drive, or a seat sending anything but `cue`. */
  | "sender"
  /** Rule 4: playback is `null` and `via` is not `press`. */
  | "not-started"
  /** Rule 5: a scrub, release or cue whose `fp` differs from the room's. */
  | "fp-mismatch"
  /** Rule 6: a cue while the room is paused. */
  | "cue-paused"
  /** Rule 6: a cue from anyone but the pacer (the seat if one is connected, else `by`). */
  | "cue-not-pacer"
  /** Rule 6: a cue whose `since` is below `touchRev` or above `rev`. */
  | "cue-stale"
  /** Rule 6: a cue whose `row` is not past the room's. */
  | "cue-behind";

/** A drop with its reason: `stepPlayback`'s `{ drop: true }`, plus why, for logs. */
export interface PlaybackDrop {
  readonly drop: true;
  readonly reason: PlaybackDropReason;
}

/** `stepPlayback`'s result, a drop carrying its reason. */
export type PlaybackStepResultWithReason =
  Exclude<PlaybackStepResult, { readonly drop: true }> | PlaybackDrop;

const STATES: readonly PlaybackState[] = ["playing", "paused"];
const VIAS: readonly PlaybackVia[] = ["press", "scrub", "release", "cue"];

/**
 * The command's fields once rule 2 holds. `since` is set only on a cue, `word` only on a paused
 * press that shows one.
 */
interface ParsedCommand {
  readonly fp: string;
  readonly row: number;
  readonly state: PlaybackState;
  readonly via: PlaybackVia;
  readonly nonce: string;
  readonly since: number | undefined;
  readonly word: PlaybackWord | undefined;
}

const DIRS: readonly PlaybackWord["dir"][] = ["across", "down"];

/** A shown word's shape: `{dir, num}` with `num` a positive integer, or `null`. Extra keys drop. */
function parseWord(word: unknown): PlaybackWord | null {
  if (!isRecord(word)) return null;
  const { dir, num } = word;
  if (!isOneOf(dir, DIRS)) return null;
  if (typeof num !== "number" || !Number.isInteger(num) || num < 1) return null;
  return { dir, num };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isOneOf<T extends string>(
  value: unknown,
  options: readonly T[],
): value is T {
  return (
    typeof value === "string" && (options as readonly string[]).includes(value)
  );
}

/** Rule 2: every field rule, or `null`. Matching is exact and ASCII (INV-1). */
function parseCommand(command: unknown): ParsedCommand | null {
  if (!isRecord(command)) return null;
  const { type, fp, row, state, via, nonce, since } = command;
  if (type !== "movePlayback") return null;
  if (typeof fp !== "string" || !PLAYBACK_FP_PATTERN.test(fp)) return null;
  // The pattern guarantees a decimal row count of at most nine digits before the dash.
  const rowCount = Number(fp.slice(0, fp.indexOf("-")));
  if (typeof row !== "number" || !Number.isInteger(row)) return null;
  if (row < 0 || row >= rowCount) return null;
  if (!isOneOf(state, STATES)) return null;
  if (!isOneOf(via, VIAS)) return null;
  if (typeof nonce !== "string" || !PLAYBACK_NONCE_PATTERN.test(nonce)) {
    return null;
  }
  if (via === "scrub" && state !== "paused") return null;
  // A word rides only a paused press; anywhere else it drops the whole command, never ignored.
  let shown: PlaybackWord | undefined;
  if (command.word !== undefined) {
    if (via !== "press" || state !== "paused") return null;
    const parsed = parseWord(command.word);
    if (parsed === null) return null;
    shown = parsed;
  }
  if (via === "cue") {
    if (state !== "playing") return null;
    if (typeof since !== "number" || !Number.isInteger(since) || since < 1) {
      return null;
    }
    return { fp, row, state, via, nonce, since, word: undefined };
  }
  // On a press, scrub or release `since` is ignored, whatever it holds.
  return { fp, row, state, via, nonce, since: undefined, word: shown };
}

/** Whether the puzzle has the word: a clue of that direction and number. */
function isPuzzleWord(
  word: PlaybackWord,
  words: PlaybackContext["words"],
): boolean {
  return (words?.[word.dir] ?? []).includes(word.num);
}

function drop(reason: PlaybackDropReason): PlaybackDrop {
  return { drop: true, reason };
}

/**
 * `stepPlayback` with the reason for a drop. The session logs the reason; anything that compares
 * against the vectors or the contract uses `stepPlayback`.
 */
export function stepPlaybackWithReason(
  prev: RoomPlayback | null,
  command: unknown,
  ctx: PlaybackContext,
): PlaybackStepResultWithReason {
  // Rule 1.
  if (ctx.status !== "completed") return drop("not-completed");

  // Rule 2.
  const cmd = parseCommand(command);
  if (cmd === null) return drop("malformed");
  if (cmd.word !== undefined && !isPuzzleWord(cmd.word, ctx.words)) {
    return drop("no-such-word");
  }

  // Rule 3.
  const { sender } = ctx;
  if (sender.kind === "member" ? !sender.mayDrive : cmd.via !== "cue") {
    return drop("sender");
  }

  // Rule 4.
  if (prev === null) {
    if (cmd.via !== "press") return drop("not-started");
    // Rule 3 has left only a member who may drive: a seat never presses.
    return accept(null, cmd, memberId(sender));
  }

  // Rule 5.
  if (cmd.via !== "press" && cmd.fp !== prev.fp) return drop("fp-mismatch");

  if (cmd.via !== "cue") return accept(prev, cmd, memberId(sender));

  // Rule 6.
  if (prev.state === "paused") return drop("cue-paused");
  const isPacer = ctx.seatConnected
    ? sender.kind === "seat"
    : sender.kind === "member" && sender.userId === prev.by;
  if (!isPacer) return drop("cue-not-pacer");
  const since = cmd.since ?? 0;
  if (since < prev.touchRev || since > prev.rev) return drop("cue-stale");
  if (cmd.row <= prev.row) return drop("cue-behind");

  // An accepted cue moves `row` forward and keeps `fp`, `state`, `by`, `touchRev` and `word`. A
  // room with a word is paused, so a cue never meets one; keeping it states the rule anyway.
  const next: RoomPlayback = {
    rev: prev.rev + 1,
    touchRev: prev.touchRev,
    fp: prev.fp,
    row: cmd.row,
    state: prev.state,
    by: prev.by,
    ...(prev.word === undefined ? {} : { word: prev.word }),
  };
  return { next, notice: noticeOf(next, cmd) };
}

/**
 * Run one `movePlayback` against the room's playback (PROTOCOL.md section 9a): the next playback
 * and the `playback` notice for every connection, or `{ drop: true }`. Pure: no clock, no IO,
 * and neither `prev` nor `command` is written.
 */
export function stepPlayback(
  prev: RoomPlayback | null,
  command: unknown,
  ctx: PlaybackContext,
): PlaybackStepResult {
  const result = stepPlaybackWithReason(prev, command, ctx);
  return "drop" in result ? { drop: true } : result;
}

/** The user id of a sender rule 3 has already proven to be a member. */
function memberId(sender: PlaybackContext["sender"]): string {
  if (sender.kind !== "member") {
    throw new Error("stepPlayback: a touch reached accept from a seat");
  }
  return sender.userId;
}

/**
 * An accepted press, scrub or release: last touch wins, and the touch takes the new `rev`. The
 * state carries the command's word when it shows one, so a touch without one clears it.
 */
function accept(
  prev: RoomPlayback | null,
  cmd: ParsedCommand,
  by: string,
): PlaybackStepResultWithReason {
  const rev = prev === null ? 1 : prev.rev + 1;
  const next: RoomPlayback = {
    rev,
    touchRev: rev,
    fp: cmd.fp,
    row: cmd.row,
    state: cmd.state,
    by,
    ...(cmd.word === undefined ? {} : { word: cmd.word }),
  };
  return { next, notice: noticeOf(next, cmd) };
}

/** The notice is the new state plus the command's `via` and `nonce`. */
function noticeOf(next: RoomPlayback, cmd: ParsedCommand): PlaybackNotice {
  return { type: "playback", ...next, via: cmd.via, nonce: cmd.nonce };
}
