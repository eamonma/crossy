// The contract of `stepScreenOptions(prev, command, ctx)`, the pure function the session runs on a
// `setScreenOptions` (PROTOCOL.md §9b), pinned by `vectors/party/screen-options.json`. Types only:
// the function itself is packages/party's.

import type { GameStatus } from "./board";
import type { ScreenOptions, ScreenOptionsNotice } from "./screen-options";

/** Who sent a `setScreenOptions`, as the session knows it: any member, whatever the role, or a
 * screen seat, whose command is always dropped. */
export type ScreenOptionsSender =
  | { readonly kind: "member"; readonly userId: string }
  | { readonly kind: "seat" };

/** Everything outside the command that the step reads, as data (§9b; no clock, no IO). */
export interface ScreenOptionsContext {
  readonly status: GameStatus;
  readonly sender: ScreenOptionsSender;
  /** The room's invite code, which the notice carries while the join code is on. */
  readonly inviteCode: string;
}

/**
 * The result of `stepScreenOptions(prev, command, ctx)` (PROTOCOL.md §9b): the next switches and
 * the notice to fan out, or a silent drop. The command is passed as parsed JSON, not pre-validated.
 */
export type ScreenOptionsStepResult =
  | { readonly next: ScreenOptions; readonly notice: ScreenOptionsNotice }
  | { readonly drop: true };
