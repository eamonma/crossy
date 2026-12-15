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
  SEAT_AFTER_END_MS,
  SEAT_AUTH_SCHEME,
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
  SeatHandshakeWorld,
  SeatRow,
} from "./seat-gate";

const here = dirname(fileURLToPath(import.meta.url));
const vectorPath = resolve(here, "../../../vectors/party/seat.json");

type Group = "gate" | "handshake" | "screens" | "code";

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

function expectSeatRow(x: unknown): asserts x is SeatRow {
  const r = x as SeatRow;
  expect(keys(r)).toEqual([
    "createdAt",
    "expiresAt",
    "gameId",
    "pairerJoinedAt",
    "revokedAt",
    "seatId",
    "tokenHash",
  ]);
  expect(r.tokenHash).toMatch(/^[0-9a-f]{64}$/);
  // A seat's own expiry is twelve hours after pairing (§12b).
  expect(Date.parse(r.expiresAt) - Date.parse(r.createdAt)).toBe(SEAT_TTL_MS);
  if (r.revokedAt !== null)
    expect(Number.isNaN(Date.parse(r.revokedAt))).toBe(false);
  // The pairer was a member when they redeemed the code.
  expect(Date.parse(r.pairerJoinedAt)).toBeLessThanOrEqual(
    Date.parse(r.createdAt),
  );
}

function checkHandshake(c: SeatCase): void {
  expect(keys(c.given)).toEqual(["games", "now", "seats"]);
  const world = c.given as unknown as SeatHandshakeWorld;
  expect(Number.isNaN(Date.parse(world.now))).toBe(false);
  for (const game of Object.values(world.games)) {
    expect(keys(game)).toEqual(["abandonedAt", "completedAt"]);
  }
  const hashes = new Set<string>();
  for (const row of world.seats) {
    expectSeatRow(row);
    expect(Object.keys(world.games)).toContain(row.gameId);
    hashes.add(row.tokenHash);
  }
  expect(hashes.size).toBe(world.seats.length);

  expect(typeof c.when.gameId).toBe("string");
  const hello = c.when.hello as Record<string, unknown>;
  expect(hello.type).toBe("hello");

  const result = c.then as unknown as SeatHandshakeResult;
  expect(keys(result)).toHaveLength(1);
  if ("close" in result) {
    expectErrorFrame(result.close, true);
    return;
  }
  expect(keys(result)).toEqual(["admit"]);
  expect(keys(result.admit)).toEqual(["entitled", "self"]);
  const self: ScreenSelf = result.admit.self;
  expect(self).toEqual({ kind: "screen", seatId: self.seatId });

  // An admitted seat passed every check of §2's seat order, so the case must say so: a supported
  // version, a well-formed credential naming this seat by its hash, the game, not revoked, not
  // expired against both bounds.
  expect(hello.protocolVersion).toBe(1);
  expect(hello.token).toBeUndefined();
  expect(typeof hello.seat).toBe("string");
  expect(hello.seat).toMatch(SEAT_TOKEN_PATTERN);
  const row = world.seats.find((r) => r.seatId === self.seatId)!;
  expect(row.tokenHash).toBe(sha256(hello.seat as string));
  expect(row.gameId).toBe(c.when.gameId);
  expect(row.revokedAt).toBeNull();
  const game = world.games[row.gameId]!;
  const ended = game.completedAt ?? game.abandonedAt;
  const now = Date.parse(world.now);
  expect(now).toBeLessThan(Date.parse(row.expiresAt));
  if (ended !== null) {
    expect(now).toBeLessThan(Date.parse(ended) + SEAT_AFTER_END_MS);
  }
  // The play-log entitlement: the pairer was a member when the game completed, and a game not
  // yet completed counts every pairer in.
  expect(result.admit.entitled).toBe(
    game.completedAt === null ||
      Date.parse(row.pairerJoinedAt) <= Date.parse(game.completedAt),
  );
}

interface SeatSocket {
  readonly socket: string;
  readonly seatId: string;
  readonly entitled: boolean;
}

function checkScreens(c: SeatCase): void {
  expect(keys(c.given)).toEqual(["open"]);
  expect(keys(c.then)).toEqual(["screens", "steps"]);
  const open = c.given.open as SeatSocket[];
  const events = c.when.sockets as (
    { open: SeatSocket } | { close: { socket: string } }
  )[];
  const steps = c.then.steps as {
    notices: ScreensNotice[];
    closes: string[];
  }[];
  expect(steps).toHaveLength(events.length);

  // The laws: board.screens counts the seats with the play-log entitlement holding at least one
  // open socket (so `stepPlayback`'s seatConnected is screens > 0), and a `screens` notice goes
  // out exactly when that count changes, carrying the new count. Nothing else goes out: a seat
  // never causes playerConnected or playerDisconnected. Any seat holds at most SEAT_SOCKETS_MAX
  // sockets: one more closes its oldest.
  const sockets: SeatSocket[] = [...open];
  for (const s of open) {
    expect(keys(s)).toEqual(["entitled", "seatId", "socket"]);
  }
  const count = (): number =>
    new Set(sockets.filter((s) => s.entitled).map((s) => s.seatId)).size;
  events.forEach((e, i) => {
    const before = count();
    const closes: string[] = [];
    if ("open" in e) {
      expect(keys(e.open)).toEqual(["entitled", "seatId", "socket"]);
      expect(sockets.some((s) => s.socket === e.open.socket)).toBe(false);
      const own = sockets.filter((s) => s.seatId === e.open.seatId);
      // Entitlement belongs to the seat, so every socket of one seat agrees.
      for (const s of own) expect(s.entitled).toBe(e.open.entitled);
      if (own.length >= SEAT_SOCKETS_MAX) {
        closes.push(own[0]!.socket);
        sockets.splice(sockets.indexOf(own[0]!), 1);
      }
      sockets.push(e.open);
    } else {
      expect(keys(e.close)).toEqual(["socket"]);
      const at = sockets.findIndex((s) => s.socket === e.close.socket);
      expect(at).toBeGreaterThanOrEqual(0);
      sockets.splice(at, 1);
    }
    const after = count();
    expect(keys(steps[i])).toEqual(["closes", "notices"]);
    expect(steps[i]!.notices).toEqual(
      after === before ? [] : [{ type: "screens", count: after }],
    );
    expect(steps[i]!.closes).toEqual(closes);
  });
  expect(c.then.screens).toBe(count());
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
  it("has cases in all four groups, each name unique and citing §12b and its group", () => {
    const names = cases.map((c) => c.name);
    expect(new Set(names).size).toBe(names.length);
    const seen = new Set<Group>();
    for (const c of cases) {
      const group = groupOf(c);
      seen.add(group);
      expect(c.name.startsWith(`§12b ${group}: `)).toBe(true);
      expect(c.intent.length).toBeGreaterThan(0);
    }
    expect([...seen].sort()).toEqual(["code", "gate", "handshake", "screens"]);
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

  for (const c of cases) {
    it(c.name, () => {
      expect(keys(c)).toEqual(["given", "intent", "name", "then", "when"]);
      switch (groupOf(c)) {
        case "gate":
          return checkGate(c);
        case "handshake":
          return checkHandshake(c);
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
    expect(SEAT_AFTER_END_MS).toBe(2 * 60 * 60 * 1000);
    expect(SEAT_IDLE_GRACE_MS).toBe(2 * 60 * 60 * 1000);
    expect(SEATS_PER_GAME_MAX).toBe(4);
    expect(SEAT_SOCKETS_MAX).toBe(3);
    expect(SEAT_IDLE_CLOSE_CODE).toBe(1013);
    expect(SEAT_IDLE_RETRY_MS).toBe(60_000);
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
