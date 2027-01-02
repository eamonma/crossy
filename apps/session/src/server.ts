// The WebSocket server (PROTOCOL.md §2, §7; DESIGN.md §3, §4, §6). `ws` was the settled
// library choice (SP4). One `ws` server attaches to a Node http.Server so health and
// future /internal endpoints can share the listener. Endpoint: /games/{gameId}/ws.
//
// Per connection: the first frame is the handshake; on success the socket goes live and
// routes mutations to the game's actor. Frames from one socket are handled through a
// small serial queue so the handshake completes before any command is processed, and so
// two frames never interleave. The actor's own mailbox is what serializes across sockets
// (INV-2); this queue only orders a single socket's frames.
//
// Reconnect resync (PROTOCOL.md §7, §8): `requestSync` replies with a full `sync`
// snapshot, and the reconnect `welcome` carries the same board with real
// `recentCommandIds`. Per SP4, `permessage-deflate` is negotiated but only the snapshot
// frames (`welcome`, `sync`) are actually compressed; the tiny keystroke stream is sent
// uncompressed, and `serverNoContextTakeover` keeps no standing per-connection zlib
// context (SP4's ~220 KB/conn concern).
//
// Drain (DESIGN.md §6, INV-5): SIGTERM stops accepting connections and hellos, then flushes every
// live actor and closes its sockets in one step, all with 1001 (clients reconnect on 1001,
// PROTOCOL.md §2).
//
// Presence (PROTOCOL.md §6, §9): a socket going live broadcasts `playerConnected` to the
// others when it is the user's first live socket; its close broadcasts `playerDisconnected`
// when it was the user's last. `moveCursor` relays as a `cursor` notice, rate-capped at 10/s
// per socket; the actor records each user's cursor so the next snapshot carries the current
// view (PROTOCOL.md §4, §9), and an out-of-range or black-square cursor is dropped silently.
// Liveness: 45 s with no inbound frame of any type terminates the socket, so the close path
// broadcasts the disconnect; any received frame (heartbeat included) resets the timer. The
// liveness timer lives on the socket, not the actor, so it cannot leak across actor passivation:
// a close always clears it, and a passivated actor has no sockets.
//
// Flares (PROTOCOL.md §9): `flare` runs in the actor's mailbox through `stepFlare`, which keeps the
// limit of one per user per 5 seconds across that user's sockets; an accepted one fans out like a
// cursor, to every other connection and every seat. Every drop is silent.
//
// Room playback (PROTOCOL.md §9a): `movePlayback` is rate-capped per socket (party/playback.ts),
// then runs in the actor's mailbox through `stepPlayback`; an accepted one fans out a `playback`
// notice to every connection, the sender's included. Every drop is silent.
//
// Screen seats (PROTOCOL.md §2, §12b): a `hello` with `seat` runs the seat handshake behind the
// session's handshake limits, reads the database (never the actor) for every check, and is sent
// away 1013 once the room has had no member for the idle grace. An admitted seat's socket attaches
// to the actor beside the members', receives what they receive, and has every later frame gated by
// party/seat.ts `gateFrame`. The session re-reads each connected seat's row every 30 s, on every
// `change: "screen"` hint and when the game ends, and closes it at its expiry by timer.

import { randomUUID, timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";
import type { IncomingMessage, Server, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import type { Duplex } from "node:stream";
import type { AuthPort } from "@crossy/auth";
import { Copy } from "@crossy/copy/server";
import {
  PROTOCOL_VERSION,
  SEAT_IDLE_CLOSE_CODE,
  SEAT_IDLE_GRACE_MS,
  SEAT_REREAD_INTERVAL_MS,
  SEAT_TOKEN_PATTERN,
  assignRoomColors,
  colorForUser,
  decodeClientMessage,
  encode,
  reactionRelay,
} from "@crossy/protocol";
import type {
  Board,
  ClientMessage,
  Decoded,
  ErrorMessage,
  Participant,
  PlayerConnectedMessage,
  SeatHelloMessage,
  SeatServerMessage,
  ServerMessage,
  WelcomeMessage,
} from "@crossy/protocol";
import type { Pool } from "pg";
import { WebSocketServer } from "ws";
import type { RawData, WebSocket } from "ws";
import { COME_BACK_CLOSE_CODE } from "./actor";
import type {
  ActorOptions,
  Connection,
  GameActor,
  SeatConnection,
} from "./actor";
import type { Analytics } from "./analytics/analytics";
import { decodeFailureReply, errorFrame } from "./frames";
import {
  performHandshake,
  performSeatHandshake,
  readHello,
  seatTokenHash,
} from "./handshake";
import { GameHolds, HeldElsewhereError } from "./holds";
import {
  ABANDON_WAIT_MS,
  applyMembershipChange,
  parseMembershipChangedBody,
  parsePresenceBody,
  whoIsHere,
} from "./internal";
import { Mailbox } from "./mailbox";
import {
  cacheDriveGate,
  loadMayDrive,
  PlaybackRateLimiter,
} from "./party/playback";
import { ScreenOptionsRateLimiter } from "./party/screenOptions";
import { clientIpKey } from "./party/client-ip";
import {
  gateFrame,
  IdleGrace,
  SeatHandshakeGuard,
  SeatSyncLimiter,
  seatVerdict,
  type SeatFacts,
} from "./party/seat";
import type { ActivityPushEmitter } from "./push/emitter";
import { readInvitationPush, sendInvitation } from "./push/invitation";
import { readAskToTell, tellAsk } from "./push/ask";
import type { PhoneSenders } from "./push/phones";
import { ActorRegistry } from "./registry";
import type { HoldOptions } from "./registry";
import { SAVES_AT_ONCE, STOP_WAITS_MS, severalAtOnce } from "./stop";
import type { StopReport } from "./stop";
import type { RoomMembers } from "./repo";
import {
  gameExists,
  loadMembers,
  loadSeatById,
  loadSeatByTokenHash,
} from "./repo";
import { within } from "./within";

const GAME_PATH = /^\/games\/([^/]+)\/ws$/;
const INTERNAL_PATH = /^\/internal\/games\/([^/]+)\/membership-changed$/;
/**
 * The Live Activity welcome notice (PROTOCOL.md 12a): the API POSTs here after a token registers,
 * so the emitter hands the fresh island the current authoritative frame at once. Same internal
 * listener, same bearer, same private-port routing as membership-changed.
 */
const INTERNAL_LA_REGISTERED_PATH =
  /^\/internal\/games\/([^/]+)\/live-activity-registered$/;

/** Who has a room open, for the API's crews (DESIGN.md section 6, D37). Same listener and bearer. */
const INTERNAL_PRESENCE_PATH = "/internal/games/presence";

/** An ask about a clue, for the room and for the person's phones (DESIGN.md section 6, D45). Same. */
const INTERNAL_ASKED_PATH = /^\/internal\/games\/([^/]+)\/asked$/;

/** An account has gone, so its hands can (DESIGN.md §8, D54). Same. */
const INTERNAL_SWEEP_HANDS_PATH = "/internal/hands/sweep";

/**
 * How often the hands of accounts that have gone are swept (D54). An account that goes asks for a sweep
 * itself, so this is for when that did not arrive and for what was written in the meantime. Ten minutes is
 * soon enough for a promise that they go, and a sweep with nobody to erase is a few milliseconds.
 */
const SWEEP_HANDS_INTERVAL_MS = 10 * 60_000;

/** An invitation for the API to have sent to a person's phones (DESIGN.md section 6, D39). Same. */
const INTERNAL_PUSH_PATH = "/internal/push/invitation";

/** Cap on the internal request body; the largest, fifty game ids, is about 2 KB. */
const MAX_INTERNAL_BODY_BYTES = 4096;
/** The two that are larger: ten phones, ten browsers whose addresses can have two kilobytes each, and two lines
 * of up to a few. */
const MAX_PUSH_BODY_BYTES = 65_536;

/**
 * Liveness window (PROTOCOL.md §9): 45 s with no inbound frame of any type marks a connection
 * dead. Any received frame (heartbeat every 15 s, or a command) resets the timer, so an active
 * client never flaps. Tunable per server for tests, which set a small value rather than sleeping
 * 45 s in CI.
 */
const LIVENESS_TIMEOUT_MS = 45_000;

/**
 * Passivation sweep cadence (DESIGN.md §6): how often the registry looks for idle actors.
 * Cheap (a map scan; drains only fire for eviction candidates), so a minute keeps the
 * eviction lag small next to the 30-minute idle window. Tunable per server for tests.
 */
const PASSIVATE_SWEEP_INTERVAL_MS = 60_000;

/** The longest `abandonGames` takes. */
const ABANDON_GAMES_WAIT_MS = 1_000;

/** At most 10 `moveCursor` relays per second per socket (PROTOCOL.md §9); excess is dropped. */
const CURSOR_MAX_PER_SECOND = 10;
const CURSOR_WINDOW_MS = 1000;

/** At most 5 `react` relays per second per socket (PROTOCOL.md §9); excess is dropped. */
const REACTION_MAX_PER_SECOND = 5;

/**
 * The reaction send gate (PROTOCOL.md §9; DESIGN.md D25). The v1 five-grapheme allowlist is
 * retired: a `react` is sendable iff its `emoji` is exactly one RGI emoji grapheme, so any one
 * well-formed emoji is accepted and the personal reaction set stays a pure client preference the
 * session never learns (D24, D25). The codec already shape-guards the field (non-empty, at most
 * 32 UTF-8 bytes); this is the one rule the session layers on top. `\p{RGI_Emoji}` is the canonical
 * Unicode property, matched anchored so the whole string must be exactly one emoji: "A", a digit,
 * "🔥🔥" (two graphemes), and a bare text-presentation character like ♥ (U+2665, lacking the emoji
 * variation selector U+FE0F) all fail; a flag, a skin-tone modifier, or a ZWJ sequence that is one
 * RGI grapheme within the byte bound passes. No hand-rolled emoji ranges.
 *
 * RGI_Emoji is a Unicode *property of strings*, so it requires the regex `v` flag (under `u` it is a
 * runtime SyntaxError, "Invalid property name"); a `u`-flag fallback is therefore not possible. Node
 * >=24 (the repo's `engines`) supports `v` at runtime, but the TS toolchain targets ES2023 (< es2024)
 * and rejects a `/…/v` literal (TS1501). The RegExp constructor keeps the required `v` flag and the
 * ES2023 target with no config change, since its string flag is not target-checked. `.test` is
 * stateless without the `g` flag, so this one shared instance is reused safely.
 */
const RGI_EMOJI = new RegExp("^\\p{RGI_Emoji}$", "v");
function isSendableReaction(emoji: string): boolean {
  return RGI_EMOJI.test(emoji);
}

/** Snapshot frames are the only ones worth compressing (SP4). */
function isSnapshotFrame(frame: ServerMessage | SeatServerMessage): boolean {
  return frame.type === "welcome" || frame.type === "sync";
}

export interface SessionServerConfig {
  readonly authPort: AuthPort;
  readonly pool: Pool;
  /** Injected clock (INV-9 keeps the engine clock-free; the actor owns the clock here). */
  readonly now?: () => Date;
  /** Listen port; 0 (default) picks an ephemeral port, which tests read back. */
  readonly port?: number;
  readonly host?: string;
  /** Write-behind flush tuning, passed to every actor (DESIGN.md §15). */
  readonly actorOptions?: ActorOptions;
  /**
   * The static internal bearer secret (DESIGN.md §6). When set, `POST /internal/games/{id}/
   * membership-changed` requires `Authorization: Bearer <this>`; when omitted the endpoint is
   * disabled (503), so a deploy that forgets to inject it fails loudly rather than serving the
   * endpoint unauthenticated. Injected from config (INTERNAL_BEARER_TOKEN), never hardcoded.
   */
  readonly internalBearer?: string;
  /**
   * When set, `/internal` is served ONLY on this second port and the public `port` returns
   * 404 for it. On Railway only `port` gets a public domain, so this keeps the internal
   * endpoint reachable over the private network (`session.railway.internal:<internalPort>`)
   * yet unreachable from the edge (DESIGN.md §6, §15). Injected from config (INTERNAL_PORT).
   * When omitted (local, dev-stack, tests), `/internal` is served on `port` as before.
   */
  readonly internalPort?: number;
  /**
   * Liveness window in ms (PROTOCOL.md §9); defaults to 45 s. A connection with no inbound
   * frame for this long is terminated so the close path broadcasts `playerDisconnected`. Tests
   * inject a small value to exercise the reap without a real 45 s sleep.
   */
  readonly livenessTimeoutMs?: number;
  /**
   * Passivation window (DESIGN.md §6, §15): an actor with zero live sockets for this long is
   * drained and evicted by the sweep. Defaults to 30 minutes (the §15 guess, tunable via
   * PASSIVATE_AFTER_MS); tests inject a small value to exercise eviction without the wait.
   */
  readonly passivateAfterMs?: number;
  /** Sweep cadence for passivation; defaults to 60 s. Tests inject a small value. */
  readonly passivateSweepIntervalMs?: number;
  /** How often the hand sweep runs (D54); tests shorten it. */
  readonly sweepHandsIntervalMs?: number;
  /**
   * The Live Activity push emitter (PROTOCOL.md "Live Activity push"). When present it is passed to
   * every actor and fed at the presence sites; when omitted the whole channel is inert and the
   * session behaves exactly as before (the composition root supplies it only when the APNs env is
   * complete). Fire-and-forget throughout: no server path ever awaits it.
   */
  readonly pushEmitter?: ActivityPushEmitter;
  /**
   * What sends an invitation to a phone (PROTOCOL.md section 12d, "Notifications"): the Live
   * Activity's own sender for an iPhone, and Firebase's for an Android phone. A kind of phone whose key is
   * not set is sent nothing.
   */
  readonly phones?: PhoneSenders;
  /**
   * The product analytics port (src/analytics). When present it is passed to every actor
   * (terminal transitions) and fed at the join seam here; when omitted nothing captures and
   * the session behaves exactly as before (the composition root supplies it; unset
   * POSTHOG_TOKEN yields the noop). Fire-and-forget throughout: no path ever awaits it.
   */
  readonly analytics?: Analytics;
  /**
   * How long seat sockets keep a game's actor after the room's last member left (PROTOCOL.md
   * §12b); defaults to SEAT_IDLE_GRACE_MS (2 h). Tests inject a small value.
   */
  readonly seatIdleGraceMs?: number;
  /** How often each connected seat's row is re-read; defaults to 30 s. Tests inject a small value. */
  readonly seatRereadIntervalMs?: number;
  /** How a game that another process has is waited for (registry.ts); tests shorten it. */
  readonly holdOptions?: HoldOptions;
  /** How long a stop waits for its rooms, and then for the rest (stop.ts); tests shorten both. */
  readonly stopWaitsMs?: { readonly rooms: number; readonly rest: number };
  /** The longest an abandon waits for one; defaults to ABANDON_WAIT_MS. Tests inject a small value. */
  readonly abandonWaitMs?: number;
}

export interface SessionServer {
  readonly port: number;
  /** Base ws URL, e.g. ws://127.0.0.1:PORT . Append /games/{id}/ws to connect. */
  readonly url: string;
  /**
   * Graceful shutdown (SIGTERM, INV-5): stop accepting connections, flush every live
   * actor and close its sockets with 1001. Resolves once everything is durable, or its time is up, with what
   * became of the rooms.
   */
  drain(): Promise<StopReport>;
  /**
   * Leave every game to whichever process wants it, and save nothing: for a process that is ending on a fault,
   * so that its rooms open again at once. Nothing this process has can be saved after it. It takes a second at
   * most, since a database that does not answer may be the fault, and the games open again without it (LEASE_MS).
   */
  abandonGames(): Promise<void>;
  /** Hard teardown for tests: terminate sockets without a drain. */
  close(): Promise<void>;
  /** Cached actor entries (DESIGN.md §6): tests assert passivation through this. */
  liveActorCount(): number;
}

/** Start the session WebSocket server and resolve once it is listening. */
export function createSessionServer(
  config: SessionServerConfig,
): Promise<SessionServer> {
  const now = config.now ?? (() => new Date());
  const host = config.host ?? "127.0.0.1";
  const holds = new GameHolds(config.pool);
  holds.start();
  const registry = new ActorRegistry(
    config.pool,
    now,
    config.actorOptions,
    config.pushEmitter,
    config.analytics,
    config.passivateAfterMs,
    holds,
    config.holdOptions,
  );
  let draining = false;

  // Screen seats (PROTOCOL.md §12b): the per-game moment the last member left, which outlives the
  // actor; the handshake limits; and one timer per game that closes its seat sockets 1013 once
  // the idle grace runs out.
  const grace = new IdleGrace(config.seatIdleGraceMs ?? SEAT_IDLE_GRACE_MS);
  const seatGuard = new SeatHandshakeGuard();
  const graceTimers = new Map<string, ReturnType<typeof setTimeout>>();
  const scheduleGraceCheck = (gameId: string): void => {
    const prior = graceTimers.get(gameId);
    if (prior !== undefined) clearTimeout(prior);
    graceTimers.delete(gameId);
    const verdict = grace.check(gameId, now().getTime());
    if (verdict === null) return;
    if ("close" in verdict) {
      void registry.getIfLive(gameId).then((actor) => {
        for (const seat of actor?.seatConnections() ?? []) {
          seat.close(SEAT_IDLE_CLOSE_CODE, "TRY_AGAIN_LATER");
        }
      });
      return;
    }
    // Check again when the grace should end. A timer that fires a moment before the wall clock
    // reaches the deadline finds it not yet spent and waits out the rest, never giving up.
    const timer = setTimeout(() => {
      graceTimers.delete(gameId);
      scheduleGraceCheck(gameId);
    }, verdict.wait);
    timer.unref?.();
    graceTimers.set(gameId, timer);
  };
  const clearGraceTimers = (): void => {
    for (const timer of graceTimers.values()) clearTimeout(timer);
    graceTimers.clear();
  };

  // Passivation sweep (DESIGN.md §6): a fixed-cadence tick; the registry serializes
  // overlapping ticks itself and each eviction drains before it drops (INV-5, INV-7).
  const sweepTimer = setInterval(() => {
    void registry
      .sweep()
      .then((evicted) => {
        if (evicted > 0) console.log(`passivated ${evicted} idle actor(s)`);
      })
      .catch((error: unknown) => {
        console.error("passivation sweep fault:", error);
      });
  }, config.passivateSweepIntervalMs ?? PASSIVATE_SWEEP_INTERVAL_MS);
  sweepTimer.unref?.();

  // The hand sweep (DESIGN.md §8; D54): now, when an account has gone, and every so often. One at a time,
  // and never anybody's to wait for. It logs no person and no number.
  let handSweeps = Promise.resolve();
  const sweepHands = (): void => {
    handSweeps = handSweeps.then(async () => {
      try {
        for (const actor of await registry.sweepHands()) {
          const members = await loadMembers(config.pool, actor.gameId);
          actor.resync(boardFromMembers(members, actor));
        }
      } catch (error) {
        console.error(
          "hand sweep fault:",
          error instanceof Error ? error.message : error,
        );
      }
    });
  };
  sweepHands();
  const handTimer = setInterval(
    sweepHands,
    config.sweepHandsIntervalMs ?? SWEEP_HANDS_INTERVAL_MS,
  );
  handTimer.unref?.();

  // The internal endpoint is served on the public `port` only when no separate
  // `internalPort` is configured. In a Railway deploy `internalPort` is set, so the public
  // WS domain returns 404 for `/internal` and only the private port answers it.
  const publicServesInternal = config.internalPort === undefined;

  const makeHttpHandler =
    (serveInternal: boolean) =>
    (req: IncomingMessage, res: ServerResponse): void => {
      const path = (req.url ?? "").split("?")[0] ?? "";
      const internalMatch =
        req.method === "POST" ? INTERNAL_PATH.exec(path) : null;
      if (internalMatch !== null) {
        if (!serveInternal) {
          // /internal lives on the private INTERNAL_PORT listener, not this public one.
          sendJson(res, 404, { error: "NOT_FOUND" });
          return;
        }
        void handleInternalRequest(req, res, internalMatch[1]!, {
          registry,
          pool: config.pool,
          internalBearer: config.internalBearer,
          abandonWaitMs: config.abandonWaitMs ?? ABANDON_WAIT_MS,
        }).catch(() => sendJson(res, 500, { error: "INTERNAL" }));
        return;
      }
      const registeredMatch =
        req.method === "POST" ? INTERNAL_LA_REGISTERED_PATH.exec(path) : null;
      if (registeredMatch !== null) {
        if (!serveInternal) {
          sendJson(res, 404, { error: "NOT_FOUND" });
          return;
        }
        void handleLiveActivityRegistered(req, res, registeredMatch[1]!, {
          registry,
          internalBearer: config.internalBearer,
          pushEmitter: config.pushEmitter,
        }).catch(() => sendJson(res, 500, { error: "INTERNAL" }));
        return;
      }
      if (req.method === "POST" && path === INTERNAL_PRESENCE_PATH) {
        if (!serveInternal) {
          sendJson(res, 404, { error: "NOT_FOUND" });
          return;
        }
        void handlePresence(req, res, {
          registry,
          internalBearer: config.internalBearer,
        }).catch(() => sendJson(res, 500, { error: "INTERNAL" }));
        return;
      }
      if (req.method === "POST" && path === INTERNAL_SWEEP_HANDS_PATH) {
        if (!serveInternal) {
          sendJson(res, 404, { error: "NOT_FOUND" });
          return;
        }
        // It says that an account has gone and not whose: the sweep finds that out from the rows.
        void readAuthorized(req, res, config.internalBearer)
          .then((allowed) => {
            if (allowed === null) return;
            sweepHands();
            sendJson(res, 200, { ok: true });
          })
          .catch(() => sendJson(res, 500, { error: "INTERNAL" }));
        return;
      }
      const askedMatch =
        req.method === "POST" ? INTERNAL_ASKED_PATH.exec(path) : null;
      if (askedMatch !== null) {
        if (!serveInternal) {
          sendJson(res, 404, { error: "NOT_FOUND" });
          return;
        }
        void handleAsked(req, res, askedMatch[1]!, {
          registry,
          internalBearer: config.internalBearer,
          phones: config.phones,
        }).catch(() => sendJson(res, 500, { error: "INTERNAL" }));
        return;
      }
      if (req.method === "POST" && path === INTERNAL_PUSH_PATH) {
        if (!serveInternal) {
          sendJson(res, 404, { error: "NOT_FOUND" });
          return;
        }
        void handleInvitationPush(req, res, {
          internalBearer: config.internalBearer,
          phones: config.phones,
        }).catch(() => sendJson(res, 500, { error: "INTERNAL" }));
        return;
      }
      // Everything else is the health probe (DESIGN.md §6; dev-stack waits on `/`).
      res.writeHead(200, { "content-type": "text/plain" });
      res.end("ok");
    };

  const httpServer = createServer(makeHttpHandler(publicServesInternal));
  // A second listener for /internal, private-network only (no WS upgrade). Null unless
  // INTERNAL_PORT is set, so the local/test single-port shape is untouched.
  const internalHttpServer =
    config.internalPort !== undefined
      ? createServer(makeHttpHandler(true))
      : null;

  // permessage-deflate negotiated, but only snapshot frames pass `compress: true`
  // (see `send` below). No standing per-connection zlib context (SP4).
  const wss = new WebSocketServer({
    noServer: true,
    perMessageDeflate: {
      threshold: 1024,
      serverNoContextTakeover: true,
      clientNoContextTakeover: true,
      zlibDeflateOptions: { level: 6 },
    },
  });

  httpServer.on(
    "upgrade",
    (request: IncomingMessage, socket: Duplex, head: Buffer) => {
      if (draining) {
        socket.write("HTTP/1.1 503 Service Unavailable\r\n\r\n");
        socket.destroy();
        return;
      }
      const gameId = parseGameId(request.url);
      if (gameId === null) {
        socket.write("HTTP/1.1 404 Not Found\r\n\r\n");
        socket.destroy();
        return;
      }
      const ipKey = clientIpKey(request.headers);
      wss.handleUpgrade(request, socket, head, (ws) => {
        handleConnection(ws, gameId, {
          authPort: config.authPort,
          pool: config.pool,
          registry,
          now,
          ipKey,
          grace,
          seatGuard,
          scheduleGraceCheck,
          isDraining: () => draining,
          seatRereadIntervalMs:
            config.seatRereadIntervalMs ?? SEAT_REREAD_INTERVAL_MS,
          livenessTimeoutMs: config.livenessTimeoutMs ?? LIVENESS_TIMEOUT_MS,
          ...(config.pushEmitter !== undefined
            ? { pushEmitter: config.pushEmitter }
            : {}),
          ...(config.analytics !== undefined
            ? { analytics: config.analytics }
            : {}),
        });
      });
    },
  );

  async function abandonGames(): Promise<void> {
    registry.stopTaking();
    await within(ABANDON_GAMES_WAIT_MS, holds.end());
  }

  async function drain(): Promise<StopReport> {
    const waits = config.stopWaitsMs ?? STOP_WAITS_MS;
    draining = true;
    registry.stopTaking();
    clearInterval(sweepTimer);
    clearInterval(handTimer);
    clearGraceTimers();
    // Stop the listeners from accepting new sockets; existing ones stay up for the flush.
    httpServer.close();
    internalHttpServer?.close();

    // Every room's letters first, and each game given back as its room is down.
    const actors = await registry.liveActors();
    let saved = 0;
    let givenBack = 0;
    let isTimeUp = false;
    const save = async (actor: GameActor): Promise<void> => {
      try {
        await actor.retire();
        saved += 1;
      } catch (error) {
        // One actor's flush fault must not abort draining the rest. Logged, because letters are lost
        // here, and because a deploy is when another process can have saved the game (INV-7).
        console.error(`drain flush fault for game ${actor.gameId}:`, error);
      }
      if (await actor.giveBack()) givenBack += 1;
    };
    await within(
      waits.rooms,
      severalAtOnce(actors, SAVES_AT_ONCE, save, () => !isTimeUp),
    );
    isTimeUp = true;
    const report = { saved, failed: actors.length - saved, givenBack };

    // Now what may be lost: the reactions, the stays of everyone whose socket is not closed yet (D41), and
    // the goodbye of an app that is asleep, which would be waited for as long as the whole stop may take.
    for (const client of wss.clients)
      client.close(COME_BACK_CLOSE_CODE, "server shutdown");
    await within(
      waits.rest,
      Promise.all([
        ...actors.flatMap((actor) => [
          actor.drainReactions(),
          actor.endStays(),
        ]),
        new Promise<void>((resolve) => wss.close(() => resolve())),
        holds.end(),
      ]),
    );
    for (const client of wss.clients) client.terminate();
    return report;
  }

  // Bind the private internal listener (if any) before resolving, so a caller that reads
  // back the server can immediately reach both ports.
  const listenInternal = (): Promise<void> =>
    new Promise<void>((resolve) => {
      if (internalHttpServer === null) {
        resolve();
        return;
      }
      internalHttpServer.listen(config.internalPort!, host, () => resolve());
    });

  return new Promise<SessionServer>((resolve) => {
    httpServer.listen(config.port ?? 0, host, () => {
      const port = (httpServer.address() as AddressInfo).port;
      void listenInternal().then(() => {
        resolve({
          port,
          url: `ws://${host}:${port}`,
          drain,
          abandonGames,
          close: async () => {
            clearInterval(sweepTimer);
            clearInterval(handTimer);
            clearGraceTimers();
            await abandonGames();
            return closeServer(httpServer, wss, internalHttpServer);
          },
          liveActorCount: () => registry.liveActorCount(),
        });
      });
    });
  });
}

interface ConnectionDeps {
  readonly authPort: AuthPort;
  readonly pool: Pool;
  readonly registry: ActorRegistry;
  readonly now: () => Date;
  /** The upgrade request's client IP key (party/client-ip.ts clientIpKey), for the seat limits. */
  readonly ipKey: string;
  readonly grace: IdleGrace;
  readonly seatGuard: SeatHandshakeGuard;
  /** Re-arm the game's idle-grace timer after its moment moved. */
  readonly scheduleGraceCheck: (gameId: string) => void;
  /** Whether the server has begun to stop. */
  readonly isDraining: () => boolean;
  readonly seatRereadIntervalMs: number;
  readonly livenessTimeoutMs: number;
  /** Fed at the presence sites (connect/disconnect) when configured; absent means inert. */
  readonly pushEmitter?: ActivityPushEmitter;
  /** Fed at the join seam (first live socket) when configured; absent means no capture. */
  readonly analytics?: Analytics;
}

function handleConnection(
  ws: WebSocket,
  gameId: string,
  deps: ConnectionDeps,
): void {
  // One serial queue per socket: the handshake settles before any later frame is handled.
  const frames = new Mailbox();
  let live = false;
  let actor: GameActor | null = null;
  let connection: Connection | null = null;
  // A member socket counts toward the room's idle grace from its handshake to its close.
  let memberCounted = false;
  // A screen seat's socket (PROTOCOL.md §12b), set by its handshake; null for a member.
  let seat: SeatSocket | null = null;
  // Observability (Track D): the socket's open wall-clock, for the close-line age, and whether
  // this close is a liveness reap rather than a client-initiated or transport drop. Counts and
  // flags only, never frame contents (INV-6).
  const openedAtMs = Date.now();
  let livenessFired = false;

  const send = (frame: ServerMessage | SeatServerMessage): void => {
    if (ws.readyState === ws.OPEN) {
      // Compress snapshot frames only (SP4); the keystroke stream stays uncompressed.
      ws.send(encode(frame), { compress: isSnapshotFrame(frame) });
    }
  };

  // Liveness (PROTOCOL.md §9): the timer lives on the socket, so it cannot leak across actor
  // passivation. Armed now (a socket that never sends `hello` is reaped too), reset on every
  // inbound frame, cleared on close. On expiry the socket is terminated, and its `close` runs
  // the disconnect broadcast, exactly as a real drop would.
  let livenessTimer: ReturnType<typeof setTimeout> | null = null;
  const clearLiveness = (): void => {
    if (livenessTimer !== null) {
      clearTimeout(livenessTimer);
      livenessTimer = null;
    }
  };
  const resetLiveness = (): void => {
    clearLiveness();
    livenessTimer = setTimeout(() => {
      // The liveness timer, not the client, is closing this socket. Mark it so the close line
      // reports a reap, and log a distinct line so a reap is greppable apart from a client or
      // transport close (Track D).
      livenessFired = true;
      console.info(`session: liveness reap game=${gameId} ${who()}`);
      ws.terminate();
    }, deps.livenessTimeoutMs);
    livenessTimer.unref?.();
  };
  resetLiveness();

  // Per-socket cursor rate limit (PROTOCOL.md §9): a sliding 1 s window capped at 10 relays.
  const cursorSentAt: number[] = [];
  const allowCursor = (nowMs: number): boolean => {
    while (
      cursorSentAt.length > 0 &&
      nowMs - cursorSentAt[0]! >= CURSOR_WINDOW_MS
    ) {
      cursorSentAt.shift();
    }
    if (cursorSentAt.length >= CURSOR_MAX_PER_SECOND) return false;
    cursorSentAt.push(nowMs);
    return true;
  };

  // Per-socket reaction rate limit (PROTOCOL.md §9): the same sliding 1 s window as the cursor
  // limit, capped at 5 relays, but a separate budget, so one presence family never consumes the
  // other's.
  const reactionSentAt: number[] = [];
  const allowReaction = (nowMs: number): boolean => {
    while (
      reactionSentAt.length > 0 &&
      nowMs - reactionSentAt[0]! >= CURSOR_WINDOW_MS
    ) {
      reactionSentAt.shift();
    }
    if (reactionSentAt.length >= REACTION_MAX_PER_SECOND) return false;
    reactionSentAt.push(nowMs);
    return true;
  };

  // Per-socket room playback limits (PROTOCOL.md §9a): scrubs at most 4/s, and press, release and
  // cue sharing a separate 10/s, so a burst of scrubs never starves the release. In front of the
  // step, like the cursor and reaction caps.
  const playbackLimiter = new PlaybackRateLimiter();
  // Whether this socket's member may drive the room: a member when the game completed, the
  // keystrokes gate. Made on the socket's first movePlayback, read by the actor once the game is
  // completed, and kept for the socket's life.
  let mayDrive: (() => Promise<boolean>) | null = null;
  // Per-socket screen options limit (PROTOCOL.md §9b): at most 10 a second, in front of the step.
  const screenOptionsLimiter = new ScreenOptionsRateLimiter();

  /** Who this socket is, for a log line: ids only, never a token or a frame's contents. */
  const who = (): string =>
    seat !== null
      ? `seat=${seat.conn.seatId}`
      : `user=${connection?.userId ?? "pre-handshake"}`;

  /**
   * Send this socket to the next server if this one has begun to stop. Asked in the same turn as the
   * attach: rooms are saved once as the server stops, so a letter taken by one that is joined later
   * would be lost (INV-5).
   */
  const sentOn = (): boolean => {
    if (!deps.isDraining()) return false;
    ws.close(COME_BACK_CLOSE_CODE, "server shutdown");
    return true;
  };

  ws.on("message", (data: RawData) => {
    // Any inbound frame resets liveness (PROTOCOL.md §9), heartbeat included, before routing.
    resetLiveness();
    // And says that its person is here (D41).
    if (actor !== null && connection !== null) actor.heard(connection);
    void frames
      .post(async () => {
        const raw = parseJson(data);
        if (!live) {
          await runHandshake(decodeRaw(raw));
        } else if (seat !== null) {
          await seat.handleFrame(raw);
        } else {
          await handleLiveFrame(decodeRaw(raw));
        }
      })
      .catch((error: unknown) => {
        // A game that another process has kept for too long: they come back and ask again.
        if (error instanceof HeldElsewhereError)
          ws.close(COME_BACK_CLOSE_CODE, "room held elsewhere");
        // Any other handler fault must not take down the socket; drop and keep serving.
      });
  });

  ws.on("close", (code: number) => {
    clearLiveness();
    const socketAgeMs = Date.now() - openedAtMs;
    if (seat !== null) {
      // A seat's socket never causes playerDisconnected (PROTOCOL.md §9, §12b).
      seat.closed();
      console.info(
        `session: socket closed game=${gameId} ${who()} code=${code} ` +
          `socketAgeMs=${socketAgeMs} livenessFired=${livenessFired}`,
      );
      return;
    }
    if (memberCounted) {
      // The room's idle grace runs from its last member connection leaving (PROTOCOL.md §12b).
      // Seats connected now are closed when it runs out; a seat that connects later meets it at
      // its handshake.
      deps.grace.memberClosed(gameId, deps.now().getTime());
      if (actor !== null && actor.seatConnections().length > 0) {
        deps.scheduleGraceCheck(gameId);
      }
    }
    let wasLast = false;
    if (actor !== null && connection !== null) {
      // A close that arrived was sent by somebody who was here until then. 1006 is the lack of one: the
      // connection dropped, or was let go as silent, and they were last here when last heard (D41).
      if (code !== 1006) actor.heard(connection);
      // If this was the user's last live socket, tell the rest they went away (PROTOCOL.md §9).
      wasLast = actor.removeConnection(connection);
      if (wasLast) {
        actor.broadcastExcept(connection, {
          type: "playerDisconnected",
          userId: connection.userId,
        });
        // A cluster member went away: refresh the island's away-dimming (PROTOCOL.md "Live
        // Activity push"). Fire-and-forget, after the WS broadcast; the policy dedupes a
        // non-cluster (spectator) change, so this is safe on every last-socket transition.
        deps.pushEmitter?.onPresence(gameId, actor.boardFacts());
      }
    }
    // One structured close line (Track D): the disconnect investigation was blind because no
    // socket close was logged. Ids, the close code, the socket age, the reap flag, and the
    // last-socket flag only, never frame contents or cell values (INV-6).
    console.info(
      `session: socket closed game=${gameId} user=${connection?.userId ?? "pre-handshake"} ` +
        `code=${code} socketAgeMs=${socketAgeMs} livenessFired=${livenessFired} wasLast=${wasLast}`,
    );
    // socket_closed, beside the room_joined capture: the disconnect half of presence, keyed on
    // the same userId. Pre-handshake sockets have no identity, so they are skipped. Flat scalars,
    // ids and counts only (INV-6).
    if (connection !== null) {
      deps.analytics?.capture({
        distinctId: connection.userId,
        event: "socket_closed",
        properties: {
          roomId: gameId,
          closeCode: code,
          socketAgeMs,
          wasLast,
          livenessFired,
        },
      });
    }
  });
  ws.on("error", () => {
    // Transport errors surface as a close; nothing else to do in this slice.
  });

  async function runHandshake(decoded: Decoded<ClientMessage>): Promise<void> {
    const first = readHello(decoded);
    if (first.kind === "fail") {
      send(first.error);
      ws.close(1008, first.error.code);
      return;
    }
    if (first.kind === "seat") {
      await runSeatHandshake(first.hello);
      return;
    }
    // The attach can race a passivation eviction (DESIGN.md §6): a handshake that resolved
    // its actor just before the registry dropped it is refused by the evicted mark and must
    // re-resolve, which hydrates a fresh actor from the flushed row. One retry is the
    // expected worst case; the bound is paranoia, never hit in practice.
    let conn: Connection | null = null;
    let attachedActor: GameActor | null = null;
    let firstForUser = false;
    for (let attempt = 0; attempt < 3 && attachedActor === null; attempt++) {
      const result = await performHandshake(deps, gameId, first.hello);
      if (!result.ok) {
        send(result.error);
        ws.close(1008, result.error.code);
        return;
      }
      // Gone while the handshake read: their close has already been handled, so a connection attached now
      // would never be taken off again, and its person would read as here for as long as the actor lives.
      if (ws.readyState !== ws.OPEN || sentOn()) return;
      conn = {
        userId: result.userId,
        role: result.role,
        send,
        close: (code, reason) => ws.close(code, reason),
      };
      const attach = result.actor.addConnection(
        conn,
        first.hello.utcOffsetMinutes ?? null,
      );
      if (attach.attached) {
        attachedActor = result.actor;
        firstForUser = attach.firstForUser;
      }
    }
    if (attachedActor === null || conn === null) {
      // Three evictions in one handshake: give up transiently; the client reconnects.
      ws.close(1013, "TRY_AGAIN_LATER");
      return;
    }
    actor = attachedActor;
    connection = conn;
    live = true;
    // A member is connected: the room's idle grace stops (PROTOCOL.md §12b).
    memberCounted = true;
    deps.grace.memberOpened(gameId);
    // The connecting socket gets the full participant list in its own welcome, so it is excluded
    // from the connect notice. Only the user's FIRST live socket announces (PROTOCOL.md §6, §9).
    send(await buildWelcome(deps.pool, gameId, attachedActor, conn));
    if (firstForUser) {
      const notice = await buildPlayerConnected(deps.pool, gameId, conn);
      attachedActor.broadcastExcept(conn, notice);
      const facts = attachedActor.boardFacts();
      // A cluster member arrived: refresh the island (a member who joined after the activity
      // started still appears; PROTOCOL.md "Live Activity push"). Fire-and-forget, after the WS
      // broadcast. The policy dedupes a spectator (non-cluster) connect.
      deps.pushEmitter?.onPresence(gameId, facts);
      // room_joined, beside the same presence seam: the member's first live socket, after the
      // handshake verified membership against Postgres (INV-8), is the session's authoritative
      // "member entered the room" moment (the membership INSERT itself is API-owned, INV-7).
      // A reconnect after a full disconnect fires again, same as the playerConnected notice.
      // Counts and ids only (INV-6).
      deps.analytics?.capture({
        distinctId: conn.userId,
        event: "room_joined",
        properties: {
          roomId: gameId,
          filled: facts.filled,
          total: facts.total,
        },
      });
    }
  }

  async function handleLiveFrame(
    decoded: Decoded<ClientMessage>,
  ): Promise<void> {
    // Anything but a heartbeat, which an app sends with nobody near it (PROTOCOL.md §12h).
    if (
      actor !== null &&
      connection !== null &&
      !(decoded.ok && decoded.value.type === "heartbeat")
    )
      actor.acted(connection);
    if (!decoded.ok) {
      // UNKNOWN_TYPE for an unknown type, INVALID_VALUE with the commandId for a non-boolean
      // pencil (D33), nothing for a malformed frame (§11 has no code for it).
      const reply = decodeFailureReply(decoded.error);
      if (reply !== null) send(reply);
      return;
    }
    const message = decoded.value;
    switch (message.type) {
      // The vote proposal (checkPuzzle) and ballot (castCheckVote) ride the same mutation path as
      // the cell commands (PROTOCOL.md §5, §10; D32): the actor's mailbox serializes them, its role
      // gate rejects spectators (ROLE_FORBIDDEN), and the engine's vote driver maps a bad moment to
      // the §11 codes (GAME_NOT_ONGOING, GRID_NOT_FULL, VOTE_PENDING, NO_VOTE_OPEN, NOT_ELECTOR,
      // ALREADY_VOTED), each a non-fatal error carrying the offending commandId.
      case "placeLetter":
      case "clearCell":
      case "checkPuzzle":
      case "castCheckVote":
        if (actor !== null && connection !== null) {
          // submit -> mailbox.post propagates a rejection: handleMutation awaits the write-behind
          // flush (afterMutationFlush/completeGame), which rejects on any Postgres fault. Without
          // this catch the rejection is unhandled and Node exits by default, killing every other
          // game on the process. Catch it here, as actor.ts does for the timed flush: after a fault
          // the actor and socket stay alive and the buffer is retained (a refusal ends the actor,
          // INV-7), and either is logged with ids only, never cell values (INV-6).
          actor.submit(connection, message).catch((error: unknown) => {
            console.error(
              `submit fault for game ${gameId} (${message.type} ${message.commandId}):`,
              error,
            );
          });
        }
        return;
      case "requestSync":
        // Full-snapshot resync (PROTOCOL.md §7): reply `sync` with the current board.
        if (actor !== null) {
          const board = await buildBoardPayload(deps.pool, gameId, actor);
          send({ type: "sync", board });
        }
        return;
      case "moveCursor":
        // Relay the cursor to the other connections, rate-capped at 10/s, and record it so the
        // next snapshot carries the current view (PROTOCOL.md §4, §9). A cursor whose cell is out
        // of range or a black square is dropped silently (best-effort; PROTOCOL.md §9 defines no
        // cursor error), mirroring the reducer's INVALID_CELL rule for a mutation. Role is not
        // gated here: any participant may send moveCursor (PROTOCOL.md §5), and spectator cursors
        // are suppressed client-side by default, not by the server (DESIGN.md §8).
        if (
          actor !== null &&
          connection !== null &&
          actor.isCursorTarget(message.cell) &&
          allowCursor(Date.now())
        ) {
          actor.setCursor(connection.userId, message.cell, message.direction);
          actor.broadcastExcept(connection, {
            type: "cursor",
            userId: connection.userId,
            cell: message.cell,
            direction: message.direction,
          });
        }
        return;
      case "react":
        // Relay the reaction to the other connections, rate-capped at 5 frames a second, and offer
        // it to the game's reaction log for the replay (PROTOCOL.md §9, D34); a reaction still never
        // enters a snapshot (there is no board.reactions). The send gate (isSendableReaction, D25):
        // `emoji` must be exactly one RGI emoji grapheme, `cell` a valid target (in range, not a
        // black square, the same isCursorTarget rule), and `count` absent or 1 to 20
        // (reactionRelay); any violation, or over-rate, is dropped silently, the same best-effort
        // posture as moveCursor (§9 defines no reaction error). Role is not gated: any participant,
        // spectators included, may react (§5), and it is legal in any game status, so no
        // GAME_NOT_ONGOING gate touches it (§9). Every check precedes allowReaction, so only a
        // valid react spends the rate budget, exactly as the cursor relay guards allowCursor. The
        // actor relays and records; the window, the playback exclusion and the caps are its.
        if (
          actor !== null &&
          connection !== null &&
          isSendableReaction(message.emoji) &&
          actor.isCursorTarget(message.cell) &&
          reactionRelay(connection.userId, message) !== null &&
          allowReaction(Date.now())
        ) {
          actor.react(connection, message);
        }
        return;
      case "flare":
        // A call to the room to come and look (PROTOCOL.md §9): posted to the actor's mailbox, which runs the
        // step (an ongoing game, a host or solver, a playable square, one per user per 5 s) and
        // fans the notice out to every other connection and every seat. Presence family: no seq,
        // no write, no cursor moved, and every drop is silent. Not awaited, like setScreenOptions.
        if (actor !== null && connection !== null) {
          actor.flare(connection, message).catch((error: unknown) => {
            console.error(`flare fault for game ${gameId}:`, error);
          });
        }
        return;
      case "movePlayback":
        // Room playback (PROTOCOL.md §9a): rate-capped per socket, then posted to the actor's
        // mailbox, which runs the step behind any gameCompleted. Presence family: no seq, no
        // write, no requestSync, and every drop is silent. Not awaited, like a mutation: the
        // mailbox keeps this socket's order. A fault (the drive read failing) drops the command.
        if (
          actor !== null &&
          connection !== null &&
          playbackLimiter.allow(message.via, Date.now())
        ) {
          const { userId } = connection;
          mayDrive ??= cacheDriveGate(() =>
            loadMayDrive(deps.pool, gameId, userId),
          );
          actor
            .movePlayback(connection, message, mayDrive)
            .catch((error: unknown) => {
              console.error(
                `playback fault for game ${gameId} (${message.via}):`,
                error,
              );
            });
        }
        return;
      case "setScreenOptions":
        // The TV's switches (PROTOCOL.md §9b): any member, rate-capped per socket, then posted to
        // the actor's mailbox, which runs the step and fans the notice out to every connection and
        // seat. Presence family: no seq, no write, and every drop is silent.
        if (
          actor !== null &&
          connection !== null &&
          screenOptionsLimiter.allow(Date.now())
        ) {
          actor
            .setScreenOptions(connection, message)
            .catch((error: unknown) => {
              console.error(`screen options fault for game ${gameId}:`, error);
            });
        }
        return;
      case "heartbeat":
        // Liveness already reset for every inbound frame (above); heartbeat carries no other
        // action. It is no longer ignored: it is precisely what keeps an idle client alive (§9).
        return;
      case "hello":
        return; // a second hello after handshake is unexpected; ignore
    }
  }

  /**
   * The seat path of the handshake (PROTOCOL.md §2, §12b): the limits first (1013, no error frame),
   * then the seat check order, every step a database read, then the idle grace (1013, no error
   * frame). Only a seat that passes all of them hydrates the actor and is admitted.
   */
  async function runSeatHandshake(hello: SeatHelloMessage): Promise<void> {
    const refuse = (error: ErrorMessage): void => {
      send(error);
      ws.close(1008, error.code);
    };
    const nowMs = deps.now().getTime();
    const tokenHash = SEAT_TOKEN_PATTERN.test(hello.seat)
      ? seatTokenHash(hello.seat)
      : null;
    if (!deps.seatGuard.allow(deps.ipKey, tokenHash, nowMs)) {
      ws.close(SEAT_IDLE_CLOSE_CODE, "TRY_AGAIN_LATER");
      return;
    }
    const outcome = await performSeatHandshake(
      {
        findSeat: (hash) => loadSeatByTokenHash(deps.pool, hash),
        gameExists: (id) => gameExists(deps.pool, id),
      },
      gameId,
      hello,
      nowMs,
    );
    if ("close" in outcome) {
      if (outcome.close.code === "UNAUTHORIZED") {
        deps.seatGuard.refusedUnauthorized(deps.ipKey, nowMs);
      }
      refuse(outcome.close);
      return;
    }
    if (deps.grace.spent(gameId, nowMs)) {
      ws.close(SEAT_IDLE_CLOSE_CODE, "TRY_AGAIN_LATER");
      return;
    }
    const socket = new SeatSocket(
      ws,
      gameId,
      outcome.seat.seatId,
      outcome.tokenHash,
      outcome.seat,
      send,
      deps,
    );
    let attached: GameActor | null = null;
    for (let attempt = 0; attempt < 3 && attached === null; attempt++) {
      const resolved = await deps.registry.getOrHydrate(gameId);
      if (resolved === null) {
        refuse(errorFrame("GAME_NOT_FOUND", "no game with that id"));
        return;
      }
      // The game may have been waited for, so the seat is checked again as it is now.
      const verdict = seatVerdict(
        await loadSeatById(deps.pool, outcome.seat.seatId),
        deps.now().getTime(),
        outcome.tokenHash,
      );
      if ("close" in verdict) {
        const { code } = verdict.close;
        refuse(errorFrame(code, closeMessage(code)));
        return;
      }
      if (sentOn()) return;
      if (resolved.addSeat(socket.conn, verdict.live.entitled)) {
        attached = resolved;
      }
    }
    if (attached === null) {
      ws.close(1013, "TRY_AGAIN_LATER");
      return;
    }
    if (ws.readyState !== ws.OPEN) {
      // The TV went away while the handshake read: leave nothing attached behind it.
      attached.removeSeat(socket.conn);
      return;
    }
    actor = attached;
    seat = socket;
    live = true;
    deps.grace.seatAdmitted(gameId, nowMs);
    deps.scheduleGraceCheck(gameId);
    await socket.admitted(attached, outcome.admit.self.seatId);
  }
}

/**
 * One screen seat socket (PROTOCOL.md §12b) after its handshake: what it is sent, the gate on what
 * it sends, its re-read every 30 s and on every hint, and its expiry timer. It sees nothing before
 * its own `welcome`, whose board already holds everything that came before.
 */
class SeatSocket {
  readonly conn: SeatConnection;
  private actor: GameActor | null = null;
  private welcomed = false;
  /** The socket has closed; nothing more is armed for it. */
  private isClosed = false;
  /** Set by a re-read or the expiry timer; the gate closes every later frame. */
  private ended: "revoked" | "expired" | null = null;
  private expiresAtMs: number;
  private expiryTimer: ReturnType<typeof setTimeout> | null = null;
  private rereadTimer: ReturnType<typeof setInterval> | null = null;
  private readonly playbackLimiter = new PlaybackRateLimiter();
  private readonly syncLimiter = new SeatSyncLimiter();

  constructor(
    private readonly ws: WebSocket,
    private readonly gameId: string,
    seatId: string,
    private readonly tokenHash: string,
    facts: SeatFacts,
    private readonly sendRaw: (
      frame: ServerMessage | SeatServerMessage,
    ) => void,
    private readonly deps: ConnectionDeps,
  ) {
    this.expiresAtMs = facts.expiresAtMs;
    this.conn = {
      seatId,
      socketId: randomUUID(),
      send: (frame) => {
        if (!this.welcomed) return;
        this.sendRaw(frame);
        // Completion may entitle the seat: read the row again (PROTOCOL.md §12b). The terminal
        // state is flushed before it is broadcast.
        if (frame.type === "gameCompleted") {
          void this.reread();
        }
      },
      close: (code, reason) => this.ws.close(code, reason),
      reread: () => this.reread(),
    };
  }

  /** Send the seat's welcome, then start its expiry timer and its re-read. */
  async admitted(actor: GameActor, seatId: string): Promise<void> {
    this.actor = actor;
    const room = await loadMembers(this.deps.pool, this.gameId);
    if (this.isClosed) return;
    this.sendRaw({
      type: "welcome",
      protocolVersion: PROTOCOL_VERSION,
      self: { kind: "screen", seatId },
      board: boardFromMembers(room, actor),
    });
    this.welcomed = true;
    this.armExpiry();
    this.rereadTimer = setInterval(() => {
      void this.reread();
    }, this.deps.seatRereadIntervalMs);
    this.rereadTimer.unref?.();
  }

  /** The socket closed: stop the timers and leave the room's screens count. */
  closed(): void {
    this.isClosed = true;
    if (this.expiryTimer !== null) clearTimeout(this.expiryTimer);
    if (this.rereadTimer !== null) clearInterval(this.rereadTimer);
    this.actor?.removeSeat(this.conn);
  }

  /**
   * Gate one frame (PROTOCOL.md §12b, the table) and handle what passes: a heartbeat (liveness is
   * already reset), a requestSync at most once a second, and an entitled seat's cue under the
   * per-socket playback limit. A frame with no string `type` is section 11's drop.
   */
  async handleFrame(raw: unknown): Promise<void> {
    if (
      typeof raw !== "object" ||
      raw === null ||
      typeof (raw as { type?: unknown }).type !== "string" ||
      this.actor === null
    ) {
      return;
    }
    const frame = raw as Record<string, unknown>;
    const nowMs = this.deps.now().getTime();
    if (this.ended === null && nowMs >= this.expiresAtMs)
      this.ended = "expired";
    const outcome = gateFrame(
      {
        kind: "seat",
        standing: this.ended ?? "live",
        entitled: this.actor.isSeatEntitled(this.conn.seatId),
      },
      frame,
    );
    if ("close" in outcome) {
      this.closeFatal(
        errorFrame(outcome.close.code, closeMessage(outcome.close.code)),
      );
      return;
    }
    if ("reply" in outcome) {
      const { code, commandId } = outcome.reply;
      this.sendRaw(
        errorFrame(
          code,
          "a screen cannot change the board",
          commandId === undefined ? {} : { commandId },
        ),
      );
      return;
    }
    if ("drop" in outcome) return;
    if (frame.type === "requestSync") {
      if (!this.syncLimiter.allow(Date.now())) return;
      const room = await loadMembers(this.deps.pool, this.gameId);
      this.sendRaw({
        type: "sync",
        board: boardFromMembers(room, this.actor),
      });
      return;
    }
    if (frame.type === "movePlayback") {
      const decoded = decodeClientMessage(frame);
      if (
        !decoded.ok ||
        decoded.value.type !== "movePlayback" ||
        !this.playbackLimiter.allow(decoded.value.via, Date.now())
      ) {
        return;
      }
      const via = decoded.value.via;
      this.actor
        .seatMovePlayback(this.conn, decoded.value)
        .catch((error: unknown) => {
          console.error(
            `playback fault for game ${this.gameId} (seat ${via}):`,
            error,
          );
        });
    }
    // heartbeat: liveness was reset on arrival; nothing else to do.
  }

  /**
   * Read the seat's row again and act on it (PROTOCOL.md §12b): close a revoked seat DENIED, an
   * expired one or one whose token was replaced UNAUTHORIZED, else refresh its expiry timer and
   * its play-log entitlement. A failed read changes nothing; the next one tries again.
   */
  async reread(): Promise<void> {
    if (this.ended !== null || this.isClosed || this.actor === null) return;
    let facts;
    try {
      facts = await loadSeatById(this.deps.pool, this.conn.seatId);
    } catch (error) {
      console.error(
        `seat re-read fault for game ${this.gameId} seat=${this.conn.seatId}:`,
        error instanceof Error ? error.message : error,
      );
      return;
    }
    if (this.ended !== null || this.isClosed) return;
    const verdict = seatVerdict(
      facts,
      this.deps.now().getTime(),
      this.tokenHash,
    );
    if ("close" in verdict) {
      this.ended = verdict.close.code === "DENIED" ? "revoked" : "expired";
      this.closeFatal(
        errorFrame(verdict.close.code, closeMessage(verdict.close.code)),
      );
      return;
    }
    this.expiresAtMs = verdict.live.expiresAtMs;
    this.armExpiry();
    if (this.actor.isSeatEntitled(this.conn.seatId) !== verdict.live.entitled) {
      this.actor.entitleSeat(this.conn.seatId, verdict.live.entitled);
    }
  }

  /** Close the seat at its expiry, 12 hours after pairing, by timer (PROTOCOL.md §12b). */
  private armExpiry(): void {
    if (this.expiryTimer !== null) clearTimeout(this.expiryTimer);
    const delay = Math.max(0, this.expiresAtMs - this.deps.now().getTime());
    // setTimeout holds at most 2^31 - 1 ms; a seat lives 12 hours, far inside it.
    this.expiryTimer = setTimeout(() => {
      this.expiryTimer = null;
      if (this.ended !== null) return;
      this.ended = "expired";
      this.closeFatal(errorFrame("UNAUTHORIZED", closeMessage("UNAUTHORIZED")));
    }, delay);
    this.expiryTimer.unref?.();
  }

  private closeFatal(error: ErrorMessage): void {
    this.sendRaw(error);
    this.ws.close(1008, error.code);
  }
}

/** The prose a seat's fatal close carries (PROTOCOL.md §11); the code is what a TV acts on. */
function closeMessage(code: string): string {
  return code === "DENIED"
    ? "this screen was disconnected"
    : "this screen's pairing has ended";
}

/** Build the §4 board payload with live participants, shared by `welcome` and `sync`. */
async function buildBoardPayload(
  pool: Pool,
  gameId: string,
  actor: GameActor,
): Promise<Board> {
  return boardFromMembers(await loadMembers(pool, gameId), actor);
}

/**
 * The §4 board payload from the room's members, synchronously, so a caller can send it with no
 * await between the actor's snapshot and the send.
 */
function boardFromMembers(
  { members, crewSlots }: RoomMembers,
  actor: GameActor,
): Board {
  const connected = actor.connectedUserIds();
  // Room-aware colors (D28), a crew's own given first (D37): assigned over the full member list,
  // deterministically, so every snapshot of this room agrees. The fallback is unreachable (the map
  // is built from `members`) but keeps the expression total.
  const colors = assignRoomColors(members, crewSlots);
  const participants: Participant[] = members.map((member) => ({
    userId: member.userId,
    displayName: member.displayName ?? Copy.common.someone,
    // Opaque, nullable, resolved API-side (PROTOCOL.md §4); the session only relays it.
    avatarUrl: member.avatarUrl,
    color: colors.get(member.userId) ?? colorForUser(member.userId),
    role: member.role,
    connected: connected.has(member.userId),
  }));
  return actor.snapshotBoard(participants);
}

/**
 * Build a `playerConnected` notice (PROTOCOL.md §6). Reuses the same `loadMembers` machinery as
 * `buildBoardPayload`, so the display name and avatar (the read grant is display_name and avatar),
 * color, and role match the participant list; the color is assigned over the same full member
 * list and crew's colours (D28, D37), so the notice and the §4 payload agree for one room. The
 * common.someone fallback applies to a null display name, a tombstoned user's included (DESIGN.md
 * §8). If the member row is somehow absent, fall back to the connection's handshake-verified role, a
 * null avatar, and the bare hash color so the notice is still well-formed.
 */
async function buildPlayerConnected(
  pool: Pool,
  gameId: string,
  conn: Connection,
): Promise<PlayerConnectedMessage> {
  return (
    (await personNow(pool, gameId, conn.userId)) ?? {
      type: "playerConnected",
      userId: conn.userId,
      displayName: Copy.common.someone,
      avatarUrl: null,
      color: colorForUser(conn.userId),
      role: conn.role,
    }
  );
}

/** The notice for a person as the room's rows have them now, or null for one with no seat in it. */
async function personNow(
  pool: Pool,
  gameId: string,
  userId: string,
): Promise<PlayerConnectedMessage | null> {
  const { members, crewSlots } = await loadMembers(pool, gameId);
  const member = members.find((m) => m.userId === userId);
  if (member === undefined) return null;
  return {
    type: "playerConnected",
    userId,
    displayName: member.displayName ?? Copy.common.someone,
    // Same opaque nullable field the participant carries (PROTOCOL.md §4, §6).
    avatarUrl: member.avatarUrl,
    color:
      assignRoomColors(members, crewSlots).get(userId) ?? colorForUser(userId),
    role: member.role,
  };
}

/** Build the `welcome` frame with a full board snapshot (PROTOCOL.md §2, §4). */
async function buildWelcome(
  pool: Pool,
  gameId: string,
  actor: GameActor,
  self: Connection,
): Promise<WelcomeMessage> {
  return {
    type: "welcome",
    protocolVersion: PROTOCOL_VERSION,
    self: { userId: self.userId, role: self.role },
    board: await buildBoardPayload(pool, gameId, actor),
  };
}

function parseGameId(url: string | undefined): string | null {
  if (url === undefined) return null;
  const path = url.split("?")[0] ?? "";
  const match = GAME_PATH.exec(path);
  return match?.[1] ?? null;
}

/** A frame that is not valid JSON. */
const NOT_JSON = Symbol("not JSON");

function parseJson(data: RawData): unknown {
  try {
    return JSON.parse(data.toString()) as unknown;
  } catch {
    return NOT_JSON;
  }
}

function decodeRaw(raw: unknown): Decoded<ClientMessage> {
  if (raw === NOT_JSON) {
    return {
      ok: false,
      error: { kind: "malformed", detail: "frame is not valid JSON" },
    };
  }
  return decodeClientMessage(raw);
}

interface InternalRequestDeps {
  readonly registry: ActorRegistry;
  readonly pool: Pool;
  readonly abandonWaitMs: number;
  /** Explicitly nullable (not optional) so the composition root may pass an unset value. */
  readonly internalBearer: string | undefined;
}

/** Write a small JSON body with a status; the internal endpoint's only response shape. */
function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}

/**
 * Constant-time bearer check (DESIGN.md §6). The secret arrives via injected config, never
 * hardcoded. A length-guarded `timingSafeEqual` avoids leaking the secret length through timing
 * and never throws on a mismatched length.
 */
function bearerOk(header: string | undefined, secret: string): boolean {
  if (header === undefined) return false;
  const match = /^Bearer (.+)$/.exec(header);
  if (match === null) return false;
  const provided = Buffer.from(match[1]!);
  const expected = Buffer.from(secret);
  return (
    provided.length === expected.length && timingSafeEqual(provided, expected)
  );
}

/** Read the request body to a string, rejecting once it exceeds the internal-body cap. */
function readInternalBody(
  req: IncomingMessage,
  maxBytes: number,
): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error("internal request body too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

/**
 * Check an internal request's bearer and read its JSON body. Null once this has answered instead: 503
 * with no bearer configured, so a misconfigured deploy fails closed, 401, 403 or 400.
 */
async function readAuthorized(
  req: IncomingMessage,
  res: ServerResponse,
  internalBearer: string | undefined,
  maxBytes = MAX_INTERNAL_BODY_BYTES,
): Promise<{ readonly body: unknown } | null> {
  if (internalBearer === undefined || internalBearer === "") {
    sendJson(res, 503, { error: "INTERNAL_ENDPOINT_DISABLED" });
    return null;
  }
  const header = req.headers["authorization"];
  if (header === undefined) {
    sendJson(res, 401, { error: "UNAUTHORIZED" });
    return null;
  }
  if (!bearerOk(header, internalBearer)) {
    sendJson(res, 403, { error: "FORBIDDEN" });
    return null;
  }
  try {
    return {
      body: JSON.parse(await readInternalBody(req, maxBytes)) as unknown,
    };
  } catch {
    sendJson(res, 400, { error: "VALIDATION" });
    return null;
  }
}

/**
 * Serve `POST /internal/games/{id}/membership-changed` (DESIGN.md §6). Bearer-authenticated;
 * the body is a hint the actor never trusts for authority (INV-8). The endpoint is disabled
 * (503) when no bearer is configured, so a misconfigured deploy fails closed rather than
 * serving it open.
 */
async function handleInternalRequest(
  req: IncomingMessage,
  res: ServerResponse,
  gameId: string,
  deps: InternalRequestDeps,
): Promise<void> {
  const parsed = await readAuthorized(req, res, deps.internalBearer);
  if (parsed === null) return;
  const body = parseMembershipChangedBody(parsed.body);
  if (body === null) {
    sendJson(res, 400, { error: "VALIDATION" });
    return;
  }

  await applyMembershipChange(
    {
      registry: deps.registry,
      pool: deps.pool,
      personNow: (id, userId) => personNow(deps.pool, id, userId),
      abandonWaitMs: deps.abandonWaitMs,
    },
    gameId,
    body,
  );
  sendJson(res, 200, { ok: true });
}

interface LiveActivityRegisteredDeps {
  readonly registry: ActorRegistry;
  /** Explicitly nullable (not optional) so the composition root may pass an unset value. */
  readonly internalBearer: string | undefined;
  /** Absent when the push channel is inert (no APNs env); then the welcome is a no-op. */
  readonly pushEmitter: ActivityPushEmitter | undefined;
}

/** Parse the welcome notice body: `{ userId }`, the registering member. Null if malformed. */
function parseLiveActivityRegisteredBody(
  raw: unknown,
): { userId: string } | null {
  if (typeof raw !== "object" || raw === null) return null;
  const userId = (raw as { userId?: unknown }).userId;
  if (typeof userId !== "string" || userId === "") return null;
  return { userId };
}

/**
 * Serve `POST /internal/games/{id}/live-activity-registered` (PROTOCOL.md 12a). Same bearer,
 * listener, and private-port routing as membership-changed. The API fires this after a successful
 * token upsert; the session hands the fresh island the current authoritative frame via the emitter's
 * onWelcome. Failure posture is log-and-drop from the API side, so this endpoint stays honest but
 * lenient: it acknowledges once authorized, then does the fire-and-forget welcome, so a slow APNs
 * or a since-deleted game never turns into a failed notice the API must retry.
 *
 * No-actor case (member backgrounded, everyone else offline, actor evicted): the registry reads the
 * current facts with a cheap SELECT-only hydration read (boardFactsFor) rather than resurrecting an
 * actor. A game that no longer exists yields null facts and the welcome is dropped. The emitter is
 * fed the same content-state it would send to the whole game, aimed at only this user's tokens.
 */
async function handleLiveActivityRegistered(
  req: IncomingMessage,
  res: ServerResponse,
  gameId: string,
  deps: LiveActivityRegisteredDeps,
): Promise<void> {
  const parsed = await readAuthorized(req, res, deps.internalBearer);
  if (parsed === null) return;
  const body = parseLiveActivityRegisteredBody(parsed.body);
  if (body === null) {
    sendJson(res, 400, { error: "VALIDATION" });
    return;
  }

  // Enqueue the welcome, then acknowledge. onWelcome is fire-and-forget by construction (it appends
  // to the emitter's own queue and returns at once), so the endpoint never waits on APNs, yet it
  // resolves the cheap facts read first so the ack honestly reflects that the welcome was handed off.
  // The API treats the whole notice as fire-and-forget anyway (log-and-drop), so a slow facts read
  // never blocks the 204. A since-deleted game yields null facts: drop the welcome, the cheapest
  // honest behavior. The read is guarded so a fault is logged and still acknowledged (the
  // registration stands and the debounce world works without the welcome).
  if (deps.pushEmitter !== undefined) {
    try {
      const facts = await deps.registry.boardFactsFor(gameId);
      if (facts !== null)
        deps.pushEmitter.onWelcome(gameId, body.userId, facts);
    } catch (error) {
      console.error(
        `live-activity welcome fault for game ${gameId}:`,
        error instanceof Error ? error.message : error,
      );
    }
  }
  sendJson(res, 200, { ok: true });
}

/**
 * Serve `POST /internal/games/presence` (DESIGN.md section 6, D37): `{gameIds}`, up to fifty, answered
 * `{here: {[gameId]: userId[]}}`, who has each room open now. Only rooms in memory are looked at. A
 * room that is not in memory has nobody in it, and asking never brings one back.
 */
async function handlePresence(
  req: IncomingMessage,
  res: ServerResponse,
  deps: Pick<InternalRequestDeps, "registry" | "internalBearer">,
): Promise<void> {
  const parsed = await readAuthorized(req, res, deps.internalBearer);
  if (parsed === null) return;
  const gameIds = parsePresenceBody(parsed.body);
  if (gameIds === null) {
    sendJson(res, 400, { error: "VALIDATION" });
    return;
  }
  sendJson(res, 200, { here: await whoIsHere(deps.registry, gameIds) });
}

/**
 * Serve `POST /internal/push/invitation` (DESIGN.md section 6, D39): one invitation in the API's words, to
 * the phones the API names, answered `{sent, failed, dead}`. The API does this after it has answered the
 * person who started, so it can wait for Apple and Google here.
 */
async function handleInvitationPush(
  req: IncomingMessage,
  res: ServerResponse,
  deps: Pick<InternalRequestDeps, "internalBearer"> & {
    readonly phones: PhoneSenders | undefined;
  },
): Promise<void> {
  const parsed = await readAuthorized(
    req,
    res,
    deps.internalBearer,
    MAX_PUSH_BODY_BYTES,
  );
  if (parsed === null) return;
  const push = readInvitationPush(parsed.body);
  if (push === null) {
    sendJson(res, 400, { error: "VALIDATION" });
    return;
  }
  sendJson(
    res,
    200,
    await sendInvitation(deps.phones ?? {}, push.invitation, push.devices),
  );
}

/**
 * Serve `POST /internal/games/{id}/asked` (DESIGN.md section 6, D45): one ask in the API's words, told to the
 * person asked in the room if they have it open, and sent to the phones the API names unless they are at one
 * of their connections, answered `{told, sent, failed, dead}`. The API does this after it has answered
 * whoever asked. Only a room in memory is looked at, and asking never brings one back.
 */
async function handleAsked(
  req: IncomingMessage,
  res: ServerResponse,
  gameId: string,
  deps: Pick<InternalRequestDeps, "registry" | "internalBearer"> & {
    readonly phones: PhoneSenders | undefined;
  },
): Promise<void> {
  const parsed = await readAuthorized(
    req,
    res,
    deps.internalBearer,
    MAX_PUSH_BODY_BYTES,
  );
  if (parsed === null) return;
  const asked = readAskToTell(gameId, parsed.body);
  if (asked === null) {
    sendJson(res, 400, { error: "VALIDATION" });
    return;
  }
  const actor = await deps.registry.getIfLive(gameId);
  sendJson(res, 200, await tellAsk(actor, deps.phones ?? {}, asked));
}

function closeServer(
  server: Server,
  wss: WebSocketServer,
  internalServer: Server | null,
): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    for (const client of wss.clients) client.terminate();
    internalServer?.close();
    wss.close(() => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });
}
