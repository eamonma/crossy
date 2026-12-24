// Asking for a puzzle and waiting for it (PROTOCOL.md section 12e): what each person in a waiting room is
// sent, what the words are to anyone else, and who may do what.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { SLOP_LIMITS } from "@crossy/protocol";
import type { MePayload } from "../identity/me";
import { landFinished } from "./landing";
import {
  BOOT_TIMEOUT_MS,
  DAY,
  errorOf,
  HOUR,
  MASK,
  MINUTE,
  startHarness,
  TITLE,
  tokenOf,
  WORDS,
} from "./testing";
import type { Harness, Person } from "./testing";
import { tidySlop } from "./upkeep";

let h: Harness;
let mara: Person;
let ivo: Person;
beforeAll(async () => {
  h = await startHarness();
}, BOOT_TIMEOUT_MS);
afterAll(() => h.stop(), 60_000);
beforeEach(async () => {
  await h.admin.query("delete from slop_rooms");
  h.events.length = 0;
  await h.maker.beat();
  mara = await h.person("Mara Lindqvist");
  ivo = await h.person("Ivo", []);
});

/** Mara's waiting room, with Ivo in it. */
async function together(more: object = {}) {
  const wait = await h.ask(mara, more);
  h.wait(1_000);
  expect((await h.join(ivo, wait)).status).toBe(200);
  return wait;
}

describe("asking", () => {
  it("opens a waiting room with the ask in it", async () => {
    const wait = await h.ask(mara, { words: `  ${WORDS} ` });
    expect(wait).toMatchObject({
      link: expect.stringMatching(
        /^https:\/\/crossy\.party\/slop\/[A-Za-z0-9_-]{22}$/,
      ),
      host: mara.id,
      people: [
        {
          userId: mara.id,
          name: "Mara Lindqvist",
          avatarUrl: `https://pictures.test/${mara.id}.png`,
          here: true,
          start: null,
        },
      ],
      ask: {
        size: 9,
        level: "easy",
        state: "queued",
        ahead: 0,
        words: WORDS,
        wordsPrivate: false,
        usuallySeconds: null,
        askedAt: new Date(h.clock.now).toISOString(),
      },
      gameId: null,
    });
    expect(h.events).toEqual([
      {
        distinctId: mara.id,
        event: "slop_asked",
        properties: { askId: wait.ask.askId, size: 9, level: "easy" },
      },
    ]);
  });

  it("the same words again within a minute are the first press, answered with that waiting room", async () => {
    const wait = await h.ask(mara);
    h.wait(30_000);
    const again = await h.ok<typeof wait>(
      mara,
      "POST",
      "/slop/rooms",
      { words: WORDS, size: 9, level: "easy" },
      200,
    );
    expect(again.waitingRoomId).toBe(wait.waitingRoomId);
    expect(h.events).toHaveLength(1);
    for (const other of [
      { words: "shrimp law", size: 9, level: "easy" },
      { words: WORDS, size: 15, level: "easy" },
      { words: WORDS, size: 9, level: "hard" },
    ])
      expect(
        await errorOf(await h.call(mara, "POST", "/slop/rooms", other)),
      ).toEqual({
        status: 409,
        error: "SLOP_RUNNING",
        waitingRoomId: wait.waitingRoomId,
      });
    h.wait(31_000);
    await h.maker.beat();
    expect(
      (
        await h.call(mara, "POST", "/slop/rooms", {
          words: WORDS,
          size: 9,
          level: "easy",
        })
      ).status,
    ).toBe(409);
  });

  it("two presses at one moment are one ask", async () => {
    const press = () =>
      h.call(mara, "POST", "/slop/rooms", {
        words: WORDS,
        size: 9,
        level: "easy",
      });
    const answers = await Promise.all([press(), press(), press()]);
    expect(answers.map((a) => a.status).sort()).toEqual([200, 200, 201]);
    const ids = await Promise.all(
      answers.map(
        async (a) =>
          ((await a.json()) as { waitingRoomId: string }).waitingRoomId,
      ),
    );
    expect(new Set(ids).size).toBe(1);
    expect(await h.rows("select 1 from slop_rooms")).toHaveLength(1);
  });

  it("the next try goes in the same waiting room, and nobody is dropped", async () => {
    const wait = await together();
    const path = `/slop/rooms/${wait.waitingRoomId}/asks`;
    const next = { words: "shrimp law", size: 15, level: "hard" };
    expect(await errorOf(await h.call(mara, "POST", path, next))).toMatchObject(
      {
        error: "SLOP_RUNNING",
      },
    );
    // The maker has said that it failed and nobody has looked since. That is enough.
    await h.maker.fail(wait.ask.askId, "noCrossword");
    const again = await h.ok<typeof wait>(mara, "POST", path, next, 200);
    expect(again).toMatchObject({
      waitingRoomId: wait.waitingRoomId,
      link: wait.link,
      ask: { state: "queued", words: "shrimp law", size: 15, level: "hard" },
    });
    expect(again.people.map((p) => p.userId)).toEqual([mara.id, ivo.id]);
    expect(again.ask.askId).not.toBe(wait.ask.askId);
  });

  it("words are taken in one form, or said to be too short, too long or not words", async () => {
    for (const [words, no] of [
      ["ox", "short"],
      ["a".repeat(141), "long"],
      ["shrimp\u0000law", "characters"],
      ["shrimp ‮law", "characters"],
    ])
      expect(
        await errorOf(
          await h.call(mara, "POST", "/slop/rooms", {
            words,
            size: 9,
            level: "easy",
          }),
        ),
      ).toEqual({ status: 422, error: "SLOP_WORDS", no });
    for (const body of [{ words: WORDS, size: 11, level: "easy" }, {}, 3])
      expect(
        await errorOf(await h.call(mara, "POST", "/slop/rooms", body)),
      ).toEqual({ status: 400, error: "VALIDATION" });
  });

  it("ten asks in ten minutes, the two routes together", async () => {
    const wait = await h.ask(mara);
    const body = { words: WORDS, size: 9, level: "easy" };
    for (let i = 0; i < 9; i += 1)
      await h.call(
        mara,
        "POST",
        i % 2 === 0 ? "/slop/rooms" : `/slop/rooms/${wait.waitingRoomId}/asks`,
        body,
      );
    const res = await h.call(mara, "POST", "/slop/rooms", body);
    expect(res.headers.get("retry-after")).toMatch(/^\d+$/);
    expect(await errorOf(res)).toEqual({ status: 429, error: "RATE_LIMITED" });
  });
});

describe("when nothing new is made", () => {
  const body = { words: WORDS, size: 9, level: "easy" };

  it("the maker silent for over a minute: a new ask is refused, and what is being made goes on", async () => {
    const wait = await together();
    const sam = await h.person("Sam");
    await h.maker.beat(h.clock.now - MINUTE);
    const theirs = await h.ask(sam);
    await h.ok(sam, "DELETE", `/slop/rooms/${theirs.waitingRoomId}/ask`);
    await h.maker.beat(h.clock.now - MINUTE - 1);
    expect(
      await errorOf(await h.call(sam, "POST", "/slop/rooms", body)),
    ).toEqual({ status: 503, error: "SLOP_CLOSED" });
    expect((await h.look(ivo, wait.waitingRoomId)).ask.state).toBe("queued");
    // Pressing twice still finds the first.
    expect((await h.call(mara, "POST", "/slop/rooms", body)).status).toBe(200);

    await h.admin.query("delete from slop_maker");
    expect(
      await errorOf(await h.call(sam, "POST", "/slop/rooms", body)),
    ).toEqual({ status: 503, error: "SLOP_CLOSED" });
    expect(await h.rows("select 1 from slop_rooms")).toHaveLength(2);
  });

  it("the flag slopmaking off: closed, and the one being made finishes", async () => {
    const wait = await h.ask(mara);
    const zoe = await h.person("Zoe", ["slop"]);
    expect(
      await errorOf(await h.call(zoe, "POST", "/slop/rooms", body)),
    ).toEqual({ status: 503, error: "SLOP_CLOSED" });
    await h.maker.finish(wait.ask.askId);
    expect((await h.look(mara, wait.waitingRoomId)).gameId).not.toBeNull();
  });

  it("a line as long as the day's money holds: one more is refused until an ask ends", async () => {
    // How many can wait by number alone is limits.test.ts's: what they hold runs out first.
    const most = Math.floor(SLOP_LIMITS.dayUsd / SLOP_LIMITS.puzzleUsd);
    const waits = [];
    for (let i = 0; i < most; i += 1) {
      waits.push(await h.ask(await h.person(`P${i}`)));
      h.wait(100);
    }
    expect(
      await errorOf(await h.call(mara, "POST", "/slop/rooms", body)),
    ).toEqual({ status: 503, error: "SLOP_BUSY" });
    expect(waits.map((w) => w.ask.ahead)).toEqual([0, 1, 2, 3, 4, 5]);
    await h.maker.fail(waits[0]!.ask.askId, "unfinished");
    await landFinished(h.deps, new Date(h.clock.now));
    await h.maker.save(waits[1]!.ask.askId, {});
    // One being made is not in the line.
    expect((await h.ask(mara)).ask.ahead).toBe(4);
  });

  it("nothing at all with the flags off, for a person without them", async () => {
    const { features } = await h.ok<MePayload>(ivo, "GET", "/me");
    expect(features).toEqual([]);
    const nowhere = await h.call(ivo, "POST", "/no/such/route", body);
    const wait = await together();
    for (const path of [
      "/slop/rooms",
      `/slop/rooms/${wait.waitingRoomId}/asks`,
    ]) {
      const res = await h.call(ivo, "POST", path, body);
      expect(res.status).toBe(404);
      expect(await res.text()).toBe(await nowhere.clone().text());
    }
    expect(await h.rows("select 1 from slop_asks")).toHaveLength(1);

    const all = await h.ok<MePayload>(mara, "GET", "/me");
    expect(all.features).toEqual(["slop", "slopmaking"]);
    const guest = await h.person("Guest", "guest");
    expect(
      await errorOf(await h.call(guest, "POST", "/slop/rooms", body)),
    ).toEqual({ status: 403, error: "FULL_ACCOUNT_REQUIRED" });
  });
});

describe("who may read and do what", () => {
  it("a waiting room that does not exist and one the caller is not in are answered alike", async () => {
    const wait = await h.ask(mara);
    const answers = [];
    for (const id of [wait.waitingRoomId, randomUUID(), "not-an-id"])
      for (const [method, path, body] of [
        ["GET", ""],
        ["PATCH", "/me", { start: 1 }],
        ["DELETE", "/ask"],
      ] as const)
        answers.push(
          await errorOf(
            await h.call(ivo, method, `/slop/rooms/${id}${path}`, body),
          ),
        );
    for (const answer of answers)
      expect(answer).toEqual({ status: 404, error: "SLOP_NOT_FOUND" });
    expect(
      (await h.call(null, "GET", `/slop/rooms/${wait.waitingRoomId}`)).status,
    ).toBe(401);
  });

  it("only who opened it stops it or asks again", async () => {
    const wait = await together();
    const zoe = await h.person("Zoe");
    await h.join(zoe, wait);
    for (const [method, path, body] of [
      ["DELETE", "ask", undefined],
      ["POST", "asks", { words: "shrimp law", size: 9, level: "easy" }],
    ] as const)
      expect(
        await errorOf(
          await h.call(
            zoe,
            method,
            `/slop/rooms/${wait.waitingRoomId}/${path}`,
            body,
          ),
        ),
      ).toEqual({ status: 403, error: "FORBIDDEN" });
    expect((await h.look(mara, wait.waitingRoomId)).ask.state).toBe("queued");
  });

  it("stopping it: everyone reads stopped, and a second press changes nothing", async () => {
    const wait = await together();
    await h.maker.settled(wait.ask.askId);
    h.events.length = 0;
    h.wait(4_000);
    const path = `/slop/rooms/${wait.waitingRoomId}/ask`;
    const stopped = await h.ok<typeof wait>(
      mara,
      "DELETE",
      path,
      undefined,
      200,
    );
    expect(stopped.ask).toMatchObject({
      state: "stopped",
      title: null,
      mask: null,
      words: WORDS,
    });
    await h.ok(mara, "DELETE", path, undefined, 200);
    expect((await h.look(ivo, wait.waitingRoomId)).ask).toMatchObject({
      state: "stopped",
      words: WORDS,
    });
    expect(h.events).toEqual([
      {
        distinctId: mara.id,
        event: "slop_ended",
        properties: {
          askId: wait.ask.askId,
          size: 9,
          level: "easy",
          how: "stopped",
          seconds: 5,
        },
      },
    ]);
  });
});

describe("what is shown as it is made", () => {
  it("each stage, to a friend", async () => {
    const wait = await together();
    const id = wait.ask.askId;
    const seen = async () => (await h.look(ivo, wait.waitingRoomId)).ask;
    expect(await seen()).toMatchObject({ state: "queued", words: null });
    await h.maker.save(id, {});
    expect(await seen()).toMatchObject({ state: "words", words: null });
    await h.maker.save(id, { checked: true, title: TITLE });
    expect(await seen()).toMatchObject({ words: WORDS, title: TITLE });
    const patterns = Array.from({ length: 12 }, (_, i) => ({
      n: i + 1,
      mask: MASK,
    }));
    await h.maker.save(id, { state: "grid", checked: true, patterns });
    const grid = await seen();
    expect(grid.tries.map((t) => t.n)).toEqual([5, 6, 7, 8, 9, 10, 11, 12]);
    expect(grid.mask).toBeNull();
    await h.maker.settled(id, { patterns });
    expect(await seen()).toMatchObject({
      state: "clues",
      tries: [],
      mask: MASK,
      entries: 30,
    });
    await h.maker.save(id, { state: "checks" });
    expect((await seen()).state).toBe("checks");
  });

  it("who is here, and who has gone quiet", async () => {
    const wait = await together();
    const here = async (who: Person) =>
      (await h.look(who, wait.waitingRoomId)).people.map((p) => p.here);
    h.wait(10_000);
    // Ivo last asked ten seconds ago.
    expect(await here(mara)).toEqual([true, true]);
    h.wait(1_000);
    expect(await here(mara)).toEqual([true, false]);
    expect(await here(ivo)).toEqual([true, true]);
    expect(await here(mara)).toEqual([true, true]);
  });

  it("when somebody was last seen is written at most every five seconds", async () => {
    const wait = await h.ask(mara);
    const seen = async () => {
      await h.look(mara, wait.waitingRoomId);
      const [row] = await h.rows<{ seen_at: Date }>(
        "select seen_at from slop_people where user_id = $1",
        [mara.id],
      );
      return h.clock.now - row!.seen_at.getTime();
    };
    h.wait(4_000);
    expect(await seen()).toBe(4_000);
    h.wait(1_000);
    expect(await seen()).toBe(0);
  });

  it("answers 304 to a tag that still holds, and everything else is no-store", async () => {
    const wait = await together();
    const path = `/slop/rooms/${wait.waitingRoomId}`;
    const first = await h.call(ivo, "GET", path);
    expect(first.headers.get("cache-control")).toBe("private, no-cache");
    const tag = first.headers.get("etag")!;
    const again = await h.call(ivo, "GET", path, undefined, {
      "if-none-match": `W/${tag}`,
    });
    expect([again.status, await again.text()]).toEqual([304, ""]);
    await h.maker.save(wait.ask.askId, {});
    const moved = await h.call(ivo, "GET", path, undefined, {
      "if-none-match": tag,
    });
    expect(moved.status).toBe(200);
    for (const res of [
      await h.call(null, "GET", `/slop/link/${tokenOf(wait)}`),
      await h.join(ivo, wait),
      await h.call(ivo, "PATCH", `${path}/me`, { start: null }),
      await h.call(mara, "DELETE", `${path}/ask`),
    ])
      expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("a square to start on: only one of the pattern showing, and only for that pattern", async () => {
    const wait = await together();
    const path = `/slop/rooms/${wait.waitingRoomId}`;
    const start = async (square: number | null) => {
      const res = await h.call(ivo, "PATCH", `${path}/me`, { start: square });
      expect(res.status).toBe(204);
      return (await h.look(mara, wait.waitingRoomId)).people[1]!.start;
    };
    expect(await start(0)).toBeNull();
    await h.maker.settled(wait.ask.askId);
    expect(await start(0)).toBe(0);
    // A black square, and two that are on no board.
    for (const none of [4, 81, 2 ** 40]) expect(await start(none)).toBe(0);
    expect(await start(null)).toBeNull();
    expect(await start(5)).toBe(5);
    expect(
      await errorOf(await h.call(ivo, "PATCH", `${path}/me`, { start: -1 })),
    ).toEqual({ status: 400, error: "VALIDATION" });

    await h.maker.fail(wait.ask.askId, "unfinished");
    const again = await h.ok<typeof wait>(mara, "POST", `${path}/asks`, {
      words: WORDS,
      size: 9,
      level: "easy",
    });
    await h.maker.settled(again.ask.askId);
    const after = await h.look(mara, wait.waitingRoomId);
    expect(after.ask.mask).toEqual(MASK);
    expect(after.people[1]!.start).toBeNull();
  });

  it("how long one usually takes, once five of that size have been made", async () => {
    for (const seconds of [50, 60, 70, 400, 80]) {
      const wait = await h.ask(await h.person("Ask"));
      expect(wait.ask.usuallySeconds).toBeNull();
      h.wait(seconds * 1_000);
      await h.maker.beat();
      await h.maker.finish(wait.ask.askId);
      expect(
        (await h.look(await hostOf(wait.waitingRoomId), wait.waitingRoomId))
          .gameId,
      ).not.toBeNull();
    }
    expect((await h.ask(mara)).ask.usuallySeconds).toBe(70);
    const zoe = await h.person("Zoe");
    expect((await h.ask(zoe, { size: 15 })).ask.usuallySeconds).toBeNull();
  });

  const people = new Map<string, Person>();
  /** Whoever opened a waiting room, to look at it as them. */
  async function hostOf(roomId: string): Promise<Person> {
    const [row] = await h.rows<{ host_id: string }>(
      "select host_id from slop_rooms where room_id = $1",
      [roomId],
    );
    return people.get(row!.host_id)!;
  }
  beforeEach(() => {
    const { person } = h;
    people.clear();
    h.person = async (...args) => {
      const made = await person(...args);
      people.set(made.id, made);
      return made;
    };
    return () => {
      h.person = person;
    };
  });
});

describe("the words are their author's until they are read", () => {
  /** What a friend, a stranger with the link and the person who asked each read now. */
  async function read(wait: Awaited<ReturnType<typeof together>>) {
    const friend = (await h.look(ivo, wait.waitingRoomId)).ask;
    const link = await h.ok<{ words: string | null; wordsPrivate: boolean }>(
      null,
      "GET",
      `/slop/link/${tokenOf(wait)}`,
    );
    const own = (await h.look(mara, wait.waitingRoomId)).ask;
    expect(own.words).toBe(WORDS);
    expect([link.words, link.wordsPrivate]).toEqual([
      friend.words,
      friend.wordsPrivate,
    ]);
    expect(friend.namesSomeone).toBe(false);
    return { friend, own };
  }

  it("a friend reads kept words nowhere, before the game or in it", async () => {
    const wait = await together({ wordsPrivate: true });
    const bodies: string[] = [];
    const listen = async (who: Person | null, method: string, path: string) =>
      void bodies.push(await (await h.call(who, method, path)).text());
    const everywhere = async () => {
      await listen(ivo, "GET", `/slop/rooms/${wait.waitingRoomId}`);
      await listen(null, "GET", `/slop/link/${tokenOf(wait)}`);
      await listen(ivo, "POST", `/slop/link/${tokenOf(wait)}/join`);
    };
    await everywhere();
    await h.maker.settled(wait.ask.askId, { turned: "It turned them." });
    await everywhere();
    const { friend, own } = await read(wait);
    expect(friend).toMatchObject({ wordsPrivate: true, turned: null });
    expect(own.turned).toBe("It turned them.");
    await h.maker.finish(wait.ask.askId);
    const { gameId } = await h.look(ivo, wait.waitingRoomId);
    await everywhere();
    await listen(ivo, "GET", `/games/${gameId}`);
    await listen(ivo, "GET", "/games");
    await h.solve(gameId!);
    await everywhere();
    expect(bodies.length).toBe(14);
    for (const body of bodies) expect(body).not.toContain("pigeon");
    const mine = await h.ok<{ slop: unknown }>(mara, "GET", `/games/${gameId}`);
    expect(mine.slop).toMatchObject({ words: WORDS, wordsPrivate: true });
  });

  it("words that name someone are kept until their author shows them", async () => {
    const wait = await together();
    const { askId } = wait.ask;
    await h.maker.settled(askId, { names_someone: true });
    const kept = await read(wait);
    expect(kept.friend).toMatchObject({ words: null, wordsPrivate: true });
    expect(kept.own.namesSomeone).toBe(true);
    const choose = (wordsPrivate: boolean) =>
      h.ok(mara, "PATCH", `/slop/asks/${askId}`, { wordsPrivate }, 204);
    await choose(false);
    expect((await read(wait)).friend).toMatchObject({
      words: WORDS,
      wordsPrivate: false,
    });
    await choose(true);
    expect((await read(wait)).friend.words).toBeNull();
  });

  it("only the person who asked chooses, and what comes with the gallery is refused", async () => {
    const wait = await together();
    const change = async (who: Person, body: object, id = wait.ask.askId) =>
      errorOf(await h.call(who, "PATCH", `/slop/asks/${id}`, body));
    const none = { status: 404, error: "SLOP_NOT_FOUND" };
    expect(await change(ivo, { wordsPrivate: false })).toEqual(none);
    expect(await change(mara, { wordsPrivate: false }, randomUUID())).toEqual(
      none,
    );
    expect(await change(mara, { wordsPrivate: false }, "x")).toEqual(none);
    expect(await change(mara, {})).toMatchObject({ status: 400 });
    expect(await change(mara, { wordsPrivate: true, onWall: false })).toEqual({
      status: 400,
      error: "VALIDATION",
    });
    expect(await change(mara, { inHouse: true })).toEqual({
      status: 403,
      error: "FORBIDDEN",
    });
    expect((await h.look(mara, wait.waitingRoomId)).ask.wordsPrivate).toBe(
      false,
    );
  });

  it("a refusal looks like a failure to a friend", async () => {
    const refused = await together();
    // The maker read them, and what it read is no friend's business.
    await h.maker.fail(refused.ask.askId, "refused", { checked: true });
    const asFriend = await h.look(ivo, refused.waitingRoomId);
    expect((await h.look(mara, refused.waitingRoomId)).ask).toMatchObject({
      state: "refused",
      why: null,
      words: WORDS,
    });
    expect(asFriend.ask).toMatchObject({ state: "failed", why: "unfinished" });
    const link = await h.ok<object>(
      null,
      "GET",
      `/slop/link/${tokenOf(refused)}`,
    );

    // The same in every field as an ask that failed before its words were read.
    const zoe = await h.person("Zoe");
    const failed = await h.ask(zoe);
    h.wait(1_000);
    await h.join(ivo, failed);
    await h.maker.fail(failed.ask.askId, "unfinished");
    const other = await h.look(ivo, failed.waitingRoomId);
    const alike = (wait: typeof other) => ({
      ...wait.ask,
      askId: "",
      askedAt: "",
    });
    expect(alike(asFriend)).toEqual(alike(other));
    const otherLink = await h.ok<object>(
      null,
      "GET",
      `/slop/link/${tokenOf(failed)}`,
    );
    expect({ ...link, host: "", people: [] }).toEqual({
      ...otherLink,
      host: "",
      people: [],
    });
    expect(
      h.events.filter((e) => e.event === "slop_ended").map((e) => e.properties),
    ).toEqual([
      expect.objectContaining({ how: "failed" }),
      expect.objectContaining({ how: "failed" }),
    ]);
    expect(JSON.stringify(h.events)).not.toContain("refused");
  });
});

describe("the link", () => {
  it("a stranger reads who is waiting by name, whole, with no id and no picture", async () => {
    const wait = await together();
    await h.maker.settled(wait.ask.askId);
    const res = await h.call(null, "GET", `/slop/link/${tokenOf(wait)}`);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({
      state: "waiting",
      host: "Mara Lindqvist",
      people: ["Mara Lindqvist", "Ivo"],
      title: TITLE,
      words: WORDS,
      wordsPrivate: false,
    });
    for (const secret of [mara.id, ivo.id, "pictures.test"])
      expect(text).not.toContain(secret);
  });

  it("no waiting room has it: 404, for reading and for joining", async () => {
    for (const token of ["A".repeat(22), "short", "A".repeat(43)])
      for (const [who, method, tail] of [
        [null, "GET", ""],
        [ivo, "POST", "/join"],
      ] as const)
        expect(
          await errorOf(
            await h.call(who, method, `/slop/link/${token}${tail}`),
          ),
        ).toEqual({ status: 404, error: "SLOP_LINK_NOT_FOUND" });
  });

  it("an hour after the last try ended nobody new comes in, until somebody asks again", async () => {
    const wait = await together();
    await h.maker.fail(wait.ask.askId, "unfinished");
    h.wait(HOUR - 1);
    const zoe = await h.person("Zoe", []);
    expect((await h.join(zoe, wait)).status).toBe(200);
    h.wait(1);
    const sam = await h.person("Sam", []);
    expect(await errorOf(await h.join(sam, wait))).toEqual({
      status: 409,
      error: "SLOP_OVER",
      how: "neverMade",
    });
    expect(await h.ok(null, "GET", `/slop/link/${tokenOf(wait)}`)).toEqual({
      state: "neverMade",
      host: null,
      people: [],
      title: null,
      words: null,
      wordsPrivate: false,
    });
    expect((await h.join(ivo, wait)).status).toBe(200);
    await h.maker.beat();
    await h.ok(mara, "POST", `/slop/rooms/${wait.waitingRoomId}/asks`, {
      words: WORDS,
      size: 9,
      level: "easy",
    });
    expect((await h.join(sam, wait)).status).toBe(200);
  });

  it("is limited by address to read and by person to press", async () => {
    const wait = await h.ask(mara);
    const app = h.makeApp();
    const look = (ip: string) =>
      app.request(`/slop/link/${tokenOf(wait)}`, {
        headers: { "x-real-ip": ip },
      });
    for (let i = 0; i < 60; i += 1)
      expect((await look("203.0.113.9")).status).toBe(200);
    expect((await look("203.0.113.9")).status).toBe(429);
    expect((await look("203.0.113.10")).status).toBe(200);
    for (let i = 0; i < 30; i += 1)
      expect((await h.join(ivo, wait)).status).toBe(200);
    expect((await h.join(ivo, wait)).status).toBe(429);
  });
});

describe("the hourly tidying", () => {
  it("a waiting room with no game goes a week after its last try, and everything of it", async () => {
    const old = await together();
    await h.maker.fail(old.ask.askId, "unfinished");
    await h.look(mara, old.waitingRoomId);
    const zoe = await h.person("Zoe");
    const landed = await h.ask(zoe);
    await h.maker.finish(landed.ask.askId);
    await h.look(zoe, landed.waitingRoomId);
    const sam = await h.person("Sam");
    const running = await h.ask(sam);

    h.wait(7 * DAY - 1);
    expect(await tidySlop(h.db, new Date(h.clock.now))).toBe(0);
    h.wait(2);
    expect(await tidySlop(h.db, new Date(h.clock.now))).toBe(1);
    const left = await h.rows<{ room_id: string }>(
      "select room_id from slop_rooms",
    );
    expect(left.map((r) => r.room_id).sort()).toEqual(
      [landed.waitingRoomId, running.waitingRoomId].sort(),
    );
    expect(
      await errorOf(
        await h.call(mara, "GET", `/slop/rooms/${old.waitingRoomId}`),
      ),
    ).toMatchObject({ error: "SLOP_NOT_FOUND" });
    expect(
      await h.rows("select 1 from slop_jobs where ask_id = $1", [
        old.ask.askId,
      ]),
    ).toEqual([]);
  });
});
