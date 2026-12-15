// Room playback in the session (PROTOCOL.md §9a): what the session keeps around `stepPlayback`.
//
// - `PlaybackRoom` holds the room's playback in actor memory, runs every `movePlayback` through
//   `stepPlayback` from @crossy/party, and keeps the state the step accepts. Never persisted:
//   passivation drops it, and a restarted actor starts again from `null`.
// - `PlaybackRateLimiter` is the per-socket gate in front of the step: `scrub` at most 4 a
//   second, `press`, `release` and `cue` sharing a separate 10 a second. Excess is dropped.
// - `loadMayDrive` and `cacheDriveGate` answer whether a member may drive: they were a member
//   when the game completed, the gate of `GET /games/{id}/keystrokes`.

import {
  stepPlaybackWithReason,
  type PlaybackStepResultWithReason,
} from "@crossy/party";
import {
  PLAYBACK_SCRUB_MAX_PER_SECOND,
  PLAYBACK_TOUCH_MAX_PER_SECOND,
  type GameStatus,
  type PlaybackContext,
  type PlaybackVia,
  type RoomPlayback,
} from "@crossy/protocol";
import type { Pool } from "pg";

/** The room's playback, in the game actor's memory only (PROTOCOL.md §9a). */
export class PlaybackRoom {
  private playback: RoomPlayback | null;

  constructor() {
    this.playback = null;
  }

  /** A room resting on `playback`. The actor always starts from `null`; tests start anywhere. */
  static restoring(playback: RoomPlayback | null): PlaybackRoom {
    const room = new PlaybackRoom();
    room.playback = playback;
    return room;
  }

  /** The room's playback, `null` until the first accepted press. */
  get current(): RoomPlayback | null {
    return this.playback;
  }

  /**
   * `board.playback` for a snapshot (PROTOCOL.md §4): `null` in every status but `completed`.
   * Only a completed game ever accepts a command, and completion is final (INV-4), so this
   * restates the step's rule 1 for the snapshot rather than relying on it.
   */
  snapshot(status: GameStatus): RoomPlayback | null {
    return status === "completed" ? this.playback : null;
  }

  /**
   * Run one `movePlayback` (PROTOCOL.md §9a). On acceptance the next state replaces the room's
   * and the result carries the notice to send to every connection; on a drop nothing changes and
   * the result names the reason, for a debug log only.
   */
  step(command: unknown, ctx: PlaybackContext): PlaybackStepResultWithReason {
    const result = stepPlaybackWithReason(this.playback, command, ctx);
    if (!("drop" in result)) this.playback = result.next;
    return result;
  }
}

/** The window both buckets count over (PROTOCOL.md §9a: "per second"). */
const PLAYBACK_WINDOW_MS = 1000;

/** A sliding one-second window capped at `max`, the shape `moveCursor`'s limiter uses (§9). */
class SlidingWindow {
  private readonly admittedAt: number[] = [];

  constructor(private readonly max: number) {}

  allow(nowMs: number): boolean {
    while (
      this.admittedAt.length > 0 &&
      nowMs - this.admittedAt[0]! >= PLAYBACK_WINDOW_MS
    ) {
      this.admittedAt.shift();
    }
    if (this.admittedAt.length >= this.max) return false;
    this.admittedAt.push(nowMs);
    return true;
  }
}

/**
 * Per-socket `movePlayback` rate limits (PROTOCOL.md §9a), in front of the step. Two separate
 * buckets, so a burst of scrubs can never starve the release that makes it authoritative.
 */
export class PlaybackRateLimiter {
  private readonly scrubs = new SlidingWindow(PLAYBACK_SCRUB_MAX_PER_SECOND);
  private readonly touches = new SlidingWindow(PLAYBACK_TOUCH_MAX_PER_SECOND);

  /** Whether a command of this `via` may reach the step now; `false` means drop it silently. */
  allow(via: PlaybackVia, nowMs: number): boolean {
    return via === "scrub"
      ? this.scrubs.allow(nowMs)
      : this.touches.allow(nowMs);
  }
}

/**
 * Whether the member may drive the room (PROTOCOL.md §9a): they were a member when the game
 * completed. The same comparison as `GET /games/{id}/keystrokes`, made by Postgres on the stored
 * values (`memberships.joined_at <= game_state.completed_at`), so the session and the API never
 * disagree about who may drive. `false` for a game not completed, a non-member, or no row.
 * Read-only, within the session role's SELECT grant on both tables.
 */
export async function loadMayDrive(
  pool: Pool,
  gameId: string,
  userId: string,
): Promise<boolean> {
  const { rows } = await pool.query<{ may_drive: boolean | null }>(
    `select m.joined_at <= gs.completed_at as may_drive
       from memberships m
       join game_state gs on gs.game_id = m.game_id
      where m.game_id = $1 and m.user_id = $2`,
    [gameId, userId],
  );
  return rows[0]?.may_drive === true;
}

/**
 * Keep a connection's drive answer once read. The actor asks only once the game is completed,
 * and then neither `joined_at` nor `completed_at` can move (INV-4), so the answer holds for the
 * connection's life; a kick closes the connection. A failed read is not kept.
 */
export function cacheDriveGate(
  load: () => Promise<boolean>,
): () => Promise<boolean> {
  let answer: boolean | null = null;
  return async () => {
    if (answer === null) answer = await load();
    return answer;
  };
}
