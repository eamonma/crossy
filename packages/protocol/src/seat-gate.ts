// The contracts `vectors/party/seat.json` pins (PROTOCOL.md §2, §12b). Types only: the gate and the
// seat handshake are the session's, the code reader every client's and the API's.
//
//   gateFrame(connection, frame) -> GateOutcome
//     What the session does with a well-formed frame after the handshake, by connection kind.
//   admitSeat(world, gameId, hello) -> SeatHandshakeResult
//     The seat path of the handshake check order.
//   readScreenCode(input) -> code | invalid
//     A typed or scanned pairing code to its canonical form.

import type { Role } from "./board";
import type { ErrorCode } from "./errors";
import type { ScreenSelf } from "./seat";

/**
 * Where a seat stands as the session knows it when a frame arrives (PROTOCOL.md §12b): `revoked`
 * once a member or the TV disconnected it, `expired` at or past its effective expiry.
 */
export type SeatStanding = "live" | "revoked" | "expired";

/**
 * Who sent a frame: a member with a role, or a seat with its standing and whether it holds the
 * play-log entitlement (its pairer was a member when the game completed, or the game has not
 * completed). Only an entitled seat may cue.
 */
export type GateConnection =
  | { readonly kind: "member"; readonly role: Role }
  | {
      readonly kind: "seat";
      readonly standing: SeatStanding;
      readonly entitled: boolean;
    };

/** An error frame as the gate sends it; `message` is free prose and not pinned. */
export interface GateErrorFrame {
  readonly type: "error";
  readonly code: ErrorCode;
  readonly fatal: boolean;
  readonly commandId?: string;
}

/**
 * The gate's answer to one frame (PROTOCOL.md §5, §12b). `accept`: the frame goes on to its
 * handler, whose own rules still apply (the engine, `stepPlayback`). `drop`: nothing is sent.
 * `reply`: a non-fatal error and the connection stays. `close`: a fatal error, then close 1008.
 */
export type GateOutcome =
  | { readonly accept: true }
  | { readonly drop: true }
  | { readonly reply: GateErrorFrame }
  | { readonly close: GateErrorFrame };

/**
 * A `screen_seats` row as the session reads it (PROTOCOL.md §12b). `tokenHash` is the lowercase hex
 * SHA-256 of the token's ASCII bytes. `expiresAt` is `createdAt` plus 12 hours; the end bound is
 * applied on read from the game's terminal time.
 */
export interface SeatRow {
  readonly seatId: string;
  readonly gameId: string;
  readonly tokenHash: string;
  /** The pairer's `joined_at`, copied at redemption: the seat's play-log entitlement rests on it. */
  readonly pairerJoinedAt: string;
  readonly createdAt: string;
  readonly expiresAt: string;
  readonly revokedAt: string | null;
}

/** What the seat handshake reads, as data: the clock, the games that exist, the seat rows. */
export interface SeatHandshakeWorld {
  readonly now: string;
  readonly games: Readonly<
    Record<
      string,
      {
        readonly completedAt: string | null;
        readonly abandonedAt: string | null;
      }
    >
  >;
  readonly seats: readonly SeatRow[];
}

/**
 * The seat handshake's result: admitted with its `welcome.self` and its play-log entitlement, or a
 * fatal error and close. `entitled` is the session's and never goes on the wire: it decides whether
 * the seat may cue and whether it counts as connected for `stepPlayback`.
 */
export type SeatHandshakeResult =
  | {
      readonly admit: {
        readonly self: ScreenSelf;
        readonly entitled: boolean;
      };
    }
  | { readonly close: GateErrorFrame };
