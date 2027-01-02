// A game belongs to one process at a time (DESIGN.md §9; INV-7). Two whole servers on one database are what a
// deploy has for a few seconds: the old one has the game, and the new one is who people reach. Against a real
// Postgres as the crossy_session role. No silent skips: without a container runtime the suite fails.

import { createHash, randomBytes } from "node:crypto";
import type {
  ClientMessage,
  ErrorMessage,
  WelcomeMessage,
} from "@crossy/protocol";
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
import { createSessionServer } from "./server";
import type { SessionServer, SessionServerConfig } from "./server";
import { standingClock } from "./testing/clock";
import {
  BOOT_TIMEOUT_MS,
  ana,
  bo,
  expectWhole,
  letter,
  socketOn,
  startHarness,
} from "./testing/processes.test-util";
import type { Harness } from "./testing/processes.test-util";

const BEARER = "one-process-test-bearer";

let h: Harness;
beforeAll(async () => {
  h = await startHarness();
}, BOOT_TIMEOUT_MS);
afterAll(() => h.stop(), 60_000);

const running: SessionServer[] = [];
afterEach(async () => {
  // One that has stopped refuses to be closed.
  await Promise.allSettled(running.splice(0).map((server) => server.close()));
  vi.restoreAllMocks();
});

/** A server that saves nothing until it is told to, or stops. */
async function start(
  more: Partial<SessionServerConfig> = {},
): Promise<SessionServer> {
  const server = await createSessionServer({
    authPort: h.auth,
    pool: h.pool,
    actorOptions: { flushIntervalMs: 600_000, flushEventThreshold: 1_000 },
    internalBearer: BEARER,
    ...more,
  });
  running.push(server);
  return server;
}

type Socket = Awaited<ReturnType<typeof socketOn>>;

/** Say hello to a server, and come back once it has read that. */
async function ask(
  server: SessionServer,
  gameId: string,
  hello: ClientMessage,
): Promise<Socket> {
  const socket = await socketOn(server, gameId);
  socket.send(hello);
  await socket.heard();
  return socket;
}

/** The letters somebody is welcomed with, once they are. */
async function welcomed(socket: Socket): Promise<(string | null)[]> {
  await waitFor(() =>
    expect({
      welcomes: socket.got("welcome").length,
      errors: socket.got("error"),
      closedWith: socket.closedWith(),
    }).toEqual({ welcomes: 1, errors: [], closedWith: null }),
  );
  const { board } = socket.got("welcome")[0] as WelcomeMessage;
  return board.cells.map((cell) => cell.v);
}

/** Ana types these on a server that has the game, from the first square on, and is told of each. */
async function types(socket: Socket, letters: string): Promise<void> {
  const before = socket.got("cellSet").length;
  [...letters].forEach((value, cell) => socket.send(letter(cell, value)));
  await waitFor(() =>
    expect(socket.got("cellSet")).toHaveLength(before + letters.length),
  );
}

/** A TV that Ana has paired with a room, as the API writes it down. */
async function screen(
  gameId: string,
): Promise<{ hello: ClientMessage; seatId: string }> {
  const token = randomBytes(32).toString("base64url");
  const { rows } = await h.admin.query<{ seat_id: string }>(
    `insert into screen_seats
       (game_id, paired_by, pairer_joined_at, token_hash, created_at, expires_at)
     select game_id, user_id, joined_at, $3, now(), now() + interval '12 hours'
       from memberships where game_id = $1 and user_id = $2
     returning seat_id`,
    [gameId, ana, createHash("sha256").update(token, "ascii").digest("hex")],
  );
  return {
    seatId: rows[0]!.seat_id,
    hello: { type: "hello", protocolVersion: 1, seat: token },
  };
}

const post = (server: SessionServer, path: string, body: object) =>
  fetch(`${server.url.replace("ws:", "http:")}/internal/games/${path}`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${BEARER}`,
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  });

describe("INV-7: somebody who comes in while another process has the game", () => {
  it.each(["solver", "spectator", "screen"] as const)(
    "waits, a %s too, and is welcomed with every letter once that one has stopped",
    async (who) => {
      const gameId = await h.room(who === "spectator" ? who : "solver");
      const [old, next] = [await start(), await start()];
      const onOld = await h.comeIn(old, gameId, ana);
      await types(onOld, "AB");

      const hello =
        who === "screen" ? (await screen(gameId)).hello : await h.hello(bo);
      const waiting = await ask(next, gameId, hello);
      // Who is in the room goes on as if nothing were the matter.
      await types(onOld, "ABC");
      expect(waiting.got("welcome")).toEqual([]);

      await old.drain();
      expect(await welcomed(waiting)).toEqual(["A", "B", "C", null, null]);
      await onOld.closed();
      expect(onOld.closedWith()).toBe(1001);

      const again = await h.comeIn(next, gameId, ana);
      expect(again.letters).toEqual(["A", "B", "C", null, null]);
      await types(again, "ABCD");
      await next.drain();
      const game = await h.kept(gameId);
      expect(game.letters).toEqual(["A", "B", "C", "D", null]);
      expectWhole(game);
    },
  );

  it("is not taken for somebody who has gone, though their app says nothing for twenty seconds (PROTOCOL.md §9)", async () => {
    const gameId = await h.room();
    const hello = await h.hello(bo);
    const clock = standingClock();
    const [old, next] = [await start(), await start()];
    const onOld = await socketOn(old, gameId);
    onOld.send(await h.hello(ana));
    await clock.until(() => onOld.got("welcome").length === 1);
    const waiting = await socketOn(next, gameId);
    waiting.send(hello);
    await clock.advance(19_000);
    expect(waiting.closedWith()).toBeNull();

    const stopped = old.drain();
    await clock.until(
      () =>
        waiting.got("welcome").length === 1 || waiting.closedWith() !== null,
      50,
    );
    expect(waiting.closedWith()).toBeNull();
    await stopped;
  });

  it("is sent back to try again when it takes too long", async () => {
    const gameId = await h.room();
    const [old, next] = [
      await start(),
      await start({ holdOptions: { waitMs: 50, askEveryMs: 10 } }),
    ];
    const onOld = await h.comeIn(old, gameId, ana);
    const waiting = await ask(next, gameId, await h.hello(bo));
    await waiting.closed();
    expect(waiting.closedWith()).toBe(1001);
    expect(waiting.got("welcome")).toEqual([]);
    await types(onOld, "A");
  });

  it("is let in at once when that process has ended on a fault, without what it had not saved", async () => {
    const gameId = await h.room();
    const [old, next] = [await start(), await start()];
    const onOld = await h.comeIn(old, gameId, ana);
    await types(onOld, "A");
    const waiting = await ask(next, gameId, await h.hello(bo));
    await old.abandonGames();
    expect(await welcomed(waiting)).toEqual([null, null, null, null, null]);
  });

  it("INV-8: is refused when they were removed while they waited", async () => {
    const gameId = await h.room();
    const [old, next] = [await start(), await start()];
    await h.comeIn(old, gameId, ana);
    const waiting = await ask(next, gameId, await h.hello(bo));
    await h.admin.query(
      "delete from memberships where game_id = $1 and user_id = $2",
      [gameId, bo],
    );
    await h.admin.query(
      "insert into game_denylist (game_id, user_id) values ($1, $2)",
      [gameId, bo],
    );
    await old.drain();
    await waiting.closed();
    expect(waiting.got("welcome")).toEqual([]);
    expect((waiting.got("error")[0] as ErrorMessage).code).toBe("DENIED");
  });

  it("§12b: a screen that was disconnected while it waited is refused", async () => {
    const gameId = await h.room();
    const [old, next] = [await start(), await start()];
    await h.comeIn(old, gameId, ana);
    const { hello, seatId } = await screen(gameId);
    const waiting = await ask(next, gameId, hello);
    await h.admin.query(
      "update screen_seats set revoked_at = now() where seat_id = $1",
      [seatId],
    );
    await old.drain();
    await waiting.closed();
    expect(waiting.got("welcome")).toEqual([]);
    expect((waiting.got("error")[0] as ErrorMessage).code).toBe("DENIED");
  });

  it("is sent on when the process they wait at stops first, which does not wait with them", async () => {
    const gameId = await h.room();
    const [old, next] = [await start(), await start()];
    const onOld = await h.comeIn(old, gameId, ana);
    const waiting = await ask(next, gameId, await h.hello(bo));
    await next.drain();
    await waiting.closed();
    expect(waiting.closedWith()).toBe(1001);
    await types(onOld, "A");
  });
});

describe("a stop has an end, and says how it went", () => {
  it("INV-5: saves several rooms at once, so that one that waits holds up no other, and counts them", async () => {
    const [old, next] = [await start(), await start()];
    const rooms = [await h.room(), await h.room(), await h.room()];
    // The first has a stored row, which can be held.
    await h.admin.query(
      `insert into game_state (game_id, board) values ($1, '{"cells":[]}')`,
      [rooms[0]],
    );
    for (const gameId of rooms)
      await types(await h.comeIn(old, gameId, ana), "A");
    const { stopped } = await h.whileHeld(rooms[0]!, async () => {
      const stopped = old.drain();
      for (const gameId of rooms.slice(1))
        expect((await h.comeIn(next, gameId, bo)).letters[0]).toBe("A");
      return { stopped };
    });
    expect(await stopped).toEqual({ saved: 3, failed: 0, givenBack: 3 });
  });

  it("is over in time when the database no longer answers, and the rooms are counted as failed", async () => {
    vi.spyOn(console, "error").mockReturnValue(undefined);
    let isSilent = false;
    const never = () => new Promise(() => undefined);
    const pool = new Proxy(h.pool, {
      get: (target, key) => {
        if (isSilent && (key === "query" || key === "connect")) return never;
        const value = Reflect.get(target, key) as unknown;
        return typeof value === "function"
          ? (value.bind(target) as unknown)
          : value;
      },
    });
    const server = await start({ pool, stopWaitsMs: { rooms: 50, rest: 50 } });
    const socket = await h.comeIn(server, await h.room(), ana);
    await types(socket, "A");
    isSilent = true;
    expect(await server.drain()).toEqual({ saved: 0, failed: 1, givenBack: 0 });
    await socket.closed();
  });

  it("does not wait for the goodbye of an app that is asleep", async () => {
    const server = await start({ stopWaitsMs: { rooms: 5_000, rest: 50 } });
    const gameId = await h.room();
    const asleep = await h.comeIn(server, gameId, ana);
    await types(asleep, "A");
    asleep.sleep();
    expect(await server.drain()).toEqual({ saved: 1, failed: 0, givenBack: 1 });
    expect((await h.kept(gameId)).letters[0]).toBe("A");
  });

  it("says that somebody waited for a game, for how long, and whether they got in", async () => {
    const logged = vi.spyOn(console, "log").mockReturnValue(undefined);
    const lines = () =>
      logged.mock.calls.map(String).filter((line) => line.includes("waitedMs"));
    const gameId = await h.room();
    const [old, next] = [await start(), await start()];
    const short = await start({ holdOptions: { waitMs: 30, askEveryMs: 10 } });
    await h.comeIn(old, gameId, ana);
    await (await ask(short, gameId, await h.hello(bo))).closed();
    expect(lines()).toEqual([
      expect.stringMatching(
        new RegExp(`^session: .*game=${gameId} waitedMs=\\d+ gotIn=false$`),
      ),
    ]);

    const waiting = await ask(next, gameId, await h.hello(bo));
    await old.drain();
    await welcomed(waiting);
    expect(lines()[1]).toMatch(/waitedMs=\d+ gotIn=true$/);
    // Nobody waited for a game that no process had.
    await h.comeIn(next, await h.room(), ana);
    expect(lines()).toHaveLength(2);
  });
});

describe("the API's calls, while another process has the game", () => {
  /** A room that the old server has, with a letter typed and not saved, and the server that is asked. */
  async function overlap(more: Partial<SessionServerConfig> = {}) {
    const gameId = await h.room();
    const [old, next] = [await start(), await start(more)];
    const onOld = await h.comeIn(old, gameId, ana);
    await types(onOld, "A");
    return { gameId, old, next, onOld };
  }
  const holder = async (gameId: string) =>
    (
      await h.admin.query<{ process_id: string }>(
        "select process_id from game_holders where game_id = $1",
        [gameId],
      )
    ).rows[0]?.process_id;

  it("ending the game waits for it, and keeps the letters", async () => {
    const { gameId, old, next } = await overlap();
    const answer = post(next, `${gameId}/membership-changed`, {
      change: "abandon",
      by: ana,
    });
    await old.drain();
    expect((await answer).status).toBe(200);
    const game = await h.kept(gameId);
    expect(game.status).toBe("abandoned");
    expect(game.letters).toEqual(["A", null, null, null, null]);
  });

  it("ending the game fails when the wait is over, and then never happens", async () => {
    const { gameId, old, next } = await overlap({ abandonWaitMs: 20 });
    const answer = await post(next, `${gameId}/membership-changed`, {
      change: "abandon",
      by: ana,
    });
    expect(answer.status).toBe(500);
    await old.drain();
    const again = await h.comeIn(next, gameId, ana);
    expect(again.letters[0]).toBe("A");
    expect(again.got("gameAbandoned")).toEqual([]);
    expect((await h.kept(gameId)).status).toBe("ongoing");
  });

  it.each<[string, string, object]>([
    ["a removal", "membership-changed", { change: "kick", userId: bo }],
    ["a role", "membership-changed", { change: "role", userId: bo }],
    ["a colour", "membership-changed", { change: "colour", userId: ana }],
    ["a phone that follows", "live-activity-registered", { userId: ana }],
  ])(
    "%s is answered at once, and takes the game from nobody",
    async (_, call, body) => {
      const { gameId, next, onOld } = await overlap();
      const waiting = await ask(next, gameId, await h.hello(bo));
      const before = await holder(gameId);
      expect((await post(next, `${gameId}/${call}`, body)).status).toBe(200);
      expect(waiting.got("welcome")).toEqual([]);
      expect(await holder(gameId)).toBe(before);
      await types(onOld, "AB");
    },
  );

  it("who is here is answered at once, for a game that is waited for too", async () => {
    const { gameId, next } = await overlap();
    await ask(next, gameId, await h.hello(bo));
    const answer = await post(next, "presence", { gameIds: [gameId] });
    expect(await answer.json()).toEqual({ here: { [gameId]: [] } });
  });

  it("a phone that follows a game nobody has open takes it for nobody", async () => {
    const gameId = await h.room();
    const server = await start();
    await post(server, `${gameId}/live-activity-registered`, { userId: ana });
    expect(await holder(gameId)).toBeUndefined();
  });
});

describe("a deploy in either order", () => {
  it("runs as before on a database that has no tables for this yet, and waits from then on", async () => {
    const gameId = await h.room();
    const server = await start();
    await h.beforeHolders(async () => {
      const early = await h.comeIn(server, gameId, ana);
      await types(early, "AB");
      const other = await start();
      await h.comeIn(other, gameId, bo);
      await server.drain();
    });
    const game = await h.kept(gameId);
    expect(game.letters).toEqual(["A", "B", null, null, null]);
    expectWhole(game);

    const [old, next] = [await start(), await start()];
    await types(await h.comeIn(old, gameId, ana), "ABC");
    const waiting = await ask(next, gameId, await h.hello(bo));
    await old.drain();
    expect(await welcomed(waiting)).toEqual(["A", "B", "C", null, null]);
  });
});
