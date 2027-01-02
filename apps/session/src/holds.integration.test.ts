// How a process takes a game, has it and gives it back (holds.ts; INV-7), with two processes in one: each is a
// registry with a hold of its own. A process that was killed or paused is one whose time has passed, which a
// test makes so in the database. Against a real Postgres as the crossy_session role. No silent skips: without
// a container runtime the suite fails.

import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { waitFor } from "@crossy/waits";
import { GameHolds, HeldElsewhereError, LEASE_MS } from "./holds";
import {
  BOOT_TIMEOUT_MS,
  ana,
  bo,
  expectWhole,
  letter,
  loaded,
  somebody,
  startHarness,
} from "./testing/processes.test-util";
import type { Harness } from "./testing/processes.test-util";
import { AnotherWriterError } from "./writer";

let h: Harness;
beforeAll(async () => {
  h = await startHarness();
}, BOOT_TIMEOUT_MS);
afterAll(() => h.stop(), 60_000);
afterEach(() => vi.restoreAllMocks());

/** A process that takes its games first, and its hold on them. */
function processHolding(more: Parameters<Harness["processOn"]>[0] = {}) {
  const holds = new GameHolds(more.on ?? h.pool);
  return { holds, games: h.processOn({ ...more, holds }) };
}

/** Make it so that a process last said that it is alive too long ago. */
const lapse = ({ processId }: GameHolds) =>
  h.admin.query(
    "update session_processes set alive_until = now() where process_id = $1",
    [processId],
  );

/** For how much longer a process is taken to be alive, in milliseconds. */
const aliveFor = async ({ processId }: GameHolds) =>
  Number(
    (
      await h.admin.query<{ ms: string }>(
        `select extract(epoch from alive_until - now()) * 1000 as ms
           from session_processes where process_id = $1`,
        [processId],
      )
    ).rows[0]!.ms,
  );

/** The process that has a game, or undefined when none has. */
const holder = async (gameId: string) =>
  (
    await h.admin.query<{ process_id: string }>(
      "select process_id from game_holders where game_id = $1",
      [gameId],
    )
  ).rows[0]?.process_id;

describe("INV-7: a process that was killed", () => {
  it("has its games for as long as it said it would live, and then whoever asks has them, as they were last saved", async () => {
    const gameId = await h.room();
    const [killed, next] = [processHolding(), processHolding()];
    const before = await loaded(killed.games, gameId);
    await before.submit(somebody(ana), letter(0, "A"));
    await before.drain();
    await before.submit(somebody(ana), letter(1, "B"));
    const left = await aliveFor(killed.holds);
    expect(left).toBeGreaterThan(0);
    expect(left).toBeLessThanOrEqual(LEASE_MS);

    const waiting = loaded(next.games, gameId);
    expect(await next.holds.take(gameId, randomUUID())).toBe("elsewhere");
    await lapse(killed.holds);
    const after = await waiting;
    expect(after.snapshotBoard([]).cells.map((cell) => cell.v)).toEqual([
      "A",
      null,
      null,
      null,
      null,
    ]);
    expect(await holder(gameId)).toBe(next.holds.processId);
  });

  it("is forgotten a day later, with what it had", async () => {
    const gameId = await h.room();
    const killed = processHolding();
    await loaded(killed.games, gameId);
    await h.admin.query(
      `update session_processes set alive_until = now() - interval '25 hours'
        where process_id = $1`,
      [killed.holds.processId],
    );
    const next = new GameHolds(h.pool);
    next.start();
    await waitFor(async () => expect(await holder(gameId)).toBeUndefined());
    await next.end();
  });
});

describe("INV-7: a process that was paused", () => {
  it("is refused once another has taken the game, before that one has saved anything", async () => {
    const gameId = await h.room();
    const [paused, next] = [processHolding(), processHolding()];
    const before = await loaded(paused.games, gameId);
    const there = somebody(ana);
    before.addConnection(there);
    await before.submit(there, letter(0, "X"));
    await lapse(paused.holds);
    const after = await loaded(next.games, gameId);

    await expect(before.drain()).rejects.toBeInstanceOf(AnotherWriterError);
    expect(there.closes).toEqual([1001]);
    await after.submit(somebody(bo), letter(0, "A"));
    await after.drain();
    const game = await h.kept(gameId);
    expect(game.letters).toEqual(["A", null, null, null, null]);
    expectWhole(game);
  });

  it("loses no room that nobody opened meanwhile, and has it alone again once it says that it is alive", async () => {
    const gameId = await h.room();
    const paused = processHolding();
    const actor = await loaded(paused.games, gameId);
    const there = somebody(ana);
    actor.addConnection(there);
    await actor.submit(there, letter(0, "A"));
    await lapse(paused.holds);

    await actor.drain();
    paused.holds.start();
    await waitFor(async () =>
      expect(await aliveFor(paused.holds)).toBeGreaterThan(0),
    );
    const next = processHolding({ waitMs: 50 });
    await expect(next.games.getOrHydrate(gameId)).rejects.toBeInstanceOf(
      HeldElsewhereError,
    );
    await actor.submit(there, letter(1, "B"));
    await actor.drain();
    expect(there.closes).toEqual([]);
    expect((await h.kept(gameId)).letters.slice(0, 2)).toEqual(["A", "B"]);
    await paused.holds.end();
  });

  it("finishes a save that is under way before its game can be taken, and the letter is there", async () => {
    const gameId = await h.room();
    const [paused, next] = [processHolding(), processHolding()];
    const before = await loaded(paused.games, gameId);
    await before.submit(somebody(ana), letter(0, "A"));
    await before.drain();
    await before.submit(somebody(ana), letter(1, "B"));

    const { saved, taken } = await h.whileHeld(gameId, async () => {
      const saved = before.drain();
      await waitingFor("game_state");
      await lapse(paused.holds);
      const taken = loaded(next.games, gameId);
      await waitingFor("game_holders");
      return { saved, taken };
    });
    await saved;
    const after = await taken;
    expect(after.snapshotBoard([]).cells[1]!.v).toBe("B");
  });
});

/** Wait until a statement about this table waits for a lock that another transaction has. */
const waitingFor = (table: string) =>
  waitFor(async () => {
    const { rows } = await h.admin.query(
      `select from pg_stat_activity
        where wait_event_type = 'Lock' and query like '%' || $1 || '%'`,
      [table],
    );
    expect(rows).toHaveLength(1);
  });

describe("INV-7: a game is given back", () => {
  it("when its room is put to sleep", async () => {
    const gameId = await h.room();
    const process = processHolding({ passivateAfterMs: 0 });
    const actor = await loaded(process.games, gameId);
    await actor.submit(somebody(ana), letter(0, "A"));
    expect(await process.games.sweep()).toBe(1);
    expect(await holder(gameId)).toBeUndefined();
    expect((await h.kept(gameId)).letters[0]).toBe("A");
  });

  it("when a process of the version before has saved it, which takes no game", async () => {
    vi.spyOn(console, "error").mockReturnValue(undefined);
    const gameId = await h.room();
    const older = await loaded(h.processOn(), gameId);
    const process = processHolding();
    const actor = await loaded(process.games, gameId);
    await older.submit(somebody(ana), letter(0, "A"));
    await older.drain();
    await actor.submit(somebody(bo), letter(0, "X"));
    await expect(actor.drain()).rejects.toBeInstanceOf(AnotherWriterError);
    await waitFor(async () => expect(await holder(gameId)).toBeUndefined());
    expect((await h.kept(gameId)).letters[0]).toBe("A");
  });

  it("when it could not be loaded", async () => {
    const gameId = await h.room();
    const on = {
      query: (text: string, values?: unknown[]) =>
        text.includes("from game_state")
          ? Promise.reject(new Error("a fault of the database"))
          : h.pool.query(text, values),
    } as unknown as Pool;
    const process = processHolding({ on });
    await expect(process.games.getOrHydrate(gameId)).rejects.toThrow(
      "a fault of the database",
    );
    expect(await holder(gameId)).toBeUndefined();
  });

  it("with every other when the process ends, which can save none of them after", async () => {
    const gameId = await h.room();
    const [ending, next] = [processHolding(), processHolding()];
    const before = await loaded(ending.games, gameId);
    await before.submit(somebody(ana), letter(0, "A"));
    await ending.holds.end();
    expect(await next.holds.take(gameId, randomUUID())).toBe("taken");
    await expect(before.drain()).rejects.toBeInstanceOf(AnotherWriterError);
  });
});
