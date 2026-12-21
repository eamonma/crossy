// The flare (PROTOCOL.md §9): a player saying "I am here, look at me", a call to the room to
// discuss one clue. A presence-family command and its notice, pinned by vectors/flare. Pure: the
// session runs `stepFlare` on every well-formed `flare` a member sends, with the clock and the
// sender's last relayed flare as data, and fans an accepted notice out itself.
//
// The command is a member of `ClientMessage` and the notice of `ServerMessage`. The codec checks
// their shape only; every rule beyond shape is the step's, which drops what it refuses.

import type { Direction, GameStatus, Role } from "./board";

/** At most one relayed flare per user in any this many milliseconds (PROTOCOL.md §9). */
export const FLARE_INTERVAL_MS = 5000;

/**
 * Point the room at a square and a direction (PROTOCOL.md §5, §9). Host or solver, ongoing games
 * only. Presence family: no `commandId`, no `seq`, no error reply. It never moves a cursor.
 */
export interface FlareMessage {
  readonly type: "flare";
  readonly cell: number;
  readonly direction: Direction;
}

/**
 * Another member flared (PROTOCOL.md §6, §9). Sent to every connection of the room but the one
 * that flared, screen seats included, the same fan-out as `cursor` and `reaction`. Never in a
 * snapshot and never recorded: fan-out, then gone. It carries no letters (INV-6); a receiver finds
 * the word from `cell` and `direction` with the puzzle it holds.
 */
export interface FlareNotice {
  readonly type: "flare";
  readonly userId: string;
  readonly cell: number;
  readonly direction: Direction;
}

/** Who sent a `flare`, as the session knows it: a member with a role, or a screen seat. */
export type FlareSender =
  | {
      readonly kind: "member";
      readonly userId: string;
      readonly role: Role;
    }
  | { readonly kind: "seat" };

/** Everything outside the command that the step reads, as data (§9; no clock, no IO). */
export interface FlareContext {
  readonly status: GameStatus;
  readonly sender: FlareSender;
  /** The puzzle's geometry: a `cell` must be in range and not a black square. */
  readonly grid: {
    readonly cols: number;
    readonly rows: number;
    readonly blocks: { has(cell: number): boolean };
  };
  /** The server clock, epoch milliseconds. */
  readonly at: number;
  /** When the sender's last relayed flare was, epoch milliseconds, or null for none. */
  readonly lastAt: number | null;
}

/** Why a flare was dropped: for a debug log only, never on the wire. */
export type FlareDropReason =
  "not-ongoing" | "seat" | "spectator" | "cell" | "rate";

/**
 * The result of `stepFlare`: the notice to fan out, or a silent drop. On a notice the session
 * records `ctx.at` as the sender's last relayed flare; a drop starts or extends no window.
 */
export type FlareStepResult =
  | { readonly notice: FlareNotice }
  | { readonly drop: true; readonly reason: FlareDropReason };

/**
 * The flare's rules (PROTOCOL.md §9), on a frame the codec already accepted: an ongoing game, a
 * host or solver, a playable square, and the sender's last relayed flare at least
 * FLARE_INTERVAL_MS ago. The notice carries the sender's id and the frame's cell and direction,
 * and nothing else the frame held.
 */
export function stepFlare(
  command: FlareMessage,
  ctx: FlareContext,
): FlareStepResult {
  if (ctx.status !== "ongoing") return { drop: true, reason: "not-ongoing" };
  const sender = ctx.sender;
  if (sender.kind === "seat") return { drop: true, reason: "seat" };
  if (sender.role !== "host" && sender.role !== "solver") {
    return { drop: true, reason: "spectator" };
  }
  const { cell } = command;
  const total = ctx.grid.cols * ctx.grid.rows;
  if (
    !Number.isInteger(cell) ||
    cell < 0 ||
    cell >= total ||
    ctx.grid.blocks.has(cell)
  ) {
    return { drop: true, reason: "cell" };
  }
  if (ctx.lastAt !== null && ctx.at - ctx.lastAt < FLARE_INTERVAL_MS) {
    return { drop: true, reason: "rate" };
  }
  return {
    notice: {
      type: "flare",
      userId: sender.userId,
      cell,
      direction: command.direction,
    },
  };
}
