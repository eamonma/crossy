// The session's reader of `vectors/party/seat.json` (PROTOCOL.md §2, §12b): the gate, the seat
// handshake and the screens count. Each group runs through the code the server runs: `gateFrame`
// for every frame after a handshake, `performSeatHandshake` behind `readHello` for a seat's first
// frame (with the world's rows standing in for Postgres), and `ScreensFold` for `board.screens`.
// The reads and code groups are the API's and every code reader's, so they are not read here.

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  decodeClientMessage,
  type GateConnection,
  type ScreensEvent,
  type SeatWorld,
} from "@crossy/protocol";
import { performSeatHandshake, readHello } from "../handshake";
import { gateFrame, ScreensFold, type SeatFacts } from "./seat";

const here = dirname(fileURLToPath(import.meta.url));
const vectorPath = resolve(here, "../../../../vectors/party/seat.json");

interface SeatCase {
  readonly name: string;
  readonly given: Record<string, unknown>;
  readonly when: Record<string, unknown>;
  readonly then: Record<string, unknown>;
}

const cases = JSON.parse(readFileSync(vectorPath, "utf8")) as SeatCase[];
const groupOf = (c: SeatCase): string => Object.keys(c.when).sort().join(",");
const gate = cases.filter((c) => groupOf(c) === "frame");
const handshake = cases.filter((c) => groupOf(c) === "gameId,hello");
const screens = cases.filter((c) => groupOf(c) === "sockets");

const ms = (iso: string | null): number | null =>
  iso === null ? null : Date.parse(iso);

/** The facts the session reads for a seat row, out of the vector's world instead of Postgres. */
function factsOf(world: SeatWorld, tokenHash: string): SeatFacts | null {
  const seat = world.seats.find((s) => s.tokenHash === tokenHash);
  if (seat === undefined) return null;
  const game = world.games[seat.gameId];
  const kick = world.denylist.find(
    (d) => d.gameId === seat.gameId && d.userId === seat.pairedBy,
  );
  return {
    seatId: seat.seatId,
    gameId: seat.gameId,
    tokenHash: seat.tokenHash,
    revoked: seat.revokedAt !== null,
    expiresAtMs: Date.parse(seat.expiresAt),
    pairerJoinedAtMs: Date.parse(seat.pairerJoinedAt),
    completedAtMs: ms(game?.completedAt ?? null),
    abandonedAtMs: ms(game?.abandonedAt ?? null),
    pairerIsMember: world.members.some(
      (m) => m.gameId === seat.gameId && m.userId === seat.pairedBy,
    ),
    pairerKickedAtMs: kick === undefined ? null : Date.parse(kick.kickedAt),
  };
}

/** Drop the free-prose `message`, which the vectors do not pin (README, the gate). */
function withoutMessage(frame: {
  readonly message?: string;
}): Record<string, unknown> {
  const { message, ...rest } = frame;
  void message;
  return rest;
}

describe("§12b gate: what the session does with each frame after the handshake (vectors/party/seat.json)", () => {
  it("reads every gate case", () => {
    expect(gate.length).toBeGreaterThan(0);
  });
  for (const c of gate) {
    it(c.name, () => {
      const outcome = gateFrame(
        c.given.connection as GateConnection,
        c.when.frame as Record<string, unknown>,
      );
      expect(outcome).toEqual(c.then.outcome);
    });
  }
});

describe("§12b handshake: the seat's check order, expiry and play-log entitlement (vectors/party/seat.json)", () => {
  it("reads every handshake case", () => {
    expect(handshake.length).toBeGreaterThan(0);
  });
  for (const c of handshake) {
    it(c.name, async () => {
      const world = c.given as unknown as SeatWorld;
      const gameId = c.when.gameId as string;
      const hello = readHello(decodeClientMessage(c.when.hello));
      let result: Record<string, unknown>;
      if (hello.kind === "fail") {
        result = { close: withoutMessage(hello.error) };
      } else if (hello.kind === "member") {
        throw new Error(`${c.name}: every handshake case is a seat hello`);
      } else {
        const outcome = await performSeatHandshake(
          {
            findSeat: (hash) => Promise.resolve(factsOf(world, hash)),
            gameExists: (id) => Promise.resolve(id in world.games),
          },
          gameId,
          hello.hello,
          Date.parse(world.now),
        );
        result =
          "close" in outcome
            ? { close: withoutMessage(outcome.close) }
            : { admit: outcome.admit };
      }
      expect(result).toEqual(c.then);
    });
  }
});

describe("§12b screens: board.screens over seat sockets, entitlement and the settle (vectors/party/seat.json)", () => {
  it("reads every screens case", () => {
    expect(screens.length).toBeGreaterThan(0);
  });
  for (const c of screens) {
    it(c.name, () => {
      const fold = ScreensFold.from(
        c.given as unknown as Parameters<typeof ScreensFold.from>[0],
      );
      const steps = (c.when.sockets as ScreensEvent[]).map((event) =>
        fold.apply(event),
      );
      expect({ steps, screens: fold.screens }).toEqual(c.then);
    });
  }
});
