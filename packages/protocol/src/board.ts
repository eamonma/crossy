// The board payload (PROTOCOL.md §4), carried inside `welcome` and `sync`. It holds only mutable
// game state; the puzzle (geometry, clues) comes from REST and is immutable per game.

import type { RoomPlayback } from "./playback";
import type { BoardScreenOptions } from "./screen-options";

/** A participant's role in a game (DESIGN.md §8). */
export type Role = "host" | "solver" | "spectator";

/** Cursor / word orientation (PROTOCOL.md §5). */
export type Direction = "across" | "down";

/** Game lifecycle status (PROTOCOL.md §4). */
export type GameStatus = "ongoing" | "completed" | "abandoned";

/**
 * One grid cell's mutable state. `{v:null,by:null}` is a black square or a never-written cell; a
 * cleared cell keeps its clearer as `by` with `v:null` (PROTOCOL.md §4, §6). A filled cell has
 * both. `v` may be a multi-character rebus string.
 */
export interface Cell {
  readonly v: string | null;
  readonly by: string | null;
  /**
   * Present, and `true`, only on a pencilled letter (PROTOCOL.md §4; D33): the letter is a guess,
   * shared and attributed like ink, counted like ink by completion and the check. Absent on ink,
   * on empty cells and on black squares, so a board with no pencil costs no bytes. Decoders read
   * `false` as absent, so ink has one shape.
   */
  readonly p?: true;
  /**
   * The hand a handwritten letter was written in, as text (PROTOCOL.md §4; D54; packages/hand).
   * Absent on a typed letter, on empty cells and on black squares. Not read here: decoders pass any
   * text on, and read anything else as absent, so a bad hand never costs the letter.
   */
  readonly h?: string;
}

/** A participant view at snapshot time (PROTOCOL.md §4). */
export interface Participant {
  readonly userId: string;
  readonly displayName: string;
  /**
   * An opaque, nullable avatar URL, resolved server-side once where the display name is
   * (DESIGN.md §8): a provider metadata avatar, else a Gravatar URL from the account email, else
   * null. `null` is a first-class value; a client renders the image when present and falls back to
   * its initial avatar while loading, on a load error, or when null (PROTOCOL.md §4). The value is
   * opaque: no client learns which provider produced it, and no email or hash input ever crosses
   * the wire (INV-6 spirit).
   */
  readonly avatarUrl: string | null;
  readonly color: string;
  readonly role: Role;
  readonly connected: boolean;
}

/** A cursor position at snapshot time (PROTOCOL.md §4). Best-effort, never sequenced (§9). */
export interface Cursor {
  readonly userId: string;
  readonly cell: number;
  readonly direction: Direction;
}

/**
 * The open check vote carried on a snapshot (PROTOCOL.md §4, §10; D32), `null` on the board when
 * none is open. It heals a reconnecting client's mid-vote view with no delta replay. `openedSeq`
 * is the `seq` of the vote's `checkVoteOpened` (its identity, the `voteSeq` a ballot names); `by`
 * is the proposer; `electorate` is the frozen ascending userId array of eligible voters (host and
 * solver members connected when the proposal was accepted, INV-1); `approvals` and `rejections`
 * are the ascending userIds who have voted each way, `approvals` opening as `[by]` (the proposal
 * is the proposer's approval); `needed` is `floor(electorate.length / 2) + 1`, the strict majority,
 * carried so no client reimplements the arithmetic; `expiresAt` is the absolute ISO 8601 timeout,
 * stamped by the session adapter from the server clock like `at`. Cell values and answers are
 * never present (INV-6).
 */
export interface CheckVoteView {
  readonly openedSeq: number;
  readonly by: string;
  readonly electorate: readonly string[];
  readonly approvals: readonly string[];
  readonly rejections: readonly string[];
  readonly needed: number;
  readonly expiresAt: string;
}

/** Completion stats, non-null only when the game is completed (PROTOCOL.md §4). */
export interface Stats {
  readonly solveTimeSeconds: number;
  readonly totalEvents: number;
  readonly participantCount: number;
  /** The game's total accepted checks, frozen at completion (PROTOCOL.md §4, §10; D27). */
  readonly checkCount: number;
  /** Solve time with idle collapsed (the sittings partition, PROTOCOL.md §4; D29). Additive:
   * absent on stats frozen before sittings shipped, never backfilled; a client falls back to
   * `solveTimeSeconds`, which keeps its wall-clock semantics forever. */
  readonly activeSolveSeconds?: number;
  /** The number of sittings in the partition (PROTOCOL.md §4; D29). Additive, like
   * `activeSolveSeconds`. Where stats render it is context beside the headline time
   * ("24:13 · 2 sittings"), never a second stat. */
  readonly sittingCount?: number;
}

/**
 * The full board snapshot (PROTOCOL.md §4). `cells` has length `rows * cols`. `recentCommandIds`
 * is the last K applied `commandId`s for snapshot reconciliation (§8). Reconnect always transfers
 * the whole board; there are no deltas (§1).
 */
export interface Board {
  readonly seq: number;
  readonly status: GameStatus;
  readonly firstFillAt: string | null;
  readonly completedAt: string | null;
  readonly abandonedAt: string | null;
  readonly cells: readonly Cell[];
  /**
   * The standing room-check marks (PROTOCOL.md §4, §10): the playable cells whose value
   * failed the comparator at the most recent checkPuzzle and has not changed since,
   * ascending, `[]` when none stand. Indices only, never values or answers (INV-6).
   */
  readonly checkedWrongCells: readonly number[];
  /** The game's total accepted checks, `0` before the first; permanent, never reset (§10). */
  readonly checkCount: number;
  /**
   * The open check vote (PROTOCOL.md §4, §10; D32), `null` when none is open. Optional on the
   * type so a pre-vote producer (a demo shim, an older client fake) still typechecks; the
   * session always emits it, `null` or the object, so a reconnecting client heals a mid-vote
   * from the snapshot alone. A decoder omits the key when absent (additive, §14).
   */
  readonly checkVote?: CheckVoteView | null;
  readonly participants: readonly Participant[];
  readonly cursors: readonly Cursor[];
  readonly recentCommandIds: readonly string[];
  readonly stats: Stats | null;
  /**
   * The room's place in the replay of a completed game (PROTOCOL.md §4, §9a): `null` until a
   * member's first press, and always `null` while the game is not completed. A `welcome` or `sync`
   * resets a client's playback ordering from it (`lastRev` becomes its `rev`, or 0 for `null`).
   * Optional and additive (§14): an older server omits it, read as `null`.
   */
  readonly playback?: RoomPlayback | null;
  /**
   * How many screen seats with the play-log entitlement hold at least one open socket to the room
   * (PROTOCOL.md §4, §12b): seats, not sockets. Pacing goes by it: `seatConnected` is
   * `screens > 0`. A `screens` notice follows every change. Optional and additive (§14): an older
   * server omits it, read as 0.
   */
  readonly screens?: number;
  /**
   * What the room's TV shows on demand (PROTOCOL.md §4, §9b): the open clues and the join code,
   * plus the room's invite code while the join code is on. Both off while the game is not ongoing.
   * Optional and additive (§14): an older server omits it, read as both off.
   */
  readonly screenOptions?: BoardScreenOptions;
}
