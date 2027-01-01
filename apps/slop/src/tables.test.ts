// How a job is held (design/slop/ARCHITECTURE.md section 1), on a real Postgres and as the maker's own role:
// the role having no other grant is what INV-7 rests on, so every statement here is run by it.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { NEW_WORK } from "@crossy/slop";
import type { CallRecord, Step, Work } from "@crossy/slop";
import { openTables } from "./tables";
import type { Held, Saved, Tables } from "./tables";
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
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const CALL: CallRecord = {
  step: "words",
  task: "words",
  model: "main",
  tokensIn: 900,
  tokensCached: 0,
  tokensOut: 80,
  usd: 0.01,
  ms: 1200,
  ended: "done",
};
const MASK = Array.from({ length: 9 }, () => ".........");
const saved = (more: Partial<Saved> = {}): Saved => ({
  checked: true,
  names_someone: false,
  title: "Field Work",
  idea: "Mud.",
  turned: null,
  mask: null,
  work: { ...NEW_WORK, next: "grid", wordRounds: 1 },
  end: { state: "grid" },
  ...more,
});
const taken = async (more?: Parameters<Database["ask"]>[0]) => {
  const askId = await db.ask(more);
  const held = (await tables.claim())!;
  expect(held.askId).toBe(askId);
  return held;
};
/** A call, written down before it is made and corrected after. */
const paid = async (held: Held, call: CallRecord): Promise<void> => {
  const written = await held.pay(call.step as Step, "writer", 0.5);
  if (typeof written !== "string") await held.paid(written.id, call);
};
/** Everything a holder can write. */
const writeAll = async (held: Held): Promise<boolean[]> => {
  await held.renew();
  await paid(held, CALL);
  return [
    await held.begin("grid", 1),
    await held.addTries([{ n: 1, mask: MASK }]),
    await held.save(saved()),
    await held.save(saved({ end: { state: "done", document: {} } })),
  ];
};

describe("taking an ask up", () => {
  it("the oldest first, once, for 20 seconds, with what was asked and nobody's name", async () => {
    const second = await db.ask({ size: 15, level: "hard", ago: 1000 });
    const first = await db.ask({ ago: 2000 });
    const held = (await tables.claim())!;
    expect(held).toMatchObject({
      askId: first,
      asked: { words: "a quiet farm", size: 9, level: "easy" },
      work: NEW_WORK,
      state: "words",
      tries: {},
      tried: 0,
    });
    expect(Object.keys(held.asked)).toHaveLength(3);
    expect(held.leftMs).toBeGreaterThan(170_000);
    expect(held.leftMs).toBeLessThanOrEqual(178_000);
    expect(await tables.claim()).toMatchObject({
      askId: second,
      asked: { size: 15, level: "hard" },
    });
    expect(await tables.claim()).toBeNull();
    const [row] = await db.rows<{ s: number }>(
      "select extract(epoch from leased_until - now())::float8 as s from slop_jobs where ask_id = $1",
      [first],
    );
    expect(row!.s).toBeGreaterThan(18);
    expect(row!.s).toBeLessThanOrEqual(20);
  });

  it("many makers at one moment: one has it", async () => {
    await db.ask();
    const claims = await Promise.all(
      Array.from({ length: 8 }, () => openTables(db.pool).claim()),
    );
    expect(claims.filter((held) => held !== null)).toHaveLength(1);
  });

  it("a job whose lease ran out, or was given back, before one that is new, and by one maker", async () => {
    const left = await taken();
    await left.save(saved());
    await left.addTries([{ n: 1, mask: MASK }]);
    await db.ask({ ago: 5000 });
    await db.age(left.askId, LEASE);
    const claims = await Promise.all(
      Array.from({ length: 6 }, () => openTables(db.pool).claim()),
    );
    const again = claims.filter((held) => held?.askId === left.askId);
    expect(again).toHaveLength(1);
    expect(again[0]).toMatchObject({
      state: "grid",
      tried: 1,
      work: { next: "grid", wordRounds: 1 },
    });
    await again[0]!.release();
    expect((await tables.claim())!.askId).toBe(left.askId);
  });

  it("nothing that was stopped, is finished, or is three minutes old", async () => {
    await db.end(await db.ask());
    await db.end((await taken()).askId);
    const done = await taken();
    await done.save(saved({ end: { state: "done", document: {} } }));
    await db.ask({ ago: 3 * MINUTE });
    for (const { ask_id } of await db.rows<{ ask_id: string }>(
      "select ask_id from slop_jobs where leased_until is not null",
    ))
      await db.age(ask_id, LEASE);
    expect(await tables.claim()).toBeNull();
  });
});

describe("holding a job", () => {
  it("every write renews the lease, and what is saved is there for the next maker", async () => {
    const held = await taken();
    for (const write of [
      () => held.renew(),
      () => held.begin("words", 1),
      () => paid(held, CALL),
      () => held.addTries([{ n: 1, mask: MASK }]),
      () => held.save(saved()),
    ]) {
      await db.age(held.askId, 0);
      const before = (await db.job(held.askId))!.leased_until!;
      await write();
      const after = (await db.job(held.askId))!.leased_until!;
      expect(after.getTime()).toBeGreaterThan(before.getTime());
    }
    expect(held.over.aborted).toBe(false);
    expect(await db.job(held.askId)).toMatchObject({
      state: "grid",
      checked: true,
      title: "Field Work",
      idea: "Mud.",
      patterns: [{ n: 1, mask: MASK }],
      work: { next: "grid" },
      finished_at: null,
      document: null,
    });
    // Counted for the step in hand alone.
    expect((await db.job(held.askId))!.tries_by_step).toEqual({});
  });

  it("writes asked for at one moment are made one after another", async () => {
    const held = await taken();
    const all = await Promise.all([
      held.begin("words", 1),
      held.renew(),
      held.addTries([{ n: 1, mask: MASK }]),
      paid(held, CALL),
      held.addTries([{ n: 2, mask: MASK }]),
      held.renew(),
    ]);
    expect(all.filter((one) => one !== undefined)).toEqual([true, true, true]);
    expect((await db.job(held.askId))!.patterns.map((p) => p.n)).toEqual([
      1, 2,
    ]);
  });

  it("one whose lease ran out writes nothing more, whether or not another has taken the job", async () => {
    for (const another of [false, true]) {
      const slow = await taken();
      await slow.begin("words", 1);
      await db.age(slow.askId, LEASE);
      const next = another ? (await tables.claim())! : null;
      const before = await db.job(slow.askId);
      expect(await writeAll(slow)).toEqual([false, false, false, false]);
      await slow.release();
      expect(slow.over.aborted).toBe(true);
      expect(await db.job(slow.askId)).toEqual(before);
      expect(await db.calls(slow.askId)).toEqual([]);
      if (next !== null) expect(await next.save(saved())).toBe(true);
      await db.end(slow.askId);
    }
  });

  it("an ask that was stopped takes no more, but for what its last call cost", async () => {
    const held = await taken();
    await held.save(saved());
    const last = await held.pay("grid", "writer", 0.5);
    await db.end(held.askId);
    const before = await db.job(held.askId);
    expect(await held.begin("grid", 1)).toBe(false);
    expect(held.over.aborted).toBe(true);
    expect(await held.addTries([{ n: 1, mask: MASK }])).toBe(false);
    expect(
      await held.save(saved({ end: { state: "done", document: {} } })),
    ).toBe(false);
    expect(await held.pay("grid", "writer", 0.5)).toBe("over");
    await held.paid((last as { id: string }).id, { ...CALL, ended: "dropped" });
    expect(await db.calls(held.askId)).toEqual([
      { step: "grid", model: "writer", ended: "dropped" },
    ]);
    await held.release();
    expect({
      ...(await db.job(held.askId)),
      work: before!.work,
      leased_until: null,
    }).toEqual({ ...before, leased_until: null });
  });

  it("a renewal hears that the ask was stopped", async () => {
    const held = await taken();
    await db.end(held.askId);
    expect(held.over.aborted).toBe(false);
    await held.renew();
    expect(held.over.aborted).toBe(true);
  });

  it("a waiting room that is gone takes its job with it", async () => {
    const held = await taken();
    await db.rows("delete from slop_rooms");
    expect(await writeAll(held)).toEqual([false, false, false, false]);
  });

  it("a call is written down as it ends, and is known to whoever carries on", async () => {
    const held = await taken();
    await paid(held, CALL);
    await paid(held, { ...CALL, usd: 0.02, ended: "dropped" });
    expect(await db.calls(held.askId)).toEqual([
      { step: "words", model: "writer", ended: "done" },
      { step: "words", model: "writer", ended: "dropped" },
    ]);
    await db.age(held.askId, LEASE);
    const { work } = (await tables.claim())!;
    expect(work).toEqual({
      ...NEW_WORK,
      calls: [CALL, { ...CALL, usd: 0.02, ended: "dropped" }],
    });
  });

  it("an end has its time and its lease given back, and is the last word", async () => {
    const done = await taken();
    const document = { grid: 1 };
    expect(
      await done.save(saved({ mask: MASK, end: { state: "done", document } })),
    ).toBe(true);
    expect(await db.job(done.askId)).toMatchObject({
      state: "done",
      document,
      mask: MASK,
      finished_at: expect.any(Date),
      leased_until: null,
      failed: null,
    });
    expect(await writeAll(done)).toEqual([false, false, false, false]);
    for (const failed of ["refused", "noCrossword", "unfinished"] as const) {
      const held = await taken();
      await held.save(saved({ end: { state: "failed", failed } }));
      expect(await db.job(held.askId)).toMatchObject({
        state: "failed",
        failed,
        finished_at: expect.any(Date),
        document: null,
      });
    }
  });

  it("given back: free at once, and the step in hand counts as often as it is told to", async () => {
    const held = await taken();
    await held.begin("words", 2);
    await held.release({ words: 1 });
    const next = (await tables.claim())!;
    expect(next.tries).toEqual({ words: 1 });
    await next.begin("words", 2);
    await next.release();
    expect((await tables.claim())!.tries).toEqual({ words: 2 });
  });

  it("keeps whatever a model wrote, even what jsonb cannot", async () => {
    const held = await taken();
    const work = {
      ...NEW_WORK,
      missing: "a\0b \ud800 c",
    } satisfies Work;
    expect(await held.save(saved({ work }))).toBe(true);
    expect((await db.job(held.askId))!.work!["missing"]).toBe("ab � c");
  });
});

describe("time that passes", () => {
  it("an ask three minutes old fails, taken up or not, unless a maker still holds it", async () => {
    const waiting = await db.ask({ ago: 3 * MINUTE });
    const held: Record<string, string> = {};
    for (const name of ["left", "back", "busy", "over"]) {
      const job = await taken();
      held[name] = job.askId;
      if (name === "back") await job.release();
      if (name === "over") await db.end(job.askId);
      await db.rows(
        "update slop_asks set asked_at = asked_at - interval '3 minutes' where ask_id = $1",
        [job.askId],
      );
    }
    const young = await db.ask({ ago: 2 * MINUTE });
    await db.age(held["left"]!, LEASE);
    expect((await tables.failOld()).sort()).toEqual(
      [waiting, held["left"]!, held["back"]!].sort(),
    );
    for (const askId of [waiting, held["left"]!, held["back"]!])
      expect(await db.job(askId)).toMatchObject({
        state: "failed",
        failed: "unfinished",
        finished_at: expect.any(Date),
      });
    expect((await db.job(held["busy"]!))!.state).toBe("words");
    expect((await db.job(held["over"]!))!.state).toBe("words");
    expect(await db.job(young)).toBeUndefined();
    expect(await tables.failOld()).toEqual([]);
  });

  it("a day after an ask ended its work and its patterns go, and nothing else", async () => {
    const ids: Record<string, string> = {};
    for (const [name, ago] of [
      ["old", DAY + MINUTE],
      ["recent", DAY - MINUTE],
      ["running", null],
    ] as const) {
      const held = await taken();
      ids[name] = held.askId;
      await held.addTries([{ n: 1, mask: MASK }]);
      await held.save(
        saved({ mask: MASK, end: { state: "done", document: { grid: 1 } } }),
      );
      if (ago !== null) await db.end(held.askId, "failed", ago);
    }
    const before = await db.job(ids["old"]!);
    expect(await tables.tidy()).toBe(1);
    expect(await db.job(ids["old"]!)).toEqual({
      ...before,
      work: null,
      patterns: [],
    });
    for (const name of ["recent", "running"])
      expect(await db.job(ids[name]!)).toMatchObject({
        work: { next: "grid" },
        patterns: [{ n: 1 }],
      });
    expect(await tables.tidy()).toBe(0);
  });

  it("when words were erased, what was made of them goes too, from a job that ended and one that never did", async () => {
    const finished = await taken();
    await finished.save(
      saved({
        turned: "Kinder.",
        mask: MASK,
        end: { state: "done", document: { grid: "PIGEON" } },
      }),
    );
    const halfway = await taken();
    await halfway.save(saved());
    const other = await taken();
    await other.save(saved());
    const last = await halfway.pay("grid", "writer", 0.5);
    await db.erase(finished.askId);
    await db.erase(halfway.askId);
    expect(await tables.tidy()).toBe(2);
    for (const { askId } of [finished, halfway])
      expect(await db.job(askId)).toMatchObject({
        title: null,
        idea: null,
        turned: null,
        document: null,
        work: null,
      });
    // A call in hand when they went is still counted, and nothing of theirs comes back with it.
    await halfway.paid((last as { id: string }).id, CALL);
    await tables.tidy();
    expect((await db.job(halfway.askId))!.work).toBeNull();
    expect(await tables.tidy()).toBe(0);
    expect((await db.job(other.askId))!.title).toBe("Field Work");
  });

  it("the heartbeat is one row", async () => {
    await tables.beat();
    // Set back, since two beats can come within one millisecond, which is as finely as a Date tells time.
    const [first] = await db.rows<{ beat_at: Date }>(
      "update slop_maker set beat_at = beat_at - interval '1 minute' returning *",
    );
    await tables.beat();
    const [second, ...more] = await db.rows<{ beat_at: Date }>(
      "select * from slop_maker",
    );
    expect(more).toEqual([]);
    expect(second!.beat_at.getTime()).toBeGreaterThan(first!.beat_at.getTime());
  });
});
