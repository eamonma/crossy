// The handshake (PROTOCOL.md §2): the first frame MUST be `hello`. The server verifies
// the token through the AuthPort (never importing jose), negotiates the protocol
// version, confirms the game exists, then checks the denylist and membership against
// Postgres, and either admits the connection or returns a fatal §11 error the caller
// sends before closing 1008.
//
// Check order and one deliberate ruling PROTOCOL.md §2 leaves open: the denylist is
// checked before membership. A kick removes the membership row and writes the denylist
// (PROTOCOL.md §12), so a kicked user has no membership; checking membership first would
// report NOT_PARTICIPANT and DENIED would never surface. Denylist-first makes a kicked
// user see DENIED, which is the informative and intended answer.
//
// A screen seat (PROTOCOL.md §12b) sends `seat` in place of `token`, and runs the same gate in the
// same places (§2, the seat check order): version, the seat token, the game exists, the seat is
// this game's, not revoked, not expired. Every step is a database read or a pure check; the actor
// is not touched, so a seat that fails costs no actor. The caller runs the rate limits before it
// and the idle grace after it, and hydrates only a seat that passes both.

import { createHash } from "node:crypto";
import type { AuthPort } from "@crossy/auth";
import {
  SEAT_TOKEN_PATTERN,
  type ClientMessage,
  type Decoded,
  type ErrorMessage,
  type HelloMessage,
  type Role,
  type ScreenSelf,
  type SeatHelloMessage,
} from "@crossy/protocol";
import type { Pool } from "pg";
import type { GameActor } from "./actor";
import { errorFrame } from "./frames";
import {
  seatEffectiveExpiryMs,
  seatEntitled,
  type SeatFacts,
} from "./party/seat";
import type { ActorRegistry } from "./registry";
import { findRole, isDenied } from "./repo";

/** PROTOCOL.md §2: at v1 the supported set is exactly {1} (N-1 = 0 is not a real version). */
const SUPPORTED_VERSIONS: ReadonlySet<number> = new Set([1]);

export interface HandshakeDeps {
  readonly authPort: AuthPort;
  readonly pool: Pool;
  readonly registry: ActorRegistry;
}

export interface HandshakeSuccess {
  readonly ok: true;
  readonly userId: string;
  readonly role: Role;
  readonly actor: GameActor;
}

export interface HandshakeFailure {
  readonly ok: false;
  readonly error: ErrorMessage;
}

export type HandshakeResult = HandshakeSuccess | HandshakeFailure;

/** The first frame, read: a member's hello, a seat's hello, or the fatal error that refuses it. */
export type FirstFrame =
  | { readonly kind: "member"; readonly hello: HelloMessage }
  | { readonly kind: "seat"; readonly hello: SeatHelloMessage }
  | { readonly kind: "fail"; readonly error: ErrorMessage };

/**
 * Read the first frame (PROTOCOL.md §2): it MUST be `hello`, carrying exactly one credential.
 * Anything else, a malformed frame and a hello with both credentials, neither, or a `seat` that is
 * not a string included (the codec refuses those), is UNAUTHORIZED.
 */
export function readHello(firstFrame: Decoded<ClientMessage>): FirstFrame {
  if (!firstFrame.ok || firstFrame.value.type !== "hello") {
    return {
      kind: "fail",
      error: errorFrame("UNAUTHORIZED", "the first frame must be `hello`"),
    };
  }
  const hello = firstFrame.value;
  return "seat" in hello ? { kind: "seat", hello } : { kind: "member", hello };
}

/** Verify a member's hello and resolve the connection to an identity, role, and actor. */
export async function performHandshake(
  deps: HandshakeDeps,
  gameId: string,
  hello: HelloMessage,
): Promise<HandshakeResult> {
  if (!SUPPORTED_VERSIONS.has(hello.protocolVersion)) {
    return fail(
      "PROTOCOL_VERSION_UNSUPPORTED",
      "unsupported protocol version; this server supports version 1",
    );
  }

  const verified = await deps.authPort.verify(hello.token);
  if (!verified.ok) {
    return fail("UNAUTHORIZED", `token rejected: ${verified.reason}`);
  }
  const userId = verified.identity.userId;

  const actor = await deps.registry.getOrHydrate(gameId);
  if (actor === null) {
    return fail("GAME_NOT_FOUND", "no game with that id");
  }

  if (await isDenied(deps.pool, gameId, userId)) {
    return fail("DENIED", "you are on this game's denylist");
  }

  const role = await findRole(deps.pool, gameId, userId);
  if (role === null) {
    return fail("NOT_PARTICIPANT", "you are not a member of this game");
  }

  return { ok: true, userId, role, actor };
}

function fail(
  code: Parameters<typeof errorFrame>[0],
  message: string,
): HandshakeFailure {
  return { ok: false, error: errorFrame(code, message) };
}

/** The reads the seat handshake makes: Postgres in the server, the vectors' world in their reader. */
export interface SeatHandshakePorts {
  /** The seat whose token hashes to `tokenHash`, or null when none does. */
  findSeat(tokenHash: string): Promise<SeatFacts | null>;
  /** Whether the game exists: a database read, never a hydration. */
  gameExists(gameId: string): Promise<boolean>;
}

/**
 * The seat handshake's answer: admitted, with its `welcome.self`, its play-log entitlement and the
 * facts the session keeps for it, or a fatal error to send before closing 1008.
 */
export type SeatHandshakeOutcome =
  | {
      readonly admit: { readonly self: ScreenSelf; readonly entitled: boolean };
      readonly seat: SeatFacts;
      readonly tokenHash: string;
    }
  | { readonly close: ErrorMessage };

/** The lowercase hex SHA-256 of a seat token's ASCII bytes, the `screen_seats.token_hash` form. */
export function seatTokenHash(token: string): string {
  return createHash("sha256").update(token, "ascii").digest("hex");
}

/**
 * The seat check order (PROTOCOL.md §2, §12b), returning the first failure: protocol version, the
 * seat token (UNAUTHORIZED when it is not 43 characters of base64url or its hash names no seat),
 * the game exists (GAME_NOT_FOUND, a read), the seat is this game's (NOT_PARTICIPANT), not revoked
 * (DENIED), then not expired (UNAUTHORIZED). An admitted seat carries its play-log entitlement.
 */
export async function performSeatHandshake(
  ports: SeatHandshakePorts,
  gameId: string,
  hello: SeatHelloMessage,
  nowMs: number,
): Promise<SeatHandshakeOutcome> {
  const refuse = (
    code: Parameters<typeof errorFrame>[0],
    message: string,
  ): SeatHandshakeOutcome => ({ close: errorFrame(code, message) });

  if (!SUPPORTED_VERSIONS.has(hello.protocolVersion)) {
    return refuse(
      "PROTOCOL_VERSION_UNSUPPORTED",
      "unsupported protocol version; this server supports version 1",
    );
  }
  if (!SEAT_TOKEN_PATTERN.test(hello.seat)) {
    return refuse("UNAUTHORIZED", "malformed seat credential");
  }
  const tokenHash = seatTokenHash(hello.seat);
  const seat = await ports.findSeat(tokenHash);
  if (seat === null) return refuse("UNAUTHORIZED", "unknown seat credential");
  if (!(await ports.gameExists(gameId))) {
    return refuse("GAME_NOT_FOUND", "no game with that id");
  }
  if (seat.gameId !== gameId) {
    return refuse("NOT_PARTICIPANT", "this screen is paired to another game");
  }
  if (seat.revoked) {
    return refuse("DENIED", "this screen was disconnected");
  }
  if (nowMs >= seatEffectiveExpiryMs(seat)) {
    return refuse("UNAUTHORIZED", "this screen's pairing has expired");
  }
  return {
    admit: {
      self: { kind: "screen", seatId: seat.seatId },
      entitled: seatEntitled(seat),
    },
    seat,
    tokenHash,
  };
}
