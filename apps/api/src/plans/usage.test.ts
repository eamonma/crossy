// `GET /me/usage` and the plan behind it (PROTOCOL.md section 12f), on a real Postgres. What a window holds is
// vectors/plans/count.json, and which plan follows which answer is vectors/plans/follow.json; here is that
// the row follows, that nobody reads anybody else's, and what a person is told.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Usage } from "@crossy/protocol";
import {
  answersOf,
  BOOT_TIMEOUT_MS,
  DAY,
  finished,
  HOUR,
  MASK,
  startHarness,
  TITLE,
  WORDS,
} from "../slop/testing";
import type { Harness, Person } from "../slop/testing";

let h: Harness;
let mara: Person;
beforeAll(async () => {
  h = await startHarness();
}, BOOT_TIMEOUT_MS);
afterAll(() => h.stop(), 60_000);
beforeEach(async () => {
  await h.admin.query("delete from slop_rooms");
  h.clock.now = Date.parse("2027-01-15T12:00:00.000Z");
  await h.maker.beat();
  mara = await h.person("Mara");
});

const usage = (who: Person) => h.ok<Usage>(who, "GET", "/me/usage");
const closeCard = (who: Person) =>
  h.call(who, "DELETE", "/me/usage/card").then((res) => res.status);
const planRow = async (who: Person) =>
  (
    await h.rows(
      "select plan, source, since, card_closed from account_plans where user_id = $1",
      [who.id],
    )
  )[0] ?? null;
const wait = async (ms: number): Promise<void> => {
  h.wait(ms);
  await h.maker.beat();
};
const iso = (time: number): string => new Date(time).toISOString();

describe("which plan", () => {
  it("Regular with no row, and Deluxe from the moment the flag is on", async () => {
    expect(await usage(mara)).toEqual({
      plan: "free",
      limits: [
        {
          name: "slopPuzzles",
          count: 2,
          hours: 720,
          left: 2,
          resetsAt: null,
          lastUsedAt: null,
          puzzles: [],
        },
      ],
      card: false,
    });
    expect(await planRow(mara)).toBeNull();
    h.flags.setDeluxe(mara.id, true);
    const at = h.clock.now;
    expect(await usage(mara)).toMatchObject({
      plan: "deluxe",
      limits: [{ count: 5, hours: 24, left: 5 }],
      card: true,
    });
    await wait(HOUR);
    await usage(mara);
    expect(await planRow(mara)).toEqual({
      plan: "deluxe",
      source: "given",
      since: new Date(at),
      card_closed: false,
    });
  });

  it("the last one kept holds when nobody answers, and a flag taken away ends it", async () => {
    h.flags.setDeluxe(mara.id, true);
    await usage(mara);
    h.flags.setDeluxe(mara.id, null);
    await wait(40 * DAY);
    expect((await usage(mara)).plan).toBe("deluxe");
    h.flags.setDeluxe(mara.id, false);
    expect(await usage(mara)).toMatchObject({ plan: "free", card: false });
    expect(await planRow(mara)).toMatchObject({
      plan: "free",
      source: "default",
      since: new Date(h.clock.now),
    });
  });

  it("two requests at the moment of a change make one change", async () => {
    h.flags.setDeluxe(mara.id, true);
    const all = await Promise.all(Array.from({ length: 6 }, () => usage(mara)));
    expect(new Set(all.map(({ plan }) => plan))).toEqual(new Set(["deluxe"]));
    expect(
      await h.rows("select 1 from account_plans where user_id = $1", [mara.id]),
    ).toHaveLength(1);
  });

  it("asking Slop for a puzzle follows the flag too", async () => {
    h.flags.setDeluxe(mara.id, true);
    await h.ask(mara);
    expect(await planRow(mara)).toMatchObject({ plan: "deluxe" });
    // The puzzle that was asked for on the way is in the new count.
    expect((await usage(mara)).limits[0]!.left).toBe(4);
  });
});

describe("the card", () => {
  it("is there until it is closed, on one device for all, and stays closed", async () => {
    h.flags.setDeluxe(mara.id, true);
    expect((await usage(mara)).card).toBe(true);
    expect((await usage(mara)).card).toBe(true);
    expect(await closeCard(mara)).toBe(204);
    expect(await closeCard(mara)).toBe(204);
    expect((await usage(mara)).card).toBe(false);
  });

  it("Regular has none, and closing none is nothing", async () => {
    expect(await closeCard(mara)).toBe(204);
    expect((await usage(mara)).card).toBe(false);
    h.flags.setDeluxe(mara.id, true);
    expect((await usage(mara)).card).toBe(true);
  });
});

describe("what is left", () => {
  it("INV-6: the puzzles of this window, oldest first, with no letter, no clue and no words", async () => {
    h.flags.setDeluxe(mara.id, true);
    await usage(mara);
    const document = finished("a clue nobody has read");
    const games: string[] = [];
    const first = h.clock.now;
    for (let i = 0; i < 2; i += 1) {
      const room = await h.ask(mara, { words: `${WORDS} ${i}` });
      await h.maker.finish(room.ask.askId, document);
      games.push((await h.look(mara, room.waitingRoomId)).gameId!);
      await wait(HOUR);
    }
    // Stopped once the model had been asked: used, and nothing to open.
    const stopped = await h.ask(mara);
    await h.maker.call(stopped.ask.askId, 0.01);
    await h.ok(mara, "DELETE", `/slop/rooms/${stopped.waitingRoomId}/ask`);

    const res = await h.call(mara, "GET", "/me/usage");
    expect(res.headers.get("cache-control")).toBe("no-store");
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({
      plan: "deluxe",
      limits: [
        {
          name: "slopPuzzles",
          count: 5,
          hours: 24,
          left: 2,
          resetsAt: iso(first + DAY),
          lastUsedAt: iso(first + 2 * HOUR),
          puzzles: games.map((gameId) => ({
            gameId,
            title: TITLE,
            mask: MASK,
          })),
        },
      ],
      card: true,
    });
    for (const secret of [...answersOf(document), "nobody has read", WORDS])
      expect(text).not.toContain(secret);

    // The window closes with everything in it, and the games are where they were.
    await wait(22 * HOUR);
    expect((await usage(mara)).limits[0]).toMatchObject({
      left: 5,
      resetsAt: null,
      lastUsedAt: null,
      puzzles: [],
    });
  });

  it("is nobody else's: another account reads its own", async () => {
    const ivo = await h.person("Ivo");
    h.flags.setDeluxe(mara.id, true);
    await h.ask(mara);
    await usage(mara);
    expect(await usage(ivo)).toMatchObject({
      plan: "free",
      limits: [{ left: 2 }],
      card: false,
    });
  });

  it("no limit without Slop, or for an account nobody counts, and then no card", async () => {
    for (const features of [[], ["slop", "slopunlimited"]] as const) {
      const who = await h.person("Zoe", features);
      h.flags.setDeluxe(who.id, true);
      expect(await usage(who)).toEqual({
        plan: "deluxe",
        limits: [],
        card: false,
      });
    }
  });
});

describe("whose", () => {
  it("a guest has no plan, and nobody signed out is told of one", async () => {
    const guest = await h.person("Guest", "guest");
    for (const [method, path] of [
      ["GET", "/me/usage"],
      ["DELETE", "/me/usage/card"],
    ] as const) {
      const res = await h.call(guest, method, path);
      expect(res.status).toBe(403);
      expect(((await res.json()) as { error: string }).error).toBe(
        "FULL_ACCOUNT_REQUIRED",
      );
      expect((await h.call(null, method, path)).status).toBe(401);
    }
    expect(await planRow(guest)).toBeNull();
  });

  it("deleting the account deletes the row and every use that was kept", async () => {
    h.flags.setDeluxe(mara.id, true);
    await usage(mara);
    await h.admin.query(
      "insert into plan_uses (user_id, name, used_at) values ($1, 'slopPuzzles', now())",
      [mara.id],
    );
    expect((await h.call(mara, "DELETE", "/account")).ok).toBe(true);
    expect(await planRow(mara)).toBeNull();
    expect(
      await h.rows("select 1 from plan_uses where user_id = $1", [mara.id]),
    ).toEqual([]);
  });

  it("nobody in a room, a waiting room or a crew is told anybody's plan", async () => {
    h.flags.setDeluxe(mara.id, true);
    await usage(mara);
    const ivo = await h.person("Ivo");
    const room = await h.ask(mara);
    await h.join(ivo, room);
    const texts = [
      JSON.stringify(await h.look(ivo, room.waitingRoomId)),
      await (await h.call(ivo, "GET", "/me")).text(),
      await (await h.call(mara, "GET", "/me")).text(),
    ];
    await h.maker.finish(room.ask.askId);
    const { gameId } = await h.look(ivo, room.waitingRoomId);
    texts.push(await (await h.call(ivo, "GET", `/games/${gameId}`)).text());
    for (const text of texts) expect(text).not.toMatch(/deluxe|"plan"/i);
  });
});
