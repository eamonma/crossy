// The session's reader of `vectors/full-board/sent.json` (PROTOCOL.md §6, §10): which `cellSet` says that
// the board is full and wrong. Each case is played through a real GameActor, with the finish held back in
// the database, so a letter that says too much is caught before the finish comes.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { EitherStrings, ServerMessage, Stats } from "@crossy/protocol";
import { GameActor } from "./actor";
import type { Connection } from "./actor";
import { hydrateGame } from "./hydrate";
import type { GamePersistence } from "./writer";

interface SentCase {
  readonly name: string;
  readonly given: {
    readonly cols: number;
    readonly rows: number;
    readonly blocks: readonly number[];
    readonly solution: readonly (string | null)[];
    readonly either?: readonly EitherStrings[];
    readonly board: readonly (string | null)[];
  };
  readonly when: readonly (
    | {
        readonly type: "placeLetter";
        readonly cell: number;
        readonly value: string;
        readonly pencil?: true;
      }
    | { readonly type: "clearCell"; readonly cell: number }
    | { readonly type: "checkPuzzle" }
  )[];
  readonly then: {
    readonly steps: readonly (readonly {
      readonly type: string;
      readonly fullButWrong?: true;
    }[])[];
  };
}
const cases = JSON.parse(
  readFileSync(
    new URL("../../../vectors/full-board/sent.json", import.meta.url),
    "utf8",
  ),
) as SentCase[];

/** What a frame says of a full board, and nothing else of it. */
const said = (frame: ServerMessage) => ({
  type: frame.type,
  ...("fullButWrong" in frame && { fullButWrong: frame.fullButWrong }),
});

describe("vectors/full-board/sent.json through the actor (PROTOCOL.md §6, §10)", () => {
  it.each(cases)("$name", async ({ given, when, then }) => {
    /** What everybody had been sent as the finish was written down. */
    let atFinish: ServerMessage[] = [];
    const persistence: GamePersistence = {
      flush: () => Promise.resolve(),
      flushTerminal(_id, _events, _checks, _votes, build): Promise<Stats> {
        atFinish = [...frames[0]!];
        return Promise.resolve(build(1, []).stats);
      },
    };
    const { board, ...puzzle } = given;
    const actor = new GameActor(
      "game-full",
      hydrateGame(puzzle, {
        status: "ongoing",
        board: board.map((v) => ({ v, by: v === null ? null : "u2" })),
        lastSeq: 9,
        firstFillAt: "2027-01-01T00:00:00.000Z",
        completedAt: null,
        abandonedAt: null,
        stats: null,
        recentCommandIds: [],
      }),
      persistence,
      () => new Date("2027-01-01T00:10:00.000Z"),
      { flushEventThreshold: 100, flushIntervalMs: 600_000 },
    );
    const frames: ServerMessage[][] = [[], [], [], []];
    const join = (at: number, userId: string, role: Connection["role"]) => {
      const connection: Connection = {
        userId,
        role,
        send: (frame) => frames[at]!.push(frame),
      };
      actor.addConnection(connection);
      return connection;
    };
    const me = join(0, "u1", "solver");
    join(1, "u2", "host");
    join(2, "u3", "spectator");
    actor.addSeat(
      {
        seatId: "seat",
        socketId: "tv",
        send: (frame) => frames[3]!.push(frame),
        close: () => {},
        reread: () => Promise.resolve(),
      },
      true,
    );

    for (const [i, command] of when.entries()) {
      for (const one of frames) one.length = 0;
      atFinish = [];
      await actor.submit(me, { ...command, commandId: `c${i}` });
      expect(frames[0]!.map(said)).toEqual(then.steps[i]);
      // INV-6: nobody in the room is told more of it than anybody else.
      for (const one of frames.slice(1)) expect(one).toEqual(frames[0]);
      // INV-3: as the finish is written down, no letter has called the board wrong.
      for (const frame of atFinish)
        expect(frame).not.toHaveProperty("fullButWrong");
    }
  });
});
