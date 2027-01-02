// Two processes with one game (DESIGN.md §9; INV-7), which is what a deploy is for a few seconds, and what a
// process that is stopping does with a letter that comes late (INV-5). Against a real Postgres as the
// crossy_session role. Two registries on one database are two processes; the last tests start whole servers
// with a socket on each. No silent skips: without a container runtime the suite fails.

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
import type { ActorRegistry } from "./registry";
import { createSessionServer } from "./server";
import {
  BOOT_TIMEOUT_MS,
  ana,
  bo,
  check,
  expectWhole,
  letter,
  loaded,
  socketOn,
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

describe("INV-7: two processes with one game never both save it", () => {
  it("refuses the second, which is further on, and its letters are in neither the log nor the board", async () => {
    const gameId = await h.room();
    const first = await loaded(h.processOn(), gameId);
    const second = await loaded(h.processOn(), gameId);
    await first.submit(somebody(ana), letter(0, "A"));
    await second.submit(somebody(bo), letter(1, "X"));
    await second.submit(somebody(bo), letter(2, "Y"));

    await first.drain();
    await expect(second.drain()).rejects.toBeInstanceOf(AnotherWriterError);

    const game = await h.kept(gameId);
    expect(game.letters).toEqual(["A", null, null, null, null]);
    expectWhole(game);
  });

  it("refuses the second, which is behind, and goes on refusing once it would have counted past the first", async () => {
    const gameId = await h.room();
    const first = await loaded(h.processOn(), gameId);
    const second = await loaded(h.processOn(), gameId);
    for (const cell of [0, 1, 2])
      await first.submit(somebody(ana), letter(cell, "ABC"[cell]!));
    await second.submit(somebody(bo), letter(4, "X"));

    await first.drain();
    await expect(second.drain()).rejects.toBeInstanceOf(AnotherWriterError);
    for (const cell of [0, 1, 2, 3])
      await second.submit(somebody(bo), letter(cell, "Y"));
    await second.drain();

    const game = await h.kept(gameId);
    expect(game.letters).toEqual(["A", "B", "C", null, null]);
    expectWhole(game);
  });

  it.each(["the letter", "the check"])(
    "refuses a letter and a check with one seq, which are in different tables, when %s is saved first",
    async (saved) => {
      const gameId = await h.room();
      const before = await loaded(h.processOn(), gameId);
      for (const cell of [0, 1, 2, 3, 4])
        await before.submit(somebody(ana), letter(cell, "Z"));
      await before.drain();

      const typing = await loaded(h.processOn(), gameId);
      const checking = await loaded(h.processOn(), gameId);
      await typing.submit(somebody(ana), letter(0, "A"));
      await checking.submit(somebody(bo), check());
      const [first, second] =
        saved === "the letter" ? [typing, checking] : [checking, typing];

      await first.drain();
      await expect(second.drain()).rejects.toBeInstanceOf(AnotherWriterError);

      const game = await h.kept(gameId);
      expect(game.letters[0]).toBe(saved === "the letter" ? "A" : "Z");
      expectWhole(game);
    },
  );

  it("INV-3: a finish that is refused is told to nobody", async () => {
    const gameId = await h.room();
    const first = await loaded(h.processOn(), gameId);
    const second = await loaded(h.processOn(), gameId);
    const there = somebody(bo);
    second.addConnection(there);
    await first.submit(somebody(ana), letter(0, "Z"));
    await first.drain();

    for (const cell of [0, 1, 2, 3])
      await second.submit(there, letter(cell, "ABCD"[cell]!));
    await expect(second.submit(there, letter(4, "E"))).rejects.toBeInstanceOf(
      AnotherWriterError,
    );

    expect(there.frames.map((frame) => frame.type)).not.toContain(
      "gameCompleted",
    );
    expect(await h.kept(gameId)).toMatchObject({
      status: "ongoing",
      lastSeq: 1,
    });
  });

  it("INV-4: ending a game that another process has saved is refused, and works when it is asked again", async () => {
    const gameId = await h.room();
    const process = h.processOn();
    const behind = await loaded(process, gameId);
    const other = await loaded(h.processOn(), gameId);
    await other.submit(somebody(bo), letter(0, "A"));
    await other.drain();

    await expect(behind.abandon(ana)).rejects.toBeInstanceOf(
      AnotherWriterError,
    );
    await expect(behind.abandon(ana)).rejects.toThrow();
    await (await loaded(process, gameId)).abandon(ana);

    expect(await h.kept(gameId)).toMatchObject({
      status: "abandoned",
      letters: ["A", null, null, null, null],
      lastSeq: 2,
    });
  });
});

/**
 * A process whose next commit goes wrong: it lands and only its answer is lost, or it never arrives.
 * Everything after is as it should be.
 */
function processLosing(what: "the answer" | "the commit"): ActorRegistry {
  let lost = false;
  const connect = async () => {
    const client = await h.pool.connect();
    const query = async (text: string, values?: unknown[]) => {
      if (text !== "commit" || lost) return client.query(text, values);
      lost = true;
      await client.query(what === "the answer" ? "commit" : "rollback");
      throw new Error("Connection terminated unexpectedly");
    };
    return { query, release: () => client.release() };
  };
  return h.processOn({
    on: {
      connect,
      query: (text: string, values?: unknown[]) => h.pool.query(text, values),
    } as unknown as Pool,
  });
}

describe("INV-5: a save that is tried again", () => {
  it.each(["the answer", "the commit"] as const)(
    "passes when %s was lost, with what was typed since, and the room stays",
    async (what) => {
      const gameId = await h.room();
      const actor = await loaded(processLosing(what), gameId);
      const there = somebody(ana);
      actor.addConnection(there);
      await actor.submit(there, letter(0, "A"));
      await expect(actor.drain()).rejects.toThrow("Connection terminated");
      expect(there.closes).toEqual([]);

      await actor.submit(there, letter(1, "B"));
      await actor.drain();
      await actor.submit(there, letter(2, "C"));
      await actor.drain();

      const game = await h.kept(gameId);
      expect(game.letters).toEqual(["A", "B", "C", null, null]);
      expectWhole(game);
    },
  );

  it("is refused when another process took the same seq with the same command", async () => {
    const gameId = await h.room();
    const first = await loaded(processLosing("the commit"), gameId);
    const second = await loaded(h.processOn(), gameId);
    // Their app sent the letter to one process, lost the connection, and sent it again to the other.
    const sentTwice = letter(0, "A");
    await first.submit(somebody(ana), sentTwice);
    await expect(first.drain()).rejects.toThrow("Connection terminated");
    await second.submit(somebody(ana), sentTwice);
    await second.drain();

    await first.submit(somebody(ana), letter(1, "B"));
    await expect(first.drain()).rejects.toBeInstanceOf(AnotherWriterError);

    const game = await h.kept(gameId);
    expect(game.letters).toEqual(["A", null, null, null, null]);
    expectWhole(game);
  });

  it("is refused when its first try landed and another process has gone on from there", async () => {
    const gameId = await h.room();
    const first = await loaded(processLosing("the answer"), gameId);
    await first.submit(somebody(ana), letter(0, "A"));
    await expect(first.drain()).rejects.toThrow("Connection terminated");
    const second = await loaded(h.processOn(), gameId);
    await second.submit(somebody(bo), letter(1, "B"));
    await second.drain();

    await first.submit(somebody(ana), letter(1, "X"));
    await expect(first.drain()).rejects.toBeInstanceOf(AnotherWriterError);

    const game = await h.kept(gameId);
    expect(game.letters).toEqual(["A", "B", null, null, null]);
    expectWhole(game);
  });
});

describe("INV-5: a room that is put to sleep", () => {
  it("stays awake when somebody came, typed and left while the last of it was being written", async () => {
    const gameId = await h.room();
    const process = h.processOn({ passivateAfterMs: 0 });
    const actor = await loaded(process, gameId);
    const visitor = somebody(ana);
    // A visit to be written, which putting the room to sleep waits for.
    actor.addConnection(visitor);
    actor.removeConnection(visitor);
    const client = await h.admin.connect();
    await client.query("begin");
    await client.query("lock table room_stays");
    const swept = process.sweep();
    await waitFor(async () => {
      const waiting = await h.admin.query(
        "select from pg_locks where not granted and relation = 'room_stays'::regclass",
      );
      expect(waiting.rows).toHaveLength(1);
    });
    actor.addConnection(visitor);
    await actor.submit(visitor, letter(0, "A"));
    actor.removeConnection(visitor);
    await client.query("rollback");
    client.release();

    expect(await swept).toBe(0);
    expect(await process.sweep()).toBe(1);
    expect((await h.kept(gameId)).letters[0]).toBe("A");
  });
});

const serverWith = (flushEventThreshold: number) =>
  createSessionServer({
    authPort: h.auth,
    pool: h.pool,
    actorOptions: { flushIntervalMs: 600_000, flushEventThreshold },
  });

// Before the processes could say who has a game, two could have one (one-process.integration.test.ts has them
// since). The first deploy after that is such a time, and so is any on a database without its tables.
describe("INV-7: two servers that cannot say who has a game, with somebody on each", () => {
  it("sends whoever is on the second back for the stored board, and says so in the log", () =>
    h.beforeHolders(async () => {
      const errors = vi.spyOn(console, "error").mockReturnValue(undefined);
      const gameId = await h.room();
      const [old, next] = [await serverWith(1), await serverWith(1)];
      try {
        const onOld = await h.comeIn(old, gameId, ana);
        const onNext = await h.comeIn(next, gameId, bo);
        onOld.send(letter(0, "A"));
        await waitFor(async () =>
          expect((await h.kept(gameId)).lastSeq).toBe(1),
        );
        onNext.send(letter(1, "X"));

        // 1001 is the close every client connects again after (PROTOCOL.md §2).
        await onNext.closed();
        expect(onNext.closedWith()).toBe(1001);
        expect(errors.mock.calls.flat().filter(isAnotherWriter)).toHaveLength(
          1,
        );
        const again = await h.comeIn(next, gameId, bo);
        expect(again.letters).toEqual(["A", null, null, null, null]);
        again.send(letter(1, "B"));
        await waitFor(async () =>
          expect((await h.kept(gameId)).lastSeq).toBe(2),
        );

        // The new server has the game now, so the old one is the second.
        onOld.send(letter(2, "Y"));
        await onOld.closed();
        expect(onOld.closedWith()).toBe(1001);
        expect(again.closedWith()).toBeNull();

        const game = await h.kept(gameId);
        expect(game.letters).toEqual(["A", "B", null, null, null]);
        expectWhole(game);
      } finally {
        await old.close();
        await next.close();
      }
    }));
});
const isAnotherWriter = (logged: unknown) =>
  logged instanceof AnotherWriterError;

/** A room that has a stored row, so that it can be held. */
async function roomWithALetter(): Promise<string> {
  const gameId = await h.room();
  const before = await loaded(h.processOn(), gameId);
  await before.submit(somebody(bo), letter(0, "A"));
  await before.drain();
  return gameId;
}

describe("INV-5: a server that is stopping loses no letter it told a room about", () => {
  it("takes nothing more in a room it has saved, while it still saves another", async () => {
    const server = await serverWith(1_000);
    const [saved, held] = [await h.room(), await roomWithALetter()];
    // Rooms are saved in the order they were opened.
    const early = await h.comeIn(server, saved, ana);
    const late = await h.comeIn(server, held, bo);
    early.send(letter(0, "A"));
    late.send(letter(1, "B"));
    await waitFor(() => {
      expect(early.got("cellSet")).toHaveLength(1);
      expect(late.got("cellSet")).toHaveLength(1);
    });

    const { stopped } = await h.whileHeld(held, async () => {
      const stopped = server.drain();
      await waitFor(async () => expect((await h.kept(saved)).lastSeq).toBe(1));
      early.send(letter(1, "B"));
      await early.heard();
      return { stopped };
    });
    await stopped;

    expect((await h.kept(saved)).lastSeq).toBe(early.got("cellSet").length);
    expect((await h.kept(held)).lastSeq).toBe(2);
    await early.closed();
    expect(early.closedWith()).toBe(1001);
  });

  it("lets nobody in once it has begun to stop, whose letters it would not save", async () => {
    const server = await serverWith(1_000);
    const [fresh, held] = [await h.room(), await roomWithALetter()];
    const late = await h.comeIn(server, held, bo);
    late.send(letter(1, "B"));
    await waitFor(() => expect(late.got("cellSet")).toHaveLength(1));
    // Their socket is open, and their hello is still on its way.
    const arriving = await socketOn(server, fresh);

    const { stopped } = await h.whileHeld(held, async () => {
      const stopped = server.drain();
      arriving.send(await h.hello(ana));
      await waitFor(() =>
        expect(
          arriving.closedWith() ?? arriving.got("welcome").length,
        ).toBeTruthy(),
      );
      return { stopped };
    });
    await stopped;

    expect(arriving.got("welcome")).toEqual([]);
    expect(arriving.closedWith()).toBe(1001);
  });
});
