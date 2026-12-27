// The contracts `vectors/party/seat.json` pins (PROTOCOL.md §2, §12b). Types only: the gate, the
// seat handshake and the screens count are the session's, the seat's reads the API's, the code
// reader every client's and the API's.
//
//   gateFrame(connection, frame) -> GateOutcome
//     What the session does with a well-formed frame after the handshake, by connection kind.
//   admitSeat(world, gameId, hello) -> SeatHandshakeResult
//     The seat path of the handshake check order, and the seat's play-log entitlement.
//   readAsSeat(world, request) -> SeatReadResult
//     What the API answers a request carrying a seat credential, and whether a served game view
//     carries the invite code (the lobby only).
//   foldScreens(state, event) -> { notices, closes }
//     board.screens over seat sockets, entitlement changes and the settle.
//   readScreenCode(input) -> code | invalid
//     A typed or scanned pairing code to its canonical form.

import type { Role } from "./board";
import type { ErrorCode } from "./errors";
import type { ScreenSelf } from "./seat";

/**
 * Where a seat stands as the session knows it when a frame arrives (PROTOCOL.md §12b): `revoked`
 * once a member or the TV disconnected it, `expired` at or past its `expiresAt`.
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
 * A `screen_seats` row as the session and the API read it (PROTOCOL.md §12b). `tokenHash` is the
 * lowercase hex SHA-256 of the token's ASCII bytes. `expiresAt` is `createdAt` plus 12 hours, the
 * seat's one bound, whenever its game ends.
 */
export interface SeatRow {
  readonly seatId: string;
  readonly gameId: string;
  readonly tokenHash: string;
  /** The member who redeemed the code. */
  readonly pairedBy: string;
  /** The pairer's `joined_at`, copied at redemption: the seat's play-log entitlement rests on it. */
  readonly pairerJoinedAt: string;
  readonly createdAt: string;
  readonly expiresAt: string;
  readonly revokedAt: string | null;
}

/**
 * What the seat handshake and the seat's reads see, as data: the clock, the games that exist, the
 * seat rows, and the memberships and denylist rows the play-log entitlement reads.
 */
export interface SeatWorld {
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
  readonly members: readonly {
    readonly gameId: string;
    readonly userId: string;
  }[];
  readonly denylist: readonly {
    readonly gameId: string;
    readonly userId: string;
    readonly kickedAt: string;
  }[];
}

/**
 * What the seat's reads see (PROTOCOL.md section 12b): the handshake's world, and per game its
 * invite code and `firstFillAt`, the time the first letter was placed (`game_state.first_fill_at`,
 * set once and never cleared), null while none has been. A game is in the lobby while it is
 * ongoing and `firstFillAt` is null; only then does a seat's game view carry the invite code.
 */
export interface SeatReadWorld extends SeatWorld {
  readonly games: Readonly<
    Record<
      string,
      {
        readonly completedAt: string | null;
        readonly abandonedAt: string | null;
        readonly firstFillAt: string | null;
        readonly inviteCode: string;
      }
    >
  >;
}

/**
 * The seat handshake's result: admitted with its `welcome.self` and its play-log entitlement, or a
 * fatal error and close. `entitled` is the session's and never goes on the wire: it decides whether
 * the seat may cue, whether `board.screens` counts it, and whether it may read the play log.
 */
export type SeatHandshakeResult =
  | {
      readonly admit: {
        readonly self: ScreenSelf;
        readonly entitled: boolean;
      };
    }
  | { readonly close: GateErrorFrame };

/** A request carrying a seat credential, as the API sees it. `path` names a concrete game. */
export interface SeatReadRequest {
  readonly method: string;
  readonly path: string;
  /** The whole `Authorization` header: `Seat <token>`, or anything else. */
  readonly authorization: string;
}

/**
 * The API's answer: the status, and the REST error code when it refuses. A served game view
 * (`GET /games/{id}`, 200) also gives its `inviteCode`, the game's code while it is in the lobby,
 * else null, and the two times that say whether the game is over, `completedAt` and `abandonedAt`.
 */
export interface SeatReadResult {
  readonly status: number;
  readonly error?: string;
  readonly inviteCode?: string | null;
  readonly completedAt?: string | null;
  readonly abandonedAt?: string | null;
}

/**
 * One event the screens count folds (PROTOCOL.md §12b): a seat socket opening or closing, a seat's
 * entitlement recomputed, or the settle passing with no further change.
 */
export type ScreensEvent =
  | { readonly open: { readonly socket: string; readonly seatId: string } }
  | { readonly close: { readonly socket: string } }
  | {
      readonly entitle: { readonly seatId: string; readonly entitled: boolean };
    }
  | { readonly settle: Readonly<Record<string, never>> };

/** A socket the session closes because of an event, with its close code. */
export interface ScreensClose {
  readonly socket: string;
  readonly code: number;
}
