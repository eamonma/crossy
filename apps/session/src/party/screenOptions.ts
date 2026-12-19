// Screen options in the session (PROTOCOL.md §9b): what the room's TV shows on demand.
//
// - `ScreenOptionsRoom` holds the two switches in actor memory, runs every `setScreenOptions`
//   through `stepScreenOptions` from @crossy/party, and keeps what the step accepts. Never
//   persisted: passivation drops it, and a restarted actor starts again with both off.
// - `ScreenOptionsRateLimiter` is the per-socket gate in front of the step: at most 10 a second,
//   excess dropped, the shape of playback's touch bucket.

import {
  screenOptionsBoard,
  stepScreenOptionsWithReason,
  type ScreenOptionsStepResultWithReason,
} from "@crossy/party";
import {
  SCREEN_OPTIONS_MAX_PER_SECOND,
  SCREEN_OPTIONS_OFF,
  type BoardScreenOptions,
  type GameStatus,
  type ScreenOptions,
  type ScreenOptionsContext,
} from "@crossy/protocol";

/** The room's screen options, in the game actor's memory only (PROTOCOL.md §9b). */
export class ScreenOptionsRoom {
  private options: ScreenOptions = SCREEN_OPTIONS_OFF;

  /** The two switches as the actor holds them. */
  get current(): ScreenOptions {
    return this.options;
  }

  /** `board.screenOptions` for a snapshot: both off while the game is not ongoing. */
  snapshot(status: GameStatus, inviteCode: string): BoardScreenOptions {
    return screenOptionsBoard(this.options, status, inviteCode);
  }

  /**
   * Run one `setScreenOptions`. On acceptance the next switches replace the room's and the result
   * carries the notice for every connection; on a drop nothing changes and the result names the
   * reason, for a debug log only.
   */
  step(
    command: unknown,
    ctx: ScreenOptionsContext,
  ): ScreenOptionsStepResultWithReason {
    const result = stepScreenOptionsWithReason(this.options, command, ctx);
    if (!("drop" in result)) this.options = result.next;
    return result;
  }
}

const WINDOW_MS = 1000;

/** Per-socket `setScreenOptions` rate limit (PROTOCOL.md §9b), a sliding one-second window. */
export class ScreenOptionsRateLimiter {
  private readonly admittedAt: number[] = [];

  /** Whether a command may reach the step now; `false` means drop it silently. */
  allow(nowMs: number): boolean {
    while (
      this.admittedAt.length > 0 &&
      nowMs - this.admittedAt[0]! >= WINDOW_MS
    ) {
      this.admittedAt.shift();
    }
    if (this.admittedAt.length >= SCREEN_OPTIONS_MAX_PER_SECOND) return false;
    this.admittedAt.push(nowMs);
    return true;
  }
}
