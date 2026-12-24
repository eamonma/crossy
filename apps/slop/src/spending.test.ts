// How a call to the model gets on the count, and what is told of it (design/slop/ARCHITECTURE.md section 1a),
// on a real Postgres and as the maker's own role.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { SLOP_LIMITS } from "@crossy/protocol";
import type { CallRecord } from "@crossy/slop";
import { reached } from "./spending";
import { openTables } from "./tables";
import type { Held, Tables } from "./tables";
import { startDatabase } from "./testing/database";
import type { Database } from "./testing/database";

let db: Database;
let tables: Tables;
beforeAll(async () => {
  db = await startDatabase();
  tables = openTables(db.pool);
});
afterAll(() => db?.stop());
beforeEach(() => db.clear());

const LEASE = 20_000;
const { dayUsd, monthUsd, monthStopUsd, puzzleUsd, unpricedUsd } = SLOP_LIMITS;
const CALL: CallRecord = {
  step: "words",
  task: "words",
  model: "main",
  tokensIn: 900,
  tokensCached: 100,
  tokensOut: 80,
  usd: 0.01,
  ms: 1200,
  ended: "done",
};
const taken = async (): Promise<Held> => {
  await db.ask();
  return (await tables.claim())!;
};
/** Everybody has spent this much, `at` a time the database works out. */
const spent = (
  usd: number | null,
  at = "clock_timestamp()",
  tokens: [number, number] = [0, 0],
) =>
  db.rows(
    `insert into slop_calls (ask_id, step, model, tokens_in, tokens_out, tokens_cached, ms, ended, usd, at)
     values ($1, 'words', 'writer', $2, $3, 0, 1, 'done', $4, ${at})`,
    [randomUUID(), ...tokens, usd],
  );
const begun = async (held: Held, most: number): Promise<string> => {
  const written = await held.pay("words", "writer", most);
  if (typeof written === "string") throw new Error(written);
  return written.id;
};
const priceOf = async (id: string) =>
  (
    await db.rows(
      `select usd::float8 as usd, ended, tokens_in as read, tokens_out as written, tokens_cached as cached
         from slop_calls where call_id = $1`,
      [id],
    )
  )[0];
const LAST_MONTH =
  "date_trunc('month', clock_timestamp(), 'UTC') - interval '1 millisecond'";

describe("a call on the count", () => {
  it("is there at its most before it is made, and at its price after", async () => {
    const held = await taken();
    const id = await begun(held, 0.4);
    expect(await priceOf(id)).toEqual({
      usd: 0.4,
      ended: "begun",
      read: 0,
      written: 0,
      cached: 0,
    });
    await held.paid(id, CALL);
    expect(await priceOf(id)).toEqual({
      usd: 0.01,
      ended: "done",
      read: 900,
      written: 80,
      cached: 100,
    });
    expect((await db.job(held.askId))!.work!["calls"]).toEqual([CALL]);
  });

  it("is corrected by whoever made it, though another has the job by then, and the job is left alone", async () => {
    const slow = await taken();
    const id = await begun(slow, 0.4);
    await db.age(slow.askId, LEASE);
    const next = (await tables.claim())!;
    const before = await db.job(slow.askId);
    await slow.paid(id, CALL);
    expect(await priceOf(id)).toMatchObject({ usd: 0.01, ended: "done" });
    expect(await db.job(slow.askId)).toEqual(before);
    expect(slow.over.aborted).toBe(true);
    expect(next.over.aborted).toBe(false);
  });

  it("stays at its most when its maker died, and the next maker takes that off what the puzzle may use", async () => {
    const dead = await taken();
    await dead.paid(await begun(dead, 0.4), CALL);
    await begun(dead, 0.4);
    await begun(dead, 0.3);
    await db.age(dead.askId, LEASE);
    const next = (await tables.claim())!;
    // The first is in the work it was left, and is counted there.
    expect(next.lostUsd).toBeCloseTo(0.7, 10);
    expect((await taken()).lostUsd).toBe(0);
  });

  it("is not made for an ask that has ended, or by a maker whose lease ran out", async () => {
    const stopped = await taken();
    await db.end(stopped.askId);
    expect(await stopped.pay("words", "writer", 0.4)).toBe("over");
    expect(stopped.over.aborted).toBe(true);
    const slow = await taken();
    await db.age(slow.askId, LEASE);
    expect(await slow.pay("words", "writer", 0.4)).toBe("over");
    expect(slow.over.aborted).toBe(true);
    expect(await db.rows("select 1 from slop_calls")).toEqual([]);
  });
});

describe("the maker's own look at the month", () => {
  it("a call that comes to the limit is made, and one a hundredth of a cent over is not", async () => {
    const held = await taken();
    await spent(monthStopUsd - 0.5);
    // Whatever last month came to.
    await spent(monthStopUsd, LAST_MONTH);
    expect(await held.pay("words", "writer", 0.5001)).toBe("monthFull");
    expect(held.over.aborted).toBe(false);
    const id = await begun(held, 0.5);
    expect(await held.pay("words", "writer", 0.0001)).toBe("monthFull");
    // What it did not use is there again.
    await held.paid(id, CALL);
    await begun(held, 0.0001);
  });

  it("is past the API's by what a maker has in its hands", () => {
    expect(monthStopUsd).toBe(monthUsd + SLOP_LIMITS.atOnce * puzzleUsd);
  });

  it("a call from before there were prices is counted at the dearest", async () => {
    const held = await taken();
    await spent(null, undefined, [
      ((monthStopUsd / 2) * 1e6) / unpricedUsd.in,
      ((monthStopUsd / 2) * 1e6) / unpricedUsd.out,
    ]);
    expect(await held.pay("words", "writer", 0.0001)).toBe("monthFull");
  });
});

describe("what is told", () => {
  const codes = (day: number, month: number) =>
    reached({ day, month }).map(({ code }) => code);

  it("half, four fifths and all, each from its own number on", () => {
    expect(codes(dayUsd * 0.5 - 0.01, 0)).toEqual([]);
    expect(codes(dayUsd * 0.5, 0)).toEqual(["dayHalf"]);
    expect(codes(dayUsd * 0.8 - 0.01, 0)).toEqual(["dayHalf"]);
    expect(codes(dayUsd * 0.8, 0)).toEqual(["dayHalf", "dayMost"]);
    expect(codes(dayUsd - puzzleUsd, 0)).toEqual(["dayHalf", "dayMost"]);
    // There is no room for another puzzle, so to everybody it is all.
    expect(codes(dayUsd - puzzleUsd + 0.01, 0)).toEqual([
      "dayHalf",
      "dayMost",
      "dayAll",
    ]);
    expect(codes(0, monthUsd * 0.5 - 0.01)).toEqual([]);
    expect(codes(0, monthUsd * 0.5)).toEqual(["monthHalf"]);
    expect(codes(0, monthUsd * 0.8)).toEqual(["monthHalf", "monthMost"]);
    expect(codes(0, monthUsd - puzzleUsd + 0.01)).toEqual([
      "monthHalf",
      "monthMost",
      "monthAll",
    ]);
  });

  it("each once, with how many puzzles, whichever maker looks", async () => {
    expect(await tables.news()).toEqual([]);
    await tables.beat();
    expect(await tables.news()).toEqual([]);
    await spent(dayUsd * 0.5 - 1);
    await spent(1);
    const both = await Promise.all([tables.news(), openTables(db.pool).news()]);
    expect(both.flat()).toEqual([{ code: "dayHalf", puzzles: 2 }]);
    expect(await tables.news()).toEqual([]);
    await tables.beat();
    await spent(dayUsd * 0.5);
    expect(await tables.news()).toEqual([
      { code: "dayMost", puzzles: 3 },
      { code: "dayAll", puzzles: 3 },
    ]);
    expect(await tables.news()).toEqual([]);
  });

  it("again a day later, and the month's again in the next month", async () => {
    await tables.beat();
    await spent(monthUsd);
    expect((await tables.news()).map(({ code }) => code)).toEqual([
      "dayHalf",
      "dayMost",
      "dayAll",
      "monthHalf",
      "monthMost",
      "monthAll",
    ]);
    const tell = (code: string, at: string) =>
      db.rows(
        `update slop_maker set told = told || jsonb_build_object($1::text, (${at})::text)`,
        [code],
      );
    await tell("dayHalf", "clock_timestamp() - interval '23 hours 59 minutes'");
    await tell("dayMost", "clock_timestamp() - interval '24 hours 1 second'");
    await tell("monthHalf", "date_trunc('month', clock_timestamp(), 'UTC')");
    await tell("monthMost", LAST_MONTH);
    expect((await tables.news()).map(({ code }) => code)).toEqual([
      "dayMost",
      "monthMost",
    ]);
  });
});
