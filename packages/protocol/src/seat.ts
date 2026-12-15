// Screen seats (PROTOCOL.md §12b): a TV paired to one room. A seat is not a person: it has its own
// credential, no user id, no roster row, no colour, no cursor and no presence. It reads what a
// member reads and writes one thing, a playback cue.
//
// The seat's hello is a member of `ClientMessage` and the `screens` notice of `ServerMessage`. The
// seat's welcome is not a member of `ServerMessage`: a seat's stream is `SeatServerMessage`, which
// the TV view decodes with `decodeSeatServerMessage`, so a member's `welcome.self` keeps its shape.

import type { Board } from "./board";

// --- Lifetimes and limits (PROTOCOL.md §12b) ---

/** The pairing code's 28 characters: digits and capitals with every look-alike pair thinned. */
export const SCREEN_CODE_ALPHABET = "3479ABCDEFGHJKLMNPQRSTUVWXYZ";

/** A pairing code is exactly this many characters of the alphabet. */
export const SCREEN_CODE_LENGTH = 6;

/** A canonical pairing code: six of the alphabet, after normalization (§12b). */
export const SCREEN_CODE_PATTERN = /^[3479A-HJ-NP-Z]{6}$/;

/** A pairing code is redeemable for this long after `POST /screens` mints it: 10 minutes. */
export const SCREEN_CODE_TTL_MS = 10 * 60 * 1000;

/** How often a TV polls for its token while it shows a code (§12b). */
export const SCREEN_POLL_INTERVAL_MS = 2000;

/**
 * A redeemed pairing may still be collected this long after its code expires, and, until the seat
 * is first used, each collect mints a fresh token and replaces the hash (§12b): 2 minutes.
 */
export const SCREEN_COLLECT_GRACE_MS = 2 * 60 * 1000;

/**
 * A seat token and a poll secret: 256 random bits, base64url without padding, 43 characters. The
 * server stores only the lowercase hex SHA-256 of the token's ASCII bytes.
 */
export const SEAT_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/** A seat's own lifetime: it expires 12 hours after pairing. */
export const SEAT_TTL_MS = 12 * 60 * 60 * 1000;

/** A seat also expires this long after its game completes or is abandoned: 2 hours. */
export const SEAT_AFTER_END_MS = 2 * 60 * 60 * 1000;

/**
 * Seat sockets keep a game's actor alive for at most this long after the room's last member
 * connection left. A seat reconnecting never restarts it; only a member connecting does.
 */
export const SEAT_IDLE_GRACE_MS = 2 * 60 * 60 * 1000;

/** At most this many live seats per game; a fifth redemption is refused `SCREEN_LIMIT`. */
export const SEATS_PER_GAME_MAX = 4;

/** At most this many open sockets per seat; one more closes the seat's oldest. */
export const SEAT_SOCKETS_MAX = 3;

/** The close code for a seat socket evicted by a newer one over the cap: opened elsewhere. */
export const SEAT_EVICTED_CLOSE_CODE = 4001;

/** At most this many seat handshakes a minute per seat; excess is closed `1013`. */
export const SEAT_HELLO_MAX_PER_MINUTE = 10;

/** The session re-reads every connected seat's row at least this often (§12b). */
export const SEAT_REREAD_INTERVAL_MS = 30_000;

/** Per seat socket, at most this many `requestSync` a second; excess is dropped. */
export const SEAT_SYNC_MAX_PER_SECOND = 1;

/** The WebSocket close code for a seat sent away from a room with no member: try again later. */
export const SEAT_IDLE_CLOSE_CODE = 1013;

/** How often a TV closed with `SEAT_IDLE_CLOSE_CODE` tries its `hello` again. */
export const SEAT_IDLE_RETRY_MS = 60_000;

/** The REST authorization scheme for a seat token: `Authorization: Seat <token>`, never `Bearer`. */
export const SEAT_AUTH_SCHEME = "Seat";

// --- The wire (PROTOCOL.md §2, §4, §6, §12b) ---

/**
 * A seat's first frame (PROTOCOL.md §2, §12b): `seat` in place of `token`. A hello carries exactly
 * one credential; both, or neither, is UNAUTHORIZED.
 */
export interface SeatHelloMessage {
  readonly type: "hello";
  readonly protocolVersion: number;
  /** The seat token (`SEAT_TOKEN_PATTERN`), never sent in a URL. */
  readonly seat: string;
  /** Optional and informational, as on a member's hello (§2). */
  readonly resumeFromSeq?: number;
}

/** `welcome.self` for a seat (PROTOCOL.md §2, §12b): no user id, no role. */
export interface ScreenSelf {
  readonly kind: "screen";
  readonly seatId: string;
}

/**
 * Handshake success for a seat (PROTOCOL.md §2, §12b). The board is the member's board: the seat
 * reads what a member reads. A member's `welcome.self` keeps its `{ userId, role }` shape, with no
 * `kind`; a decoder tells the two apart by `self.kind`.
 */
export interface SeatWelcomeMessage {
  readonly type: "welcome";
  readonly protocolVersion: number;
  readonly self: ScreenSelf;
  readonly board: Board;
}

/**
 * The announced count of connected seats with the play-log entitlement changed (PROTOCOL.md §6,
 * §12b). A rise goes out at once, a fall only after the settle. Sent to every connection of the
 * room, seats included, carrying the new `board.screens`.
 */
export interface ScreensNotice {
  readonly type: "screens";
  readonly count: number;
}

// --- REST (PROTOCOL.md §12, §12b) ---

/** `POST /screens`, unauthenticated: the TV's pairing (201). Only the TV ever sees `pollSecret`. */
export interface ScreenPairing {
  readonly pairingId: string;
  /** Canonical, `SCREEN_CODE_PATTERN`. The TV shows it as two groups of three. */
  readonly code: string;
  readonly pollSecret: string;
  /** When the code stops being redeemable, ISO 8601. */
  readonly expiresAt: string;
}

/** `POST /screens/{pairingId}/poll` body. */
export interface ScreenPollRequest {
  readonly pollSecret: string;
}

/** The pairing waits for a member to redeem its code. */
export interface ScreenPollPending {
  readonly status: "pending";
  readonly expiresAt: string;
}

/** A member redeemed the code: the token, sent once, then the pairing is spent. */
export interface ScreenPollPaired {
  readonly status: "paired";
  readonly gameId: string;
  readonly seatId: string;
  readonly token: string;
  /** The seat's expiry as of now; completion may bring it earlier (§12b). */
  readonly expiresAt: string;
}

export type ScreenPollResponse = ScreenPollPending | ScreenPollPaired;

/** `POST /games/{id}/screens` body: the code as typed or scanned; the API normalizes it. */
export interface RedeemScreenRequest {
  readonly code: string;
}

/** `POST /games/{id}/screens` (201): the seat now bound to the room, awaiting its TV's poll. */
export interface RedeemScreenResponse {
  readonly seatId: string;
  readonly expiresAt: string;
}

/** One live seat as a member sees it in the room menu (`GET /games/{id}/screens`). */
export interface ScreenSeatView {
  readonly seatId: string;
  /** The member who redeemed the code. */
  readonly pairedBy: string;
  readonly createdAt: string;
  /** The effective expiry: the earlier of 12 h after pairing and 2 h after the game ended. */
  readonly expiresAt: string;
}

/** `GET /games/{id}/screens`: the game's live seats, oldest first. */
export interface ScreenSeatList {
  readonly screens: readonly ScreenSeatView[];
}
