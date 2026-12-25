// How many puzzles, and what may be spent (PROTOCOL.md section 12e, "How many puzzles"), on a real Postgres.
// What each limit is at its edges is limits.test.ts; here is what the facts are read from, and that nothing
// gets round them.
import { randomUUID } from "node:crypto";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { SLOP_LIMITS } from "@crossy/protocol";
import type { SlopAsking, SlopWait } from "@crossy/protocol";
import {
  BOOT_TIMEOUT_MS,
  DAY,
  errorOf,
  HOUR,
  MINUTE,
  startHarness,
} from "./testing";
import type { Harness, Person } from "./testing";
import { tidySlop } from "./upkeep";

const { puzzleUsd, dayUsd, monthUsd, unpricedUsd } = SLOP_LIMITS;
const BODY = { words: "shrimp law", size: 9, level: "easy" };
const CLOSED = { status: 503, error: "SLOP_CLOSED" };
const BUSY = { status: 503, error: "SLOP_BUSY" };

let h: Harness;
let mara: Person;
let ivo: Person;
beforeAll(async () => {
  h = await startHarness();
}, BOOT_TIMEOUT_MS);
afterAll(() => h.stop(), 60_000);
beforeEach(async () => {
  await h.admin.query("delete from slop_rooms");
  await h.admin.query("delete from slop_calls");
  // The middle of a month and of a day, so that no test is at an edge by accident.
  h.clock.now = Date.parse("2027-01-15T12:00:00.000Z");
  await h.maker.beat();
  mara = await h.person("Mara");
  ivo = await h.person("Ivo");
  // Five in 24 hours. What Regular has is tested where a test says so.
  for (const { id } of [mara, ivo]) h.flags.setDeluxe(id, true);
});

const post = (who: Person, path = "/slop/rooms", body: object = BODY) =>
  h.call(who, "POST", path, body);
const refusal = async (who: Person) => errorOf(await post(who));
const asking = (who: Person) => h.ok<SlopAsking>(who, "GET", "/slop/asking");
/** As long as it takes for the rate limit to forget, with the maker still there. */
const wait = async (ms: number): Promise<void> => {
  h.wait(ms);
  await h.maker.beat();
};
/** Everybody has spent this much, now or then. */
const spent = (usd: number | null, at?: number, tokens?: [number, number]) =>
  h.maker.call(randomUUID(), usd, {
    ...(at !== undefined && { at }),
    ...(tokens !== undefined && { tokens }),
  });
const stop = (who: Person, { waitingRoomId }: SlopWait) =>
  h.ok(who, "DELETE", `/slop/rooms/${waitingRoomId}/ask`);
const made = async (who: Person): Promise<SlopWait> => {
  const room = await h.ask(who);
  await h.maker.call(room.ask.askId, 0.01);
  await h.maker.finish(room.ask.askId);
  expect((await h.look(who, room.waitingRoomId)).gameId).not.toBeNull();
  return room;
};
const many = async (who: Person, n: number): Promise<void> => {
  for (let i = 0; i < n; i += 1) await made(who);
};
const asksOf = async (who: Person): Promise<number> =>
  (await h.rows("select 1 from slop_asks where asked_by = $1", [who.id]))
    .length;

describe("a person's own", () => {
  it("two on Regular, and the window is thirty days from the first", async () => {
    const zoe = await h.person("Zoe");
    const first = h.clock.now;
    expect(await asking(zoe)).toMatchObject({ can: true, left: 2 });
    await made(zoe);
    await wait(20 * DAY);
    expect(await asking(zoe)).toMatchObject({ left: 1, nextAt: null });
    await made(zoe);
    const nextAt = new Date(first + 30 * DAY).toISOString();
    expect(await refusal(zoe)).toEqual({
      status: 429,
      error: "SLOP_DAY_FULL",
      nextAt,
    });
    await wait(10 * DAY - 1);
    expect((await asking(zoe)).left).toBe(0);
    await wait(1);
    // The one from ten days ago went with the first.
    expect((await asking(zoe)).left).toBe(2);
  });

  it("a stopped puzzle goes on counting when its waiting room is gone, and no word of it is kept", async () => {
    const zoe = await h.person("Zoe");
    const first = h.clock.now;
    const room = await h.ask(zoe);
    await h.maker.call(room.ask.askId, 0.01);
    await stop(zoe, room);
    // One that failed took nothing, and leaves nothing.
    const other = await h.ask(zoe);
    await h.maker.fail(other.ask.askId, "unfinished");
    await h.look(zoe, other.waitingRoomId);

    await wait(8 * DAY);
    await tidySlop(h.db, new Date(h.clock.now));
    expect(await asksOf(zoe)).toBe(0);
    expect(await h.rows("select * from plan_uses")).toEqual([
      { user_id: zoe.id, name: "slopPuzzles", used_at: new Date(first) },
    ]);
    expect((await asking(zoe)).left).toBe(1);
    // It still says which window the next one is in, once its own row is not there to.
    await made(zoe);
    expect(await asking(zoe)).toMatchObject({
      left: 0,
      nextAt: new Date(first + 30 * DAY).toISOString(),
    });
    await wait(22 * DAY);
    expect((await asking(zoe)).left).toBe(2);
  });

  it("a change of plan starts a new count, each way", async () => {
    const zoe = await h.person("Zoe");
    await many(zoe, 2);
    await wait(HOUR);
    expect((await asking(zoe)).left).toBe(0);
    h.flags.setDeluxe(zoe.id, true);
    expect(await asking(zoe)).toMatchObject({ can: true, left: 5 });
    await made(zoe);
    // Nobody answers, so she stays where she was.
    h.flags.setDeluxe(zoe.id, null);
    expect((await asking(zoe)).left).toBe(4);
    await wait(HOUR);
    h.flags.setDeluxe(zoe.id, false);
    expect((await asking(zoe)).left).toBe(2);
  });

  it("five puzzles on Deluxe, then a time to come back at, when all five are back", async () => {
    const first = h.clock.now;
    expect(await asking(mara)).toEqual({
      can: true,
      why: null,
      nextAt: null,
      left: 5,
    });
    await made(mara);
    await wait(HOUR);
    await many(mara, 3);
    expect(await asking(mara)).toMatchObject({ can: true, left: 1 });
    await wait(HOUR);
    await made(mara);

    const nextAt = new Date(first + DAY).toISOString();
    expect(await asking(mara)).toEqual({
      can: false,
      why: "dayFull",
      nextAt,
      left: 0,
    });
    const res = await post(mara);
    expect(res.headers.get("retry-after")).toBe(String((22 * HOUR) / 1000));
    expect(await errorOf(res)).toEqual({
      status: 429,
      error: "SLOP_DAY_FULL",
      nextAt,
    });
    expect(await asksOf(mara)).toBe(5);
    // Nobody else's.
    expect((await asking(ivo)).left).toBe(5);

    await wait(22 * HOUR - 1);
    expect(await refusal(mara)).toMatchObject({ error: "SLOP_DAY_FULL" });
    await wait(1);
    expect((await asking(mara)).left).toBe(5);
    expect((await post(mara)).status).toBe(201);
  });

  it("another try in the same waiting room is an ask like any other", async () => {
    const room = await h.ask(mara);
    await h.maker.call(room.ask.askId, 0.01);
    await stop(mara, room);
    const path = `/slop/rooms/${room.waitingRoomId}/asks`;
    for (let i = 0; i < 4; i += 1) {
      const again = await h.ok<SlopWait>(mara, "POST", path, BODY, 200);
      await h.maker.call(again.ask.askId, 0.01);
      await stop(mara, again);
    }
    expect(await errorOf(await post(mara, path))).toMatchObject({
      status: 429,
      error: "SLOP_DAY_FULL",
    });
  });

  it("stopped after the first call to the model is a puzzle, and before is not", async () => {
    await stop(mara, await h.ask(mara));
    expect((await asking(mara)).left).toBe(5);
    const room = await h.ask(mara);
    // Written down before it is made, so there is no moment when it is not counted.
    await h.maker.call(room.ask.askId, 0.4);
    await stop(mara, room);
    expect((await asking(mara)).left).toBe(4);
  });

  it("one that failed or was refused is not, whatever it cost, even stopped before anyone saw", async () => {
    for (const why of ["unfinished", "refused", "noCrossword"] as const) {
      const room = await h.ask(mara);
      await h.maker.call(room.ask.askId, 0.3);
      await h.maker.fail(room.ask.askId, why);
      if (why === "unfinished") await stop(mara, room);
      else await h.look(mara, room.waitingRoomId);
    }
    expect((await asking(mara)).left).toBe(5);
    for (let i = 0; i < 7; i += 1) {
      const room = await h.ask(mara);
      await h.maker.fail(room.ask.askId, "unfinished");
      await h.look(mara, room.waitingRoomId);
      expect((await asking(mara)).left).toBe(Math.min(5, 6 - i));
    }
    const from = h.clock.now;
    // Ten in ten minutes is a limit of its own.
    await wait(10 * MINUTE);
    expect(await refusal(mara)).toEqual({
      status: 429,
      error: "SLOP_DAY_FULL",
      nextAt: new Date(from + DAY).toISOString(),
    });
  });

  it("pressing twice, and going to the one that is running, take nothing", async () => {
    await many(mara, 4);
    const room = await h.ask(mara);
    expect(
      (await post(mara, "/slop/rooms", { ...BODY, words: room.ask.words! }))
        .status,
    ).toBe(200);
    expect(await refusal(mara)).toMatchObject({ error: "SLOP_RUNNING" });
    // The fifth, so changing its words would lose it for nothing. The app is told before it stops it.
    expect(await asking(mara)).toEqual({
      can: false,
      why: "running",
      nextAt: new Date(h.clock.now + DAY).toISOString(),
      left: 0,
    });
    // The maker is done and nobody has looked: it is not running any more.
    await h.maker.finish(room.ask.askId);
    expect((await asking(mara)).why).toBe("dayFull");
  });

  it("two presses for the last of the five are one ask, and neither is told no", async () => {
    await many(mara, 4);
    const both = await Promise.all([post(mara), post(mara)]);
    expect(both.map((res) => res.status).sort()).toEqual([200, 201]);
    expect(await asksOf(mara)).toBe(5);
  });

  it("slopunlimited lets an account off the count and nobody off the money", async () => {
    const zoe = await h.person("Zoe", ["slop", "slopmaking", "slopunlimited"]);
    await many(zoe, 7);
    expect(await asking(zoe)).toEqual({
      can: true,
      why: null,
      nextAt: null,
      left: null,
    });
    await spent(dayUsd);
    expect(await refusal(zoe)).toEqual(CLOSED);
    expect((await asking(zoe)).why).toBe("closed");
  });

  it("deleting the account gives nobody their puzzles back", async () => {
    const zoe = await h.person("Zoe");
    await made(zoe);
    // The second is being made as they go.
    const room = await h.ask(zoe);
    await h.maker.call(room.ask.askId, 0.4);
    expect((await h.call(zoe, "DELETE", "/account")).ok).toBe(true);
    expect(await refusal(zoe)).toMatchObject({ error: "SLOP_DAY_FULL" });
  });

  it("GET /slop/asking is for whoever may ask, and is written nowhere", async () => {
    const none = await h.person("None", []);
    const guest = await h.person("Guest", "guest");
    expect((await h.call(none, "GET", "/slop/asking")).status).toBe(404);
    expect((await h.call(guest, "GET", "/slop/asking")).status).toBe(403);
    expect((await h.call(null, "GET", "/slop/asking")).status).toBe(401);
    const res = await h.call(mara, "GET", "/slop/asking");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await asksOf(mara)).toBe(0);
    const zoe = await h.person("Zoe", ["slop"]);
    expect(await asking(zoe)).toMatchObject({ can: false, why: "closed" });
  });
});

describe("everybody's money", () => {
  it("in any 24 hours: a call counts until it is 24 hours old, to the millisecond", async () => {
    const old = h.clock.now - DAY;
    await spent(dayUsd, old);
    await spent(dayUsd - puzzleUsd);
    expect((await post(mara)).status).toBe(201);
    await h.admin.query("delete from slop_rooms");
    await spent(0.01, old + 1);
    expect(await refusal(ivo)).toEqual(CLOSED);
    await wait(1);
    expect((await post(ivo)).status).toBe(201);
  });

  it("in a calendar month, from its first millisecond in UTC", async () => {
    const first = Date.parse("2027-02-01T00:00:00.000Z");
    // Two days before, so the day has forgotten it and only the month has not.
    await spent(monthUsd - puzzleUsd, first - 2 * DAY);
    h.clock.now = first - 1;
    await h.maker.beat();
    expect((await post(mara)).status).toBe(201);
    await h.admin.query("delete from slop_rooms");
    await spent(0.01, first - 2 * DAY);
    expect(await refusal(ivo)).toEqual(CLOSED);
    await wait(1);
    expect((await post(ivo)).status).toBe(201);
    await h.admin.query("delete from slop_rooms");

    // And what is spent in that millisecond is the new month's.
    await spent(monthUsd - puzzleUsd + 0.01, first);
    h.clock.now = first + 3 * DAY;
    await h.maker.beat();
    expect(await refusal(await h.person("Zoe"))).toEqual(CLOSED);
  });

  it("a call with no price is counted at the dearest, and not as nothing", async () => {
    const dollar = 1_000_000 / unpricedUsd.out;
    const room = dayUsd - puzzleUsd;
    await spent(null, undefined, [0, room * dollar]);
    expect((await asking(mara)).can).toBe(true);
    await spent(null, undefined, [1_000, 0]);
    expect(await refusal(mara)).toEqual(CLOSED);
  });

  it("an ask that is running holds the most a puzzle may use, less what it has used", async () => {
    const most = Math.floor(dayUsd / puzzleUsd);
    const rooms: [Person, SlopWait][] = [];
    for (let i = 0; i < most; i += 1) {
      const who = await h.person(`P${i}`);
      rooms.push([who, await h.ask(who)]);
    }
    expect(await refusal(mara)).toEqual(BUSY);
    // What it uses it held already, so nothing changes until it ends and gives back the rest.
    const [who, room] = rooms[0]!;
    await h.maker.call(room.ask.askId, 0.4);
    expect(await refusal(mara)).toEqual(BUSY);
    await h.maker.finish(room.ask.askId);
    await h.look(who, room.waitingRoomId);
    expect((await post(mara)).status).toBe(201);
    expect(await refusal(ivo)).toEqual(BUSY);
  });

  it("two at one moment do not both take the last place", async () => {
    await spent(dayUsd - puzzleUsd);
    const holder = await h.admin.connect();
    const key = "hashtextextended('slop_asking', 0)";
    try {
      await holder.query(`select pg_advisory_lock(${key})`);
      const both = [post(mara), post(ivo)];
      // Both have looked at all they look at before the lock, and neither has been let in.
      await expect
        .poll(
          async () =>
            (
              await h.rows(
                "select 1 from pg_locks where locktype = 'advisory' and not granted",
              )
            ).length,
          { timeout: 20_000 },
        )
        .toBe(2);
      await holder.query(`select pg_advisory_unlock(${key})`);
      const answers = await Promise.all(both);
      expect(answers.map((res) => res.status).sort()).toEqual([201, 503]);
    } finally {
      holder.release();
    }
    expect(await h.rows("select 1 from slop_asks")).toHaveLength(1);
    expect(await h.rows("select 1 from slop_rooms")).toHaveLength(1);
  });

  it("nor do eight, however they fall", async () => {
    await spent(dayUsd - 2 * puzzleUsd);
    const people = await Promise.all(
      Array.from({ length: 8 }, (_, i) => h.person(`P${i}`)),
    );
    const answers = await Promise.all(people.map((who) => post(who)));
    expect(answers.filter((res) => res.status === 201)).toHaveLength(2);
    expect(await h.rows("select 1 from slop_asks")).toHaveLength(2);
  });

  it("what is being made is finished, whatever has been spent since", async () => {
    const room = await h.ask(mara);
    await spent(monthUsd * 2);
    expect(await refusal(ivo)).toEqual(CLOSED);
    await h.maker.finish(room.ask.askId);
    expect((await h.look(mara, room.waitingRoomId)).gameId).not.toBeNull();
  });

  it("stays spent when the account goes, and when the waiting room does", async () => {
    const room = await h.ask(mara);
    await h.maker.call(room.ask.askId, dayUsd);
    await h.maker.fail(room.ask.askId, "unfinished");
    await h.call(mara, "DELETE", "/account");
    expect(await refusal(ivo)).toEqual(CLOSED);
    await wait(8 * DAY);
    expect(await tidySlop(h.db, new Date(h.clock.now))).toBe(1);
    expect(await h.rows("select 1 from slop_asks")).toEqual([]);
    // The day has forgotten it. The month has not.
    await spent(monthUsd - dayUsd - puzzleUsd, h.clock.now - 2 * DAY);
    expect((await asking(ivo)).can).toBe(true);
    await spent(0.01, h.clock.now - 2 * DAY);
    expect(await refusal(ivo)).toEqual(CLOSED);
  });

  it("when it cannot be read nothing is asked", async () => {
    const said = vi.spyOn(console, "error").mockImplementation(() => {});
    await h.admin.query("revoke select on slop_calls from crossy_api");
    try {
      expect(await refusal(mara)).toEqual(CLOSED);
      expect(await asking(mara)).toEqual({
        can: false,
        why: "closed",
        nextAt: null,
        left: null,
      });
    } finally {
      await h.admin.query("grant select on slop_calls to crossy_api");
    }
    expect(await h.rows("select 1 from slop_asks")).toEqual([]);
    expect(await h.rows("select 1 from slop_rooms")).toEqual([]);
    expect(said).toHaveBeenCalled();
    expect(JSON.stringify(said.mock.calls)).not.toContain(BODY.words);
    said.mockRestore();
    expect((await post(mara)).status).toBe(201);
  });

  it("no answer says that money is the reason, or how much", async () => {
    await spent(dayUsd);
    const texts = [
      await (await post(mara)).text(),
      await (await h.call(mara, "GET", "/slop/asking")).text(),
    ];
    for (const text of texts)
      expect(text).not.toMatch(/\$|usd|spen|money|\d{2}/i);
  });
});
