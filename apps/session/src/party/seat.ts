// Screen seats in the session (PROTOCOL.md §2, §12b): the pure pieces the seat path runs. No IO and
// no timers here; the clock arrives as data. `vectors/party/seat.json` pins the gate, the handshake
// and the screens count (seat.vectors.test.ts reads them through this file and handshake.ts).
//
// - `gateFrame` decides every frame after the handshake by who sent it.
// - `seatEffectiveExpiryMs`, `seatEntitled` and `seatVerdict` turn a seat row's facts into where
//   the seat stands: its expiry, its play-log entitlement, and the re-read's verdict.
// - `ScreensFold` is `board.screens`: entitled seats holding a socket, a rise at once and a fall
//   after the settle, and the socket cap with its 4001 close.
// - `IdleGrace` keeps, per game and outliving the actor, when the room's last member left, so seat
//   sockets hold an actor for at most the grace after it.
// - `SeatHandshakeGuard` and `SeatSyncLimiter` are the session's seat limits; `clientIpKey` is the
//   address they key on, an IPv6 address by its /64.

import type { IncomingHttpHeaders } from "node:http";
import {
  SEAT_AFTER_END_MS,
  SEAT_EVICTED_CLOSE_CODE,
  SEAT_HELLO_MAX_PER_MINUTE,
  SEAT_SOCKETS_MAX,
  SEAT_SYNC_MAX_PER_SECOND,
  type ErrorCode,
  type GateConnection,
  type GateErrorFrame,
  type GateOutcome,
  type ScreensClose,
  type ScreensEvent,
  type ScreensNotice,
} from "@crossy/protocol";

// --- The gate (PROTOCOL.md §5, §12b) ---

/** The mutations: a spectator's or a seat's is ROLE_FORBIDDEN with its commandId. */
const MUTATIONS: ReadonlySet<string> = new Set([
  "placeLetter",
  "clearCell",
  "checkPuzzle",
  "castCheckVote",
]);

/** Every client message type a member may send after the handshake (PROTOCOL.md §5). */
const MEMBER_TYPES: ReadonlySet<string> = new Set([
  ...MUTATIONS,
  "moveCursor",
  "react",
  "movePlayback",
  "heartbeat",
  "requestSync",
]);

function gateError(
  code: ErrorCode,
  fatal: boolean,
  commandId?: unknown,
): GateErrorFrame {
  return typeof commandId === "string"
    ? { type: "error", code, fatal, commandId }
    : { type: "error", code, fatal };
}

/**
 * What the session does with one well-formed frame after the handshake, by who sent it
 * (PROTOCOL.md §12b, the table). It reads `type`, a seat's `movePlayback` `via`, and `commandId`.
 * `accept` lets the frame through to its handler, whose own rules still decide it. A malformed
 * frame never reaches here: it is section 11's drop-and-log for every connection.
 */
export function gateFrame(
  connection: GateConnection,
  frame: Readonly<Record<string, unknown>>,
): GateOutcome {
  const type = frame.type;
  if (connection.kind === "seat") {
    // A seat the session knows has ended has no frame acted on.
    if (connection.standing === "revoked") {
      return { close: gateError("DENIED", true) };
    }
    if (connection.standing === "expired") {
      return { close: gateError("UNAUTHORIZED", true) };
    }
    if (typeof type === "string" && MUTATIONS.has(type)) {
      return { reply: gateError("ROLE_FORBIDDEN", false, frame.commandId) };
    }
    if (type === "heartbeat" || type === "requestSync") return { accept: true };
    // Exactly `cue`, ASCII (INV-1): `Cue` or a missing `via` is dropped like any other touch.
    if (type === "movePlayback" && frame.via === "cue" && connection.entitled) {
      return { accept: true };
    }
    return { drop: true };
  }
  if (typeof type === "string" && MUTATIONS.has(type)) {
    return connection.role === "spectator"
      ? { reply: gateError("ROLE_FORBIDDEN", false, frame.commandId) }
      : { accept: true };
  }
  if (type === "hello") return { drop: true };
  if (typeof type === "string" && MEMBER_TYPES.has(type)) {
    return { accept: true };
  }
  return { reply: gateError("UNKNOWN_TYPE", false) };
}

// --- The seat row (PROTOCOL.md §12b) ---

/**
 * What the session reads for one seat: its `screen_seats` row, its game's terminal instants, and
 * whether its pairer is a member now or on the denylist. Instants are epoch milliseconds, kept to
 * the database's sub-millisecond precision, so comparisons agree with the API's.
 */
export interface SeatFacts {
  readonly seatId: string;
  readonly gameId: string;
  /** Null until the TV collects a token. */
  readonly tokenHash: string | null;
  readonly revoked: boolean;
  /** The row's own `expires_at`: 12 hours after pairing. */
  readonly expiresAtMs: number;
  /** The pairer's `joined_at`, copied at redemption. */
  readonly pairerJoinedAtMs: number;
  readonly completedAtMs: number | null;
  readonly abandonedAtMs: number | null;
  readonly pairerIsMember: boolean;
  /** The pairer's denylist `kicked_at` for this game, or null when they are not on it. */
  readonly pairerKickedAtMs: number | null;
}

/**
 * When a seat expires (PROTOCOL.md §12b lifetime): the earlier of its own expiry and 2 hours after
 * its game ended, completed or abandoned. Expired at that instant and after.
 */
export function seatEffectiveExpiryMs(facts: SeatFacts): number {
  const end = facts.completedAtMs ?? facts.abandonedAtMs;
  return end === null
    ? facts.expiresAtMs
    : Math.min(facts.expiresAtMs, end + SEAT_AFTER_END_MS);
}

/**
 * The play-log entitlement (PROTOCOL.md §12b): the game completed, the pairer's copied `joined_at`
 * is at or before completion, and the pairer is a member now or was kicked after completion. A
 * deleted account has neither a membership nor a denylist row, so it entitles nothing.
 */
export function seatEntitled(facts: SeatFacts): boolean {
  const completed = facts.completedAtMs;
  if (completed === null || facts.pairerJoinedAtMs > completed) return false;
  return (
    facts.pairerIsMember ||
    (facts.pairerKickedAtMs !== null && facts.pairerKickedAtMs > completed)
  );
}

/** Where a connected seat stands after a read of its row. */
export type SeatVerdict =
  | {
      readonly live: {
        readonly entitled: boolean;
        readonly expiresAtMs: number;
      };
    }
  | { readonly close: GateErrorFrame };

/**
 * The re-read's verdict on a connected seat (PROTOCOL.md §12b revocation): a revoked seat is
 * closed DENIED; an expired one, a row that is gone, or a socket admitted with a token whose hash
 * has since been replaced, UNAUTHORIZED; a live one keeps its socket with a fresh entitlement and
 * expiry. Revocation is checked before expiry, as at the handshake.
 */
export function seatVerdict(
  facts: SeatFacts | null,
  nowMs: number,
  admittedTokenHash: string,
): SeatVerdict {
  if (facts === null || facts.tokenHash !== admittedTokenHash) {
    return { close: gateError("UNAUTHORIZED", true) };
  }
  if (facts.revoked) return { close: gateError("DENIED", true) };
  const expiresAtMs = seatEffectiveExpiryMs(facts);
  if (nowMs >= expiresAtMs) return { close: gateError("UNAUTHORIZED", true) };
  return { live: { entitled: seatEntitled(facts), expiresAtMs } };
}

// --- board.screens (PROTOCOL.md §4, §12b) ---

interface OpenSocket {
  readonly socket: string;
  readonly seatId: string;
}

/**
 * `board.screens` over a room's seat sockets (PROTOCOL.md §12b). The live count is of entitled seats
 * holding a socket. A rise above the announced count is announced at once; a fall waits for a
 * `settle`, which announces the count as it then is, or says nothing if it came back. A seat holds
 * at most 3 sockets: a fourth closes its oldest with 4001.
 */
export class ScreensFold {
  private readonly entitled = new Map<string, boolean>();
  private open: OpenSocket[] = [];
  private announced = 0;

  /** A room in the vectors' `given` state; a fresh room is `from({ entitled: {}, open: [], screens: 0 })`. */
  static from(state: {
    readonly entitled: Readonly<Record<string, boolean>>;
    readonly open: readonly OpenSocket[];
    readonly screens: number;
  }): ScreensFold {
    const fold = new ScreensFold();
    for (const [seatId, entitled] of Object.entries(state.entitled)) {
      fold.entitled.set(seatId, entitled);
    }
    fold.open = [...state.open];
    fold.announced = state.screens;
    return fold;
  }

  /** The announced count: what `board.screens` carries and pacing goes by. */
  get screens(): number {
    return this.announced;
  }

  /** Whether a fall waits for the settle: the live count is below the announced one. */
  get falling(): boolean {
    return this.live() < this.announced;
  }

  /** Whether the seat holds the play-log entitlement as last worked out. */
  isEntitled(seatId: string): boolean {
    return this.entitled.get(seatId) === true;
  }

  /** Fold one event, returning the room-wide notices it causes and the sockets to close. */
  apply(event: ScreensEvent): {
    notices: ScreensNotice[];
    closes: ScreensClose[];
  } {
    const closes: ScreensClose[] = [];
    if ("open" in event) {
      const { socket, seatId } = event.open;
      const held = this.open.filter((s) => s.seatId === seatId);
      if (held.length >= SEAT_SOCKETS_MAX) {
        const oldest = held[0]!;
        this.open = this.open.filter((s) => s !== oldest);
        closes.push({ socket: oldest.socket, code: SEAT_EVICTED_CLOSE_CODE });
      }
      this.open.push({ socket, seatId });
    } else if ("close" in event) {
      this.open = this.open.filter((s) => s.socket !== event.close.socket);
    } else if ("entitle" in event) {
      this.entitled.set(event.entitle.seatId, event.entitle.entitled);
    } else {
      const live = this.live();
      if (live === this.announced) return { notices: [], closes };
      this.announced = live;
      return { notices: [{ type: "screens", count: live }], closes };
    }
    const live = this.live();
    if (live > this.announced) {
      this.announced = live;
      return { notices: [{ type: "screens", count: live }], closes };
    }
    return { notices: [], closes };
  }

  private live(): number {
    const seats = new Set<string>();
    for (const { seatId } of this.open) {
      if (this.isEntitled(seatId)) seats.add(seatId);
    }
    return seats.size;
  }
}

// --- The idle grace (PROTOCOL.md §12b passivation) ---

interface GraceEntry {
  members: number;
  /** When the room last had no member connection: the last one leaving, or the first seat admitted. */
  since: number | null;
}

/**
 * Per game, in memory that outlives the actor, when the room's last member connection left. Seat
 * sockets keep the actor alive for at most the grace after that moment; a seat connecting never
 * moves it, and only a member connecting ends it. With no moment for a game (no member since the
 * process started), the grace counts from the first seat admitted there.
 */
export class IdleGrace {
  private readonly games = new Map<string, GraceEntry>();

  constructor(private readonly graceMs: number) {}

  memberOpened(gameId: string): void {
    const entry = this.entry(gameId);
    entry.members += 1;
    entry.since = null;
  }

  memberClosed(gameId: string, nowMs: number): void {
    const entry = this.entry(gameId);
    entry.members = Math.max(0, entry.members - 1);
    if (entry.members === 0) entry.since = nowMs;
  }

  /** Record a seat's admission: the start of the grace only when the game has no moment yet. */
  seatAdmitted(gameId: string, nowMs: number): void {
    if (this.games.has(gameId)) return;
    this.games.set(gameId, { members: 0, since: nowMs });
  }

  /** When the grace runs out, or null while a member is connected or no moment is known. */
  endsAt(gameId: string): number | null {
    const entry = this.games.get(gameId);
    if (entry === undefined || entry.members > 0 || entry.since === null) {
      return null;
    }
    return entry.since + this.graceMs;
  }

  /** Whether the room has had no member connected for the whole grace. */
  spent(gameId: string, nowMs: number): boolean {
    const ends = this.endsAt(gameId);
    return ends !== null && nowMs >= ends;
  }

  /**
   * What the grace timer does when it fires: close the game's seats once the grace is spent, wait
   * out the rest when it is not yet (a timer can fire a little before the wall clock reaches its
   * deadline), or nothing while a member is connected or no grace runs.
   */
  check(
    gameId: string,
    nowMs: number,
  ): { readonly close: true } | { readonly wait: number } | null {
    const ends = this.endsAt(gameId);
    if (ends === null) return null;
    return nowMs >= ends ? { close: true } : { wait: ends - nowMs };
  }

  private entry(gameId: string): GraceEntry {
    let entry = this.games.get(gameId);
    if (entry === undefined) {
      entry = { members: 0, since: null };
      this.games.set(gameId, entry);
    }
    return entry;
  }
}

// --- Limits (PROTOCOL.md §12b rate limits) ---

/** Above this many tracked keys, a new window first drops expired ones to bound memory. */
const SWEEP_THRESHOLD = 10_000;

/** A fixed-window counter per key: `limit` per `windowMs`, the window starting at a key's first hit. */
class WindowLimiter {
  private readonly buckets = new Map<
    string,
    { count: number; resetAt: number }
  >();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
  ) {}

  /** Whether `key` has budget left, without spending it. */
  peek(key: string, nowMs: number): boolean {
    const bucket = this.buckets.get(key);
    return bucket === undefined || nowMs >= bucket.resetAt
      ? true
      : bucket.count < this.limit;
  }

  /** Spend one from `key`'s budget; `false` when it was already spent. */
  check(key: string, nowMs: number): boolean {
    let bucket = this.buckets.get(key);
    if (bucket === undefined || nowMs >= bucket.resetAt) {
      if (this.buckets.size > SWEEP_THRESHOLD) {
        for (const [k, v] of this.buckets) {
          if (nowMs >= v.resetAt) this.buckets.delete(k);
        }
      }
      bucket = { count: 0, resetAt: nowMs + this.windowMs };
      this.buckets.set(key, bucket);
    }
    if (bucket.count >= this.limit) return false;
    bucket.count += 1;
    return true;
  }
}

/** Seat handshakes refused UNAUTHORIZED, per client IP: 20 per 10 minutes (§12b). */
const SEAT_AUTH_FAILURES_PER_WINDOW = 20;
const SEAT_AUTH_FAILURE_WINDOW_MS = 10 * 60 * 1000;

/**
 * The session's seat handshake limits (PROTOCOL.md §12b), checked before anything else: 10 a minute
 * per seat, every attempt counted, and once a client IP has spent 20 failed seat authentications in
 * 10 minutes, every seat handshake from it, valid or not, until the window passes. Over either, the
 * seat is closed 1013 with no error frame. A seat is keyed by its token's hash, which names it
 * before any lookup, so a refused attempt costs no read.
 */
export class SeatHandshakeGuard {
  private readonly perSeat = new WindowLimiter(
    SEAT_HELLO_MAX_PER_MINUTE,
    60_000,
  );
  private readonly failuresByIp = new WindowLimiter(
    SEAT_AUTH_FAILURES_PER_WINDOW,
    SEAT_AUTH_FAILURE_WINDOW_MS,
  );

  /** Whether this seat handshake may proceed. `tokenHash` is null for a token of the wrong shape. */
  allow(ipKey: string, tokenHash: string | null, nowMs: number): boolean {
    if (!this.failuresByIp.peek(ipKey, nowMs)) return false;
    return tokenHash === null || this.perSeat.check(tokenHash, nowMs);
  }

  /** Spend one of the address's failed-authentication budget. */
  refusedUnauthorized(ipKey: string, nowMs: number): void {
    this.failuresByIp.check(ipKey, nowMs);
  }
}

/** A seat socket's `requestSync`, at most once a second (§12b); excess is dropped. */
export class SeatSyncLimiter {
  private readonly window = new WindowLimiter(SEAT_SYNC_MAX_PER_SECOND, 1000);

  allow(nowMs: number): boolean {
    return this.window.check("", nowMs);
  }
}

/**
 * The client IP's limit key for a WebSocket upgrade: the address the edge reports, `CF-Connecting-IP`
 * then the first `X-Forwarded-For` hop, else one shared `unknown` bucket, which only makes the limit
 * stricter for unattributed traffic. The API reads the same headers in the same order.
 */
export function clientIpKey(headers: IncomingHttpHeaders): string {
  const cf = headers["cf-connecting-ip"];
  if (typeof cf === "string" && cf !== "") return ipLimitKey(cf);
  const xff = headers["x-forwarded-for"];
  const first = Array.isArray(xff) ? xff[0] : xff;
  if (typeof first === "string" && first !== "") {
    return ipLimitKey(first.split(",")[0]!.trim());
  }
  return "unknown";
}

/**
 * An IPv6 address keyed by its /64, since one host commonly holds a whole /64; an IPv4 or an
 * IPv4-mapped IPv6 address by the whole address; anything that does not parse is its own key. The
 * same folding the API applies.
 */
export function ipLimitKey(ip: string): string {
  let addr = ip.trim();
  if (addr.startsWith("[") && addr.endsWith("]")) addr = addr.slice(1, -1);
  const zone = addr.indexOf("%");
  if (zone !== -1) addr = addr.slice(0, zone);
  if (!addr.includes(":")) return ip;
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(addr);
  if (mapped !== null) return mapped[1]!;
  const halves = addr.split("::");
  if (halves.length > 2) return ip;
  const groups = (part: string): string[] =>
    part === "" ? [] : part.split(":");
  const head = groups(halves[0]!);
  const tail = halves.length === 2 ? groups(halves[1]!) : [];
  const missing = 8 - head.length - tail.length;
  if (halves.length === 2 ? missing < 1 : missing !== 0) return ip;
  const all = [...head, ...Array<string>(missing).fill("0"), ...tail];
  if (!all.every((g) => /^[0-9a-fA-F]{1,4}$/.test(g))) return ip;
  const prefix = all
    .slice(0, 4)
    .map((g) => parseInt(g, 16).toString(16))
    .join(":");
  return `${prefix}::/64`;
}
