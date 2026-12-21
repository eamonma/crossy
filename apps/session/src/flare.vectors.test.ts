// The session's reader of `vectors/flare/relay.json` (PROTOCOL.md §9, the flare). Each case runs
// through the code the server runs on a frame: the codec, the seat gate (`gateFrame`), then a real
// GameActor holding one recording socket per entry in `given.sockets`, members and screen seats
// alike, with the case's `at` as the actor's clock. A step's `to` is exactly the sockets that
// received the notice; a drop is a step after which no socket received anything.

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { CellSet } from "@crossy/engine";
import {
  decodeClientMessage,
  type FlareNotice,
  type GameStatus,
  type GateConnection,
  type Role,
  type ServerMessage,
  type Stats,
} from "@crossy/protocol";
import { GameActor } from "./actor";
import type { Connection, SeatConnection } from "./actor";
import { hydrateGame } from "./hydrate";
import { gateFrame } from "./party/seat";
import type {
  CheckEventRow,
  GamePersistence,
  StateSnapshot,
  VoteEventRow,
} from "./writer";

const here = dirname(fileURLToPath(import.meta.url));
const vectorPath = resolve(here, "../../../vectors/flare/relay.json");

type Socket =
  | {
      readonly socket: string;
      readonly kind: "member";
      readonly userId: string;
      readonly role: Role;
    }
  | { readonly socket: string; readonly kind: "seat" };

interface RelayCase {
  readonly name: string;
  readonly given: {
    readonly grid: {
      readonly cols: number;
      readonly rows: number;
      readonly blocks: readonly number[];
    };
    readonly status: GameStatus;
    readonly sockets: readonly Socket[];
  };
  readonly when: readonly {
    readonly from: string;
    readonly at: number;
    readonly frame: unknown;
  }[];
  readonly then: {
    readonly steps: readonly (
      | { readonly drop: true }
      | { readonly notice: FlareNotice; readonly to: readonly string[] }
    )[];
  };
}

const cases = JSON.parse(readFileSync(vectorPath, "utf8")) as RelayCase[];

class NoPersistence implements GamePersistence {
  async flush(): Promise<void> {}
  async flushTerminal(
    _gameId: string,
    _events: readonly CellSet[],
    _checks: readonly CheckEventRow[],
    _voteEvents: readonly VoteEventRow[],
    build: (
      participantCount: number,
      eventAtMs: readonly number[],
    ) => { snap: StateSnapshot; stats: Stats },
  ): Promise<Stats> {
    return build(1, []).stats;
  }
}

const ISO = "2026-12-20T00:00:00.000Z";

function actorFor(c: RelayCase, clock: { now: number }): GameActor {
  const { cols, rows, blocks } = c.given.grid;
  const total = cols * rows;
  const black = new Set(blocks);
  const solution = Array.from({ length: total }, (_, i) =>
    black.has(i) ? null : "A",
  );
  const status = c.given.status;
  return new GameActor(
    "game-flare",
    hydrateGame(
      { rows, cols, blocks: [...blocks], solution },
      {
        status,
        board: Array.from({ length: total }, () => ({ v: null, by: null })),
        lastSeq: 0,
        firstFillAt: null,
        completedAt: status === "completed" ? ISO : null,
        abandonedAt: status === "abandoned" ? ISO : null,
        stats: null,
        recentCommandIds: [],
      },
    ),
    new NoPersistence(),
    () => new Date(clock.now),
    { flushEventThreshold: 100, flushIntervalMs: 600_000 },
  );
}

interface Rec {
  readonly socket: Socket;
  readonly frames: ServerMessage[];
  readonly member?: Connection;
  readonly seat?: SeatConnection;
}

describe("vectors/flare/relay.json through the gate and the actor (PROTOCOL.md §9)", () => {
  for (const c of cases) {
    it(c.name, async () => {
      const clock = { now: c.when[0]?.at ?? 0 };
      const actor = actorFor(c, clock);
      const recs = c.given.sockets.map((socket): Rec => {
        const frames: ServerMessage[] = [];
        const send = (f: ServerMessage) => frames.push(f);
        if (socket.kind === "seat") {
          const seat: SeatConnection = {
            seatId: `seat-${socket.socket}`,
            socketId: socket.socket,
            send,
            close: () => {},
            reread: () => Promise.resolve(),
          };
          actor.addSeat(seat, true);
          return { socket, frames, seat };
        }
        const member: Connection = {
          userId: socket.userId,
          role: socket.role,
          send,
        };
        actor.addConnection(member);
        return { socket, frames, member };
      });

      for (const [i, w] of c.when.entries()) {
        const expected = c.then.steps[i]!;
        const from = recs.find((r) => r.socket.socket === w.from)!;
        for (const r of recs) r.frames.length = 0;
        clock.now = w.at;

        const decoded = decodeClientMessage(w.frame);
        if (decoded.ok && decoded.value.type === "flare") {
          const connection: GateConnection =
            from.socket.kind === "seat"
              ? { kind: "seat", standing: "live", entitled: true }
              : { kind: "member", role: from.socket.role };
          const outcome = gateFrame(
            connection,
            w.frame as Record<string, unknown>,
          );
          if ("accept" in outcome && from.member !== undefined) {
            await actor.flare(from.member, decoded.value);
          }
        }

        const received = recs.filter((r) =>
          r.frames.some((f) => f.type === "flare"),
        );
        if ("drop" in expected) {
          expect(received.map((r) => r.socket.socket)).toEqual([]);
          continue;
        }
        expect(received.map((r) => r.socket.socket)).toEqual(expected.to);
        for (const r of received) {
          expect(r.frames.filter((f) => f.type === "flare")).toStrictEqual([
            expected.notice,
          ]);
        }
      }
    });
  }
});
