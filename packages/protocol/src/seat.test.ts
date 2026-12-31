// Holds vectors/party/seat.json to the screen seat types (PROTOCOL.md §12b). The gate, the
// handshake and the code reader are not here: they belong to the session and the API, and their
// readers run the cases. This file checks that every case speaks the shapes these types name,
// exactly, and that each group obeys the laws §12b states in one line, so a vector cannot drift
// from the types or contradict the section before the code exists.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ERROR_CODES } from "./errors";
import type { ErrorCode } from "./errors";
import {
  SCREEN_CODE_ALPHABET,
  SCREEN_CODE_LENGTH,
  SCREEN_CODE_PATTERN,
  SCREEN_CODE_TTL_MS,
  SCREEN_POLL_INTERVAL_MS,
  SEAT_AUTH_SCHEME,
  SEAT_EVICTED_CLOSE_CODE,
  SEAT_HELLO_MAX_PER_MINUTE,
  SEAT_REREAD_INTERVAL_MS,
  SEAT_SYNC_MAX_PER_SECOND,
  SCREEN_COLLECT_GRACE_MS,
  SEAT_IDLE_CLOSE_CODE,
  SEAT_IDLE_GRACE_MS,
  SEAT_IDLE_RETRY_MS,
  SEAT_SOCKETS_MAX,
  SEAT_TOKEN_PATTERN,
  SEAT_TTL_MS,
  SEATS_PER_GAME_MAX,
} from "./seat";
import type { ScreenSelf, ScreensNotice } from "./seat";
import type {
  GateConnection,
  GateErrorFrame,
  GateOutcome,
  SeatHandshakeResult,
  ScreensClose,
  ScreensEvent,
  SeatReadRequest,
  SeatReadResult,
  SeatReadWorld,
  SeatRow,
  SeatWorld,
} from "./seat-gate";

const here = dirname(fileURLToPath(import.meta.url));
const vectorPath = resolve(here, "../../../vectors/party/seat.json");

type Group = "gate" | "handshake" | "reads" | "screens" | "code";

interface SeatCase {
  readonly name: string;
  readonly intent: string;
  readonly given: Record<string, unknown>;
  readonly when: Record<string, unknown>;
  readonly then: Record<string, unknown>;
}

const cases = JSON.parse(readFileSync(vectorPath, "utf8")) as SeatCase[];

const keys = (x: unknown): string[] =>
  Object.keys(x as Record<string, unknown>).sort();

const sha256 = (s: string): string =>
  createHash("sha256").update(s, "utf8").digest("hex");

/** A case's group is named by its `when`: one key, or `gameId` and `hello` (§12b). */
function groupOf(c: SeatCase): Group {
  const k = keys(c.when).join(",");
  if (k === "frame") return "gate";
  if (k === "gameId,hello") return "handshake";
  if (k === "request") return "reads";
  if (k === "sockets") return "screens";
  if (k === "code") return "code";
  throw new Error(`unrecognised when: ${k}`);
}

function expectErrorFrame(x: unknown, fatal: boolean): GateErrorFrame {
  const f = x as GateErrorFrame;
  const expected = ["code", "fatal", "type"];
  if (f.commandId !== undefined) expected.push("commandId");
  expect(keys(f)).toEqual(expected.sort());
  expect(f.type).toBe("error");
  expect(f.fatal).toBe(fatal);
  expect(Object.keys(ERROR_CODES)).toContain(f.code);
  // A fatal code is fatal in the §11 table, and a non-fatal one is not.
  expect(ERROR_CODES[f.code].fatal).toBe(fatal);
  return f;
}

function expectConnection(x: unknown): asserts x is GateConnection {
  const c = x as GateConnection;
  if (c.kind === "member") {
    expect(keys(c)).toEqual(["kind", "role"]);
    expect(["host", "solver", "spectator"]).toContain(c.role);
  } else {
    expect(keys(c)).toEqual(["entitled", "kind", "standing"]);
    expect(c.kind).toBe("seat");
    expect(["live", "revoked", "expired"]).toContain(c.standing);
    expect(typeof c.entitled).toBe("boolean");
  }
}

function expectOutcome(x: unknown): asserts x is GateOutcome {
  const o = x as GateOutcome;
  expect(keys(o)).toHaveLength(1);
  if ("accept" in o) expect(o).toEqual({ accept: true });
  else if ("drop" in o) expect(o).toEqual({ drop: true });
  else if ("reply" in o) expectErrorFrame(o.reply, false);
  else if ("close" in o) expectErrorFrame(o.close, true);
  else throw new Error(`unknown outcome ${JSON.stringify(o)}`);
}

const MUTATIONS = ["placeLetter", "clearCell", "checkPuzzle", "castCheckVote"];

function checkGate(c: SeatCase): void {
  expect(keys(c.given)).toEqual(["connection"]);
  expect(keys(c.then)).toEqual(["outcome"]);
  const connection = c.given.connection;
  expectConnection(connection);
  const frame = c.when.frame as { type: unknown; commandId?: unknown };
  expect(typeof frame.type).toBe("string");
  const outcome = c.then.outcome;
  expectOutcome(outcome);

  // A non-fatal reply echoes the frame's commandId when it carried one (§11).
  if ("reply" in outcome) {
    if (typeof frame.commandId === "string") {
      expect(outcome.reply.commandId).toBe(frame.commandId);
    } else {
      expect(outcome.reply.commandId).toBeUndefined();
    }
  }

  // The laws of §12b, each in one line, checked apart from the case's own reasoning.
  if (connection.kind === "member") {
    // A member is never closed by the gate.
    expect("close" in outcome).toBe(false);
    return;
  }
  if (connection.standing === "revoked") {
    // A revoked seat is closed DENIED, whatever it sent.
    expect(outcome).toEqual({
      close: { type: "error", code: "DENIED", fatal: true },
    });
    return;
  }
  if (connection.standing === "expired") {
    // An expired seat is closed UNAUTHORIZED, whatever it sent.
    expect(outcome).toEqual({
      close: { type: "error", code: "UNAUTHORIZED", fatal: true },
    });
    return;
  }
  // A live seat passes exactly heartbeat, requestSync and, if it has the play-log entitlement,
  // a cue.
  const passes =
    frame.type === "heartbeat" ||
    frame.type === "requestSync" ||
    (connection.entitled &&
      frame.type === "movePlayback" &&
      (frame as { via?: unknown }).via === "cue");
  if (passes) expect(outcome).toEqual({ accept: true });
  else if (MUTATIONS.includes(frame.type as string)) {
    // Its mutations are ROLE_FORBIDDEN.
    expect("reply" in outcome && outcome.reply.code).toBe("ROLE_FORBIDDEN");
  } else {
    // Everything else it sends is dropped.
    expect(outcome).toEqual({ drop: true });
  }
}

// --- The world the handshake and the reads see (§12b) ---

function expectSeatRow(x: unknown): asserts x is SeatRow {
  const r = x as SeatRow;
  expect(keys(r)).toEqual([
    "createdAt",
    "expiresAt",
    "gameId",
    "pairedBy",
    "pairerJoinedAt",
    "revokedAt",
    "seatId",
    "tokenHash",
  ]);
  expect(r.tokenHash).toMatch(/^[0-9a-f]{64}$/);
  // A seat's own expiry is twelve hours after pairing (§12b).
  expect(Date.parse(r.expiresAt) - Date.parse(r.createdAt)).toBe(SEAT_TTL_MS);
  if (r.revokedAt !== null) {
    expect(Number.isNaN(Date.parse(r.revokedAt))).toBe(false);
  }
  // The pairer was a member when they redeemed the code.
  expect(Date.parse(r.pairerJoinedAt)).toBeLessThanOrEqual(
    Date.parse(r.createdAt),
  );
}

/** The handshake's world. The reads' world adds each game's `firstFillAt` and `inviteCode`. */
function expectWorld(
  given: Record<string, unknown>,
  gameKeys: readonly string[] = ["abandonedAt", "completedAt"],
): SeatWorld {
  expect(keys(given)).toEqual(["denylist", "games", "members", "now", "seats"]);
  const world = given as unknown as SeatWorld;
  expect(Number.isNaN(Date.parse(world.now))).toBe(false);
  for (const game of Object.values(world.games)) {
    expect(keys(game)).toEqual([...gameKeys]);
  }
  const hashes = new Set<string>();
  for (const row of world.seats) {
    expectSeatRow(row);
    expect(Object.keys(world.games)).toContain(row.gameId);
    hashes.add(row.tokenHash);
  }
  expect(hashes.size).toBe(world.seats.length);
  for (const m of world.members) expect(keys(m)).toEqual(["gameId", "userId"]);
  for (const d of world.denylist) {
    expect(keys(d)).toEqual(["gameId", "kickedAt", "userId"]);
    // A kicked user holds no membership.
    expect(
      world.members.some((m) => m.gameId === d.gameId && m.userId === d.userId),
    ).toBe(false);
  }
  return world;
}

// The oracle below is §12b written out a second time, apart from the cases, so every `then` is
// checked against the section and not only against the generator that wrote it.

/** The seat a token names, or null when it is malformed or names none. */
function seatFor(world: SeatWorld, token: unknown): SeatRow | null {
  if (typeof token !== "string" || !SEAT_TOKEN_PATTERN.test(token)) return null;
  return world.seats.find((r) => r.tokenHash === sha256(token)) ?? null;
}

/** A seat's one bound is its own `expiresAt`, that instant included; a game's end moves nothing. */
function expired(world: SeatWorld, row: SeatRow): boolean {
  return Date.parse(world.now) >= Date.parse(row.expiresAt);
}

/**
 * The play-log entitlement (§12b): the game completed, the pairer joined at or before it, and the
 * pairer is still a member or was kicked only after it. A pairer kicked before completion was not
 * a member at completion; a deleted pairer has neither a membership nor a denylist row.
 */
function entitled(world: SeatWorld, row: SeatRow): boolean {
  const completedAt = world.games[row.gameId]!.completedAt;
  if (completedAt === null) return false;
  const done = Date.parse(completedAt);
  if (Date.parse(row.pairerJoinedAt) > done) return false;
  const member = world.members.some(
    (m) => m.gameId === row.gameId && m.userId === row.pairedBy,
  );
  const kickedAfter = world.denylist.some(
    (d) =>
      d.gameId === row.gameId &&
      d.userId === row.pairedBy &&
      Date.parse(d.kickedAt) > done,
  );
  return member || kickedAfter;
}

const fatal = (code: ErrorCode): SeatHandshakeResult => ({
  close: { type: "error", code, fatal: true },
});

/** Section 2's seat order, in full. */
function admitOracle(
  world: SeatWorld,
  gameId: string,
  hello: Record<string, unknown>,
): SeatHandshakeResult {
  if (hello.protocolVersion !== 1) return fatal("PROTOCOL_VERSION_UNSUPPORTED");
  if ("token" in hello === "seat" in hello) return fatal("UNAUTHORIZED");
  const row = seatFor(world, hello.seat);
  if (row === null) return fatal("UNAUTHORIZED");
  if (!(gameId in world.games)) return fatal("GAME_NOT_FOUND");
  if (row.gameId !== gameId) return fatal("NOT_PARTICIPANT");
  if (row.revokedAt !== null) return fatal("DENIED");
  if (expired(world, row)) return fatal("UNAUTHORIZED");
  return {
    admit: {
      self: { kind: "screen", seatId: row.seatId },
      entitled: entitled(world, row),
    },
  };
}

function checkHandshake(c: SeatCase): void {
  const world = expectWorld(c.given);
  expect(typeof c.when.gameId).toBe("string");
  const hello = c.when.hello as Record<string, unknown>;
  expect(hello.type).toBe("hello");
  const result = c.then as unknown as SeatHandshakeResult;
  expect(keys(result)).toHaveLength(1);
  if ("close" in result) expectErrorFrame(result.close, true);
  else {
    expect(keys(result.admit)).toEqual(["entitled", "self"]);
    const self: ScreenSelf = result.admit.self;
    expect(keys(self)).toEqual(["kind", "seatId"]);
  }
  expect(result).toEqual(admitOracle(world, c.when.gameId as string, hello));
}

/** The reads' world: each game also carries its invite code and when its first letter landed. */
function expectReadWorld(given: Record<string, unknown>): SeatReadWorld {
  const world = expectWorld(given, [
    "abandonedAt",
    "completedAt",
    "firstFillAt",
    "inviteCode",
  ]) as SeatReadWorld;
  for (const game of Object.values(world.games)) {
    expect(game.inviteCode).toMatch(/^[2-9A-HJ-NP-Z]{8}$/);
    // A game that completed had a first letter, placed before the end.
    if (game.completedAt !== null) expect(game.firstFillAt).not.toBeNull();
    const end = game.completedAt ?? game.abandonedAt;
    if (game.firstFillAt !== null && end !== null) {
      expect(Date.parse(game.firstFillAt)).toBeLessThanOrEqual(Date.parse(end));
    }
  }
  return world;
}

/**
 * The lobby (§12b): the game is ongoing and no letter has ever been placed. `firstFillAt` is set
 * once and never cleared, so a cleared board does not return a room to it.
 */
function inLobby(game: SeatReadWorld["games"][string]): boolean {
  return (
    game.completedAt === null &&
    game.abandonedAt === null &&
    game.firstFillAt === null
  );
}

const err = (status: number, error: string): SeatReadResult => ({
  status,
  error,
});

/** The seat's REST reads (§12b), in full. */
function readOracle(
  world: SeatReadWorld,
  request: SeatReadRequest,
): SeatReadResult {
  const [scheme, token] = request.authorization.split(" ");
  const route = request.path
    .replace(/^\/games\/[^/]+/, "/games/{id}")
    .replace(/\/pictures\/[^/]+$/, "/pictures/{hash}");
  const allowed = [
    "GET /games/{id}",
    "GET /games/{id}/pictures/{hash}",
    "GET /games/{id}/ending",
    "GET /games/{id}/picks",
    "GET /games/{id}/keystrokes",
    "DELETE /screens/self",
  ];
  if (scheme !== SEAT_AUTH_SCHEME) return err(401, "UNAUTHORIZED");
  if (!allowed.includes(`${request.method} ${route}`)) {
    return err(401, "UNAUTHORIZED");
  }
  const row = seatFor(world, token);
  if (row === null) return err(401, "UNAUTHORIZED");
  if (route === "/screens/self") return { status: 204 };
  const gameId = request.path.split("/")[2]!;
  if (!(gameId in world.games)) return err(404, "GAME_NOT_FOUND");
  if (row.gameId !== gameId) return err(403, "NOT_PARTICIPANT");
  if (row.revokedAt !== null) return err(403, "DENIED");
  if (expired(world, row)) return err(401, "UNAUTHORIZED");
  if (route === "/games/{id}") {
    // The view is served in any status, and says which: the invite code only in the lobby, null
    // otherwise, and the two times that a game ends at, as a member reads them.
    const game = world.games[gameId]!;
    return {
      status: 200,
      inviteCode: inLobby(game) ? game.inviteCode : null,
      completedAt: game.completedAt,
      abandonedAt: game.abandonedAt,
    };
  }
  // No puzzle of this world has a picture.
  if (route === "/games/{id}/pictures/{hash}")
    return err(404, "PICTURE_NOT_FOUND");
  // Nor any ending. One that has not completed says the same, so that it says nothing of its puzzle.
  if (route === "/games/{id}/ending") return err(404, "ENDING_NOT_FOUND");
  // The play log and the picks exist only for a completed game, before any entitlement check.
  if (world.games[gameId]!.completedAt === null) {
    return err(404, "GAME_NOT_FOUND");
  }
  if (route === "/games/{id}/keystrokes" && !entitled(world, row)) {
    return err(403, "NOT_PARTICIPANT");
  }
  return { status: 200 };
}

function checkReads(c: SeatCase): void {
  const world = expectReadWorld(c.given);
  const request = c.when.request as SeatReadRequest;
  expect(keys(request)).toEqual(["authorization", "method", "path"]);
  const result = c.then as unknown as SeatReadResult;
  if (result.error !== undefined)
    expect(keys(result)).toEqual(["error", "status"]);
  else if (result.inviteCode !== undefined) {
    expect(keys(result)).toEqual([
      "abandonedAt",
      "completedAt",
      "inviteCode",
      "status",
    ]);
  } else expect(keys(result)).toEqual(["status"]);
  expect(result).toEqual(readOracle(world, request));
}

// --- The screens count (§12b) ---

function checkScreens(c: SeatCase): void {
  expect(keys(c.given)).toEqual(["entitled", "open", "screens"]);
  expect(keys(c.then)).toEqual(["screens", "steps"]);
  const entitledSeats = new Map(
    Object.entries(c.given.entitled as Record<string, boolean>),
  );
  const sockets = [...(c.given.open as { socket: string; seatId: string }[])];
  let announced = c.given.screens as number;
  const events = c.when.sockets as ScreensEvent[];
  const steps = c.then.steps as {
    notices: ScreensNotice[];
    closes: ScreensClose[];
  }[];
  expect(steps).toHaveLength(events.length);

  // The laws: the count is of entitled seats holding at least one open socket. A rise is
  // announced at once; a fall only when the settle passes with the count still lower, so a TV
  // that drops and comes straight back sends nothing. board.screens is the announced count, and a
  // `screens` notice carries every change of it. Nothing else goes out: a seat never causes
  // playerConnected or playerDisconnected. A seat holds at most SEAT_SOCKETS_MAX sockets: one
  // more closes its oldest with SEAT_EVICTED_CLOSE_CODE.
  for (const s of sockets) {
    expect(keys(s)).toEqual(["seatId", "socket"]);
    expect(entitledSeats.has(s.seatId)).toBe(true);
  }
  const actual = (): number =>
    new Set(
      sockets.filter((s) => entitledSeats.get(s.seatId)).map((s) => s.seatId),
    ).size;
  expect(announced).toBe(actual());
  events.forEach((e, i) => {
    const closes: ScreensClose[] = [];
    let settle = false;
    if ("open" in e) {
      expect(keys(e.open)).toEqual(["seatId", "socket"]);
      expect(entitledSeats.has(e.open.seatId)).toBe(true);
      expect(sockets.some((s) => s.socket === e.open.socket)).toBe(false);
      const own = sockets.filter((s) => s.seatId === e.open.seatId);
      if (own.length >= SEAT_SOCKETS_MAX) {
        closes.push({ socket: own[0]!.socket, code: SEAT_EVICTED_CLOSE_CODE });
        sockets.splice(sockets.indexOf(own[0]!), 1);
      }
      sockets.push(e.open);
    } else if ("close" in e) {
      expect(keys(e.close)).toEqual(["socket"]);
      const at = sockets.findIndex((s) => s.socket === e.close.socket);
      expect(at).toBeGreaterThanOrEqual(0);
      sockets.splice(at, 1);
    } else if ("entitle" in e) {
      expect(keys(e.entitle)).toEqual(["entitled", "seatId"]);
      entitledSeats.set(e.entitle.seatId, e.entitle.entitled);
    } else {
      expect(e).toEqual({ settle: {} });
      settle = true;
    }
    const notices: ScreensNotice[] = [];
    const now = actual();
    if (now > announced || (settle && now < announced)) {
      announced = now;
      notices.push({ type: "screens", count: now });
    }
    expect(keys(steps[i])).toEqual(["closes", "notices"]);
    expect(steps[i]!.notices).toEqual(notices);
    expect(steps[i]!.closes).toEqual(closes);
  });
  expect(c.then.screens).toBe(announced);
}

function checkCode(c: SeatCase): void {
  expect(keys(c.given)).toEqual([]);
  expect(typeof c.when.code).toBe("string");
  if ("invalid" in c.then) {
    expect(c.then).toEqual({ invalid: true });
    return;
  }
  expect(keys(c.then)).toEqual(["code"]);
  expect(c.then.code).toMatch(SCREEN_CODE_PATTERN);
}

describe("vectors/party/seat.json speaks the §12b types", () => {
  it("has cases in all five groups, each name unique and citing §12b and its group", () => {
    const names = cases.map((c) => c.name);
    expect(new Set(names).size).toBe(names.length);
    const seen = new Set<Group>();
    for (const c of cases) {
      const group = groupOf(c);
      seen.add(group);
      expect(c.name.startsWith(`§12b ${group}: `)).toBe(true);
      expect(c.intent.length).toBeGreaterThan(0);
    }
    expect([...seen].sort()).toEqual([
      "code",
      "gate",
      "handshake",
      "reads",
      "screens",
    ]);
  });

  it("§12b gate: covers every message type for every connection kind", () => {
    const covered = new Set<string>();
    for (const c of cases.filter((x) => groupOf(x) === "gate")) {
      const conn = c.given.connection as GateConnection;
      const who =
        conn.kind === "member"
          ? conn.role
          : `seat-${conn.standing}${conn.entitled ? "" : "-unentitled"}`;
      const frame = c.when.frame as { type: string; via?: string };
      const what =
        frame.type === "movePlayback"
          ? `movePlayback-${frame.via}`
          : frame.type;
      covered.add(`${who} ${what}`);
    }
    const who = [
      "host",
      "solver",
      "spectator",
      "seat-live",
      "seat-live-unentitled",
      "seat-revoked",
      "seat-expired",
    ];
    const what = [
      ...MUTATIONS,
      "moveCursor",
      "react",
      "flare",
      "setScreenOptions",
      "movePlayback-press",
      "movePlayback-scrub",
      "movePlayback-release",
      "movePlayback-cue",
      "heartbeat",
      "requestSync",
      "hello",
    ];
    for (const w of who)
      for (const m of what) expect(covered).toContain(`${w} ${m}`);
  });

  it("§12b reads: a seat's game view carries the invite code in the lobby only", () => {
    // One served game view per kind of game: in the lobby (the code), ongoing past its first
    // letter, completed, and abandoned before any letter (each null).
    const seen = new Set<string>();
    for (const c of cases.filter((x) => groupOf(x) === "reads")) {
      const request = c.when.request as SeatReadRequest;
      const result = c.then as unknown as SeatReadResult;
      if (request.method !== "GET" || result.status !== 200) continue;
      if (!/^\/games\/[^/]+$/.test(request.path)) continue;
      const game = (c.given as unknown as SeatReadWorld).games[
        request.path.split("/")[2]!
      ]!;
      const kind = inLobby(game)
        ? "lobby"
        : game.completedAt !== null
          ? "completed"
          : game.abandonedAt !== null
            ? `abandoned-${game.firstFillAt === null ? "unplayed" : "played"}`
            : "ongoing-played";
      seen.add(`${kind} ${result.inviteCode === null ? "null" : "code"}`);
    }
    expect([...seen].sort()).toEqual([
      "abandoned-unplayed null",
      "completed null",
      "lobby code",
      "ongoing-played null",
    ]);
  });

  for (const c of cases) {
    it(c.name, () => {
      expect(keys(c)).toEqual(["given", "intent", "name", "then", "when"]);
      switch (groupOf(c)) {
        case "gate":
          return checkGate(c);
        case "handshake":
          return checkHandshake(c);
        case "reads":
          return checkReads(c);
        case "screens":
          return checkScreens(c);
        case "code":
          return checkCode(c);
      }
    });
  }
});

describe("§12b constants", () => {
  it("§12b: the pairing code is 6 of 28 unambiguous ASCII characters", () => {
    expect(SCREEN_CODE_LENGTH).toBe(6);
    expect(SCREEN_CODE_ALPHABET).toHaveLength(28);
    expect(new Set(SCREEN_CODE_ALPHABET).size).toBe(28);
    // Of each look-alike pair at most one survives: 0/O, 1/I, 2/Z, 5/S, 6/G, 8/B.
    for (const gone of ["0", "O", "1", "I", "2", "5", "6", "8"]) {
      expect(SCREEN_CODE_ALPHABET).not.toContain(gone);
    }
    for (const ch of SCREEN_CODE_ALPHABET) {
      expect(ch).toMatch(/^[0-9A-Z]$/);
      expect(ch.repeat(6)).toMatch(SCREEN_CODE_PATTERN);
    }
    for (const bad of ["", "ABC34", "ABC3479", "abc347", "ABCO47", "ABC 47"]) {
      expect(bad).not.toMatch(SCREEN_CODE_PATTERN);
    }
  });

  it("§12b: the seat token is 256 bits of base64url, 43 characters", () => {
    expect("A".repeat(43)).toMatch(SEAT_TOKEN_PATTERN);
    expect("-_09azAZ".padEnd(43, "x")).toMatch(SEAT_TOKEN_PATTERN);
    for (const bad of [
      "A".repeat(42),
      "A".repeat(44),
      `${"A".repeat(42)}=`,
      `${"A".repeat(42)}+`,
    ]) {
      expect(bad).not.toMatch(SEAT_TOKEN_PATTERN);
    }
  });

  it("§12b: the lifetimes and limits", () => {
    expect(SCREEN_CODE_TTL_MS).toBe(10 * 60 * 1000);
    expect(SEAT_TTL_MS).toBe(12 * 60 * 60 * 1000);
    expect(SEAT_IDLE_GRACE_MS).toBe(2 * 60 * 60 * 1000);
    expect(SEATS_PER_GAME_MAX).toBe(4);
    expect(SEAT_SOCKETS_MAX).toBe(3);
    expect(SEAT_IDLE_CLOSE_CODE).toBe(1013);
    expect(SEAT_IDLE_RETRY_MS).toBe(60_000);
    expect(SEAT_EVICTED_CLOSE_CODE).toBe(4001);
    expect(SEAT_HELLO_MAX_PER_MINUTE).toBe(10);
    expect(SEAT_REREAD_INTERVAL_MS).toBe(30_000);
    expect(SEAT_SYNC_MAX_PER_SECOND).toBe(1);
    expect(SCREEN_COLLECT_GRACE_MS).toBe(2 * 60 * 1000);
    expect(SCREEN_POLL_INTERVAL_MS).toBe(2000);
    expect(SEAT_AUTH_SCHEME).toBe("Seat");
  });

  it("§12b: every close code a seat can meet is a fatal §11 code", () => {
    const seatCloses: ErrorCode[] = [
      "UNAUTHORIZED",
      "GAME_NOT_FOUND",
      "NOT_PARTICIPANT",
      "DENIED",
      "PROTOCOL_VERSION_UNSUPPORTED",
    ];
    for (const code of seatCloses) expect(ERROR_CODES[code].fatal).toBe(true);
  });
});
