// stepScreenOptions(prev, command, ctx): the pure function the session runs on a `setScreenOptions`
// (PROTOCOL.md section 9b), pinned by vectors/party/screen-options.json. The contract's types are
// packages/protocol's screen-options-step.ts; this is the function behind them, and the snapshot's
// view of the state beside it.
//
// The command arrives as parsed JSON, not pre-validated: the step owns every field rule. The three
// drop rules are checked in the section's order, and the first that holds is the reason.

import {
  SCREEN_OPTIONS_OFF,
  type BoardScreenOptions,
  type GameStatus,
  type ScreenOptions,
  type ScreenOptionsContext,
  type ScreenOptionsStepResult,
} from "@crossy/protocol";

/** Why a `setScreenOptions` was dropped, one per rule of section 9b. For the session's logs only. */
export type ScreenOptionsDropReason =
  /** Rule 1: the game is not `ongoing`. */
  | "not-ongoing"
  /** Rule 2: not an object, a flag that is not a boolean, or neither flag. */
  | "malformed"
  /** Rule 3: a screen seat sent it. */
  | "sender";

export interface ScreenOptionsDrop {
  readonly drop: true;
  readonly reason: ScreenOptionsDropReason;
}

export type ScreenOptionsStepResultWithReason =
  Exclude<ScreenOptionsStepResult, { readonly drop: true }> | ScreenOptionsDrop;

/** A flag's value: absent, or exactly a boolean; anything else is `invalid`. */
function flagOf(value: unknown): boolean | undefined | "invalid" {
  if (value === undefined) return undefined;
  return typeof value === "boolean" ? value : "invalid";
}

/** Rule 2: the flags the command carries, or `null` when it is malformed. */
function parseCommand(
  command: unknown,
): { openClues?: boolean; joinCode?: boolean } | null {
  if (typeof command !== "object" || command === null) return null;
  if (Array.isArray(command)) return null;
  const { type, openClues, joinCode } = command as Record<string, unknown>;
  if (type !== "setScreenOptions") return null;
  const clues = flagOf(openClues);
  const code = flagOf(joinCode);
  if (clues === "invalid" || code === "invalid") return null;
  if (clues === undefined && code === undefined) return null;
  return {
    ...(clues === undefined ? {} : { openClues: clues }),
    ...(code === undefined ? {} : { joinCode: code }),
  };
}

/** The notice's fields for a state: the two flags, and the code exactly while the join code is on. */
function withCode(
  options: ScreenOptions,
  inviteCode: string,
): BoardScreenOptions {
  return options.joinCode
    ? { openClues: options.openClues, joinCode: true, inviteCode }
    : { openClues: options.openClues, joinCode: false };
}

/**
 * `stepScreenOptions` with the reason for a drop. The session logs the reason; anything compared
 * against the vectors or the contract uses `stepScreenOptions`.
 */
export function stepScreenOptionsWithReason(
  prev: ScreenOptions,
  command: unknown,
  ctx: ScreenOptionsContext,
): ScreenOptionsStepResultWithReason {
  // Rule 1.
  if (ctx.status !== "ongoing") return { drop: true, reason: "not-ongoing" };
  // Rule 2.
  const flags = parseCommand(command);
  if (flags === null) return { drop: true, reason: "malformed" };
  // Rule 3.
  if (ctx.sender.kind !== "member") return { drop: true, reason: "sender" };

  // A flag left out keeps its value; every accepted command is relayed, a no-op included.
  const next: ScreenOptions = {
    openClues: flags.openClues ?? prev.openClues,
    joinCode: flags.joinCode ?? prev.joinCode,
  };
  return {
    next,
    notice: { type: "screenOptions", ...withCode(next, ctx.inviteCode) },
  };
}

/** Run one `setScreenOptions` (PROTOCOL.md section 9b): the next flags and their notice, or a drop. */
export function stepScreenOptions(
  prev: ScreenOptions,
  command: unknown,
  ctx: ScreenOptionsContext,
): ScreenOptionsStepResult {
  const result = stepScreenOptionsWithReason(prev, command, ctx);
  return "drop" in result ? { drop: true } : result;
}

/**
 * `board.screenOptions` for a snapshot (PROTOCOL.md sections 4 and 9b): the flags with the code
 * while the join code is on, and both off with no code while the game is not ongoing, whatever
 * the actor still holds.
 */
export function screenOptionsBoard(
  options: ScreenOptions,
  status: GameStatus,
  inviteCode: string,
): BoardScreenOptions {
  return withCode(
    status === "ongoing" ? options : SCREEN_OPTIONS_OFF,
    inviteCode,
  );
}
