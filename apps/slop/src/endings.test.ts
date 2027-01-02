// The ending of a puzzle that is done (design/slop/ARCHITECTURE.md section 2a), on a real Postgres and as the
// maker's own role: that it is work of its own, that it never stands in a puzzle's way, and that one which comes
// to nothing is nobody's trouble.
import { randomUUID } from "node:crypto";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { waitFor } from "@crossy/waits";
import type { Pool } from "pg";
import { SLOP_LIMITS } from "@crossy/protocol";
import { NEW_ENDING } from "@crossy/slop";
import type { ModelCall, ModelReply, StillsPort } from "@crossy/slop";
import { openEndings } from "./endings";
import type { HeldEnding } from "./endings";
import { startMaker } from "./maker";
import type { Maker } from "./maker";
import type { Model } from "./model";
import { openTables } from "./tables";
import { grids, words } from "./testing/board";
import { openBrain, TURNS } from "./testing/brain";
import { startDatabase, WORDS } from "./testing/database";
import type { Database, Ending } from "./testing/database";

const LEASE = 20_000;
const { dayUsd, monthUsd, puzzleUsd, endingMs } = SLOP_LIMITS;
const ENDINGS = ["ideas", "stage", "again"];

let db: Database;
let lines: string[];
const makers: Maker[] = [];
beforeAll(async () => {
  db = await startDatabase();
});
afterAll(() => db?.stop());
beforeEach(async () => {
  await db.clear();
  lines = [];
  for (const level of ["debug", "log", "info", "warn", "error"] as const)
    vi.spyOn(console, level).mockImplementation(
      (...said) => void lines.push(said.map(String).join(" ")),
    );
});
afterEach(async () => {
  await Promise.all(makers.splice(0).map((maker) => maker.stop()));
  vi.restoreAllMocks();
});

type Script = (
  call: ModelCall,
  signal: AbortSignal,
) => Promise<Partial<ModelReply> | undefined> | Partial<ModelReply> | undefined;
function fakeModel(script: Script = () => undefined) {
  const brain = openBrain();
  const calls: ModelCall[] = [];
  const model: Model = {
    most: () => 0.012,
    async ask(call, signal) {
      calls.push(call);
      return {
        ...{ ended: "done", text: JSON.stringify(brain(call)), usd: 0.01 },
        ...{ tokensIn: 100, tokensCached: 50, tokensOut: 10 },
        ...(await script(call, signal)),
      };
    },
  };
  const tasks = () => calls.map(({ task }) => task);
  return {
    model,
    calls,
    tasks,
    staged: () => tasks().filter((t) => ENDINGS.includes(t)),
  };
}
const DROPPED: Partial<ModelReply> = { ended: "dropped", text: "" };
const untilLetGo = (signal: AbortSignal): Promise<Partial<ModelReply>> =>
  new Promise((resolve) => {
    if (signal.aborted) resolve(DROPPED);
    signal.addEventListener("abort", () => resolve(DROPPED));
  });

function start(
  model: Model,
  {
    pool = db.pool,
    stills = { draw: () => Promise.resolve({ png: "c3RpbGxz" }) },
    endingUsd = 1,
  }: {
    readonly pool?: Pool;
    readonly stills?: StillsPort;
    readonly endingUsd?: number;
  } = {},
): Maker {
  const price = { in: 1, out: 1, read: 1, write: 1 };
  const maker = startMaker(
    openTables(pool),
    openEndings(pool),
    {
      ...{ model, grids, words, stills },
      settings: {
        ...{ puzzleUsd: 5, endingUsd },
        models: {
          main: { name: "writer", price },
          small: { name: "solver", price },
        },
      },
    },
    { lookEveryMs: 20 },
  );
  makers.push(maker);
  return maker;
}
async function until<T>(
  look: () => Promise<T | undefined | null | false>,
): Promise<T> {
  const from = Date.now();
  for (;;) {
    const found = await look();
    if (found) return found;
    if (Date.now() - from > 15_000)
      throw new Error(`it never came:\n${lines.join("\n")}`);
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}
const tick = (ms = 150): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));
const over = (puzzleId: string): Promise<Ending> =>
  until(async () => {
    const ending = await db.ending(puzzleId);
    return ending !== undefined && ending.finished_at !== null && ending;
  });
const turnOf = ({ show }: Ending): number | undefined => show?.events[0]?.turn;

/** A puzzle that a maker made, and that became a game `ago` milliseconds ago. */
async function landed(
  more: Parameters<Database["land"]>[1] = {},
): Promise<{ askId: string; puzzleId: string }> {
  const askId = await db.ask();
  const maker = start(fakeModel().model);
  await until(async () => (await db.job(askId))?.finished_at);
  await maker.stop();
  makers.splice(makers.indexOf(maker), 1);
  return { askId, puzzleId: await db.land(askId, more) };
}
const endings = () => openEndings(db.pool);
const taken = async (): Promise<HeldEnding> => (await endings().claim())!;
const spent = (usd: number, askId: string = randomUUID()) =>
  db.rows(
    `insert into slop_calls (ask_id, step, model, tokens_in, tokens_out, tokens_cached, ms, ended, usd)
     values ($1, 'words', 'writer', 0, 0, 0, 1, 'done', $2)`,
    [askId, usd],
  );

describe("the ending of a puzzle that is done", () => {
  it("is thought of, staged and staged again once it is a game, and kept by the puzzle", async () => {
    const { askId, puzzleId } = await landed();
    const before = await db.job(askId);
    const { model, calls, tasks } = fakeModel();
    start(model);
    const ending = await over(puzzleId);
    expect(turnOf(ending)).toBe(TURNS.again);
    expect(ending).toMatchObject({
      ask_id: askId,
      leased_until: null,
      tries_by_step: {},
    });
    expect(tasks()).toEqual(ENDINGS);
    expect(calls[2]!.pictures).toEqual([{ png: "c3RpbGxz" }]);
    expect((await db.calls(askId)).slice(-3).map((c) => c.step)).toEqual(
      ENDINGS,
    );
    // The puzzle's own row has nothing of it.
    expect(await db.job(askId)).toEqual(before);
    await tick();
    expect(tasks()).toHaveLength(3);
  });

  it("INV-S11: what is logged of it is ids, steps, codes and times", async () => {
    const { askId, puzzleId } = await landed();
    start(fakeModel().model);
    await over(puzzleId);
    await waitFor(() =>
      expect(lines.join("\n")).toMatch(/ending step .*next=done/),
    );
    const said = lines.join("\n");
    expect(said).toContain(`ask=${askId}`);
    expect(said).not.toMatch(/farm|Field Work|Turn Round|letters|SCARECROW/i);
  });

  it("is made only where the ask says so, and not before the puzzle is a game", async () => {
    const plain = await landed({ stages: false });
    const askId = await db.ask();
    await db.end(askId, "failed");
    await db.ask();
    const { model, staged } = fakeModel();
    start(model);
    await tick(400);
    expect(staged()).toEqual([]);
    expect(await db.ending(plain.puzzleId)).toBeUndefined();
  });

  it("INV-6: words that are kept, name somebody or were turned are not in any call", async () => {
    for (const keep of ["kept", "names", "turned"] as const) {
      const { askId, puzzleId } = await landed();
      if (keep === "kept")
        await db.rows(
          "update slop_asks set words_private = true where ask_id = $1",
          [askId],
        );
      else
        await db.rows(
          `update slop_jobs set work = jsonb_set(work, $2, $3) where ask_id = $1`,
          keep === "names"
            ? [askId, "{reading,names}", '["Gary Pellman"]']
            : [askId, "{reading,verdict}", '"turn"'],
        );
      const { model, calls } = fakeModel();
      const maker = start(model);
      await over(puzzleId);
      await maker.stop();
      makers.length = 0;
      expect(calls).toHaveLength(3);
      for (const { user } of calls) {
        expect(user, keep).not.toContain(WORDS);
        expect(user).not.toContain("Pellman");
      }
    }
  });
});

describe("puzzles go first", () => {
  it("an ending is begun when nobody waits for a puzzle, and a puzzle never waits for one", async () => {
    const { puzzleId } = await landed();
    const asks = [await db.ask(), await db.ask(), await db.ask()];
    let open = (): void => {};
    const gate = new Promise<undefined>((resolve) => {
      open = () => resolve(undefined);
    });
    // Every puzzle waits at its first call, so the third is still in the line.
    const { model, staged } = fakeModel(({ task }) =>
      task === "words" ? gate : undefined,
    );
    start(model);
    await tick(300);
    expect(staged()).toEqual([]);
    open();
    for (const askId of asks)
      await until(async () => (await db.job(askId))?.finished_at);
    expect(turnOf(await over(puzzleId))).toBe(TURNS.again);
  });

  it("with an ending in hand two puzzles are still made at once", async () => {
    const { puzzleId } = await landed();
    const { model } = fakeModel(({ task }, signal) =>
      task === "stage" ? untilLetGo(signal) : undefined,
    );
    start(model);
    await until(async () => (await db.ending(puzzleId))?.leased_until);
    const asks = [await db.ask(), await db.ask()];
    for (const askId of asks)
      expect(
        (
          await until(async () => {
            const job = await db.job(askId);
            return job?.finished_at ? job : null;
          })
        ).state,
      ).toBe("done");
    expect((await db.ending(puzzleId))!.finished_at).toBeNull();
  });

  it("takes from the day only what every puzzle being made, and one more, can do without", async () => {
    const { puzzleId, askId } = await landed();
    await db.rows("delete from slop_calls");
    const held = await taken();
    const room = dayUsd - puzzleUsd;
    await spent(room - 0.5);
    const call = await held.pay("ideas", "writer", 0.5);
    expect(call).toEqual({ id: expect.any(String) });
    expect(await held.pay("ideas", "writer", 0.01)).toBe("noRoom");
    // One is being made, which may still use all of its own less what it has.
    await db.rows("delete from slop_calls");
    const running = await db.ask();
    await spent(0.3, running);
    await spent(room - puzzleUsd - 0.5);
    expect(await held.pay("ideas", "writer", 0.5)).toEqual({
      id: expect.any(String),
    });
    expect(await held.pay("ideas", "writer", 0.01)).toBe("noRoom");
    expect(held.over.aborted).toBe(false);
    expect((await db.ending(puzzleId))!.ask_id).toBe(askId);
  });

  it("and from the month", async () => {
    await landed();
    await db.rows("delete from slop_calls");
    const held = await taken();
    await db.rows(
      `insert into slop_calls (ask_id, step, model, tokens_in, tokens_out, tokens_cached, ms, ended, usd, at)
       values ($1, 'words', 'writer', 0, 0, 0, 1, 'done', $2, clock_timestamp())`,
      [randomUUID(), monthUsd - puzzleUsd],
    );
    expect(await held.pay("ideas", "writer", 0.01)).toBe("noRoom");
  });

  it("waits while an ask is being written, so neither takes the other's room", async () => {
    await landed();
    const held = await taken();
    const asking = await db.pool.connect();
    await asking.query("begin");
    await asking.query(
      "select pg_advisory_xact_lock(hashtextextended('slop_asking', 0))",
    );
    const paying = held.pay("ideas", "writer", 0.01);
    expect(await Promise.race([paying, tick().then(() => "waits")])).toBe(
      "waits",
    );
    await asking.query("commit");
    asking.release();
    expect(await paying).toEqual({ id: expect.any(String) });
  });

  it("with no room there is no ending, one line says why, and the puzzle is as it was", async () => {
    const { askId, puzzleId } = await landed();
    const before = await db.job(askId);
    await spent(dayUsd - puzzleUsd);
    const { model, calls } = fakeModel();
    start(model);
    expect((await over(puzzleId)).show).toBeNull();
    expect(calls).toEqual([]);
    expect(
      lines.filter((line) => line === "slop spending code=noRoom"),
    ).toHaveLength(1);
    expect(await db.job(askId)).toEqual(before);
  });
});

describe("how an ending is held", () => {
  it("by one maker, for as long as a puzzle is", async () => {
    const { puzzleId } = await landed();
    const claims = await Promise.all(
      Array.from({ length: 6 }, () => endings().claim()),
    );
    const held = claims.filter((one) => one !== null);
    expect(held).toHaveLength(1);
    expect(held[0]!.work).toEqual(NEW_ENDING);
    expect(held[0]!.leftMs).toBeGreaterThan(endingMs - 60_000);
    expect(await endings().claim()).toBeNull();
    await db.age(held[0]!.askId, LEASE);
    expect((await endings().claim())!.askId).toBe(held[0]!.askId);
    // The first has lost it, and writes nothing more.
    expect(await held[0]!.save({ ...NEW_ENDING, next: "done" })).toBe(false);
    expect((await db.ending(puzzleId))!.finished_at).toBeNull();
  });

  it("a call is on the count at its most before it is made, and the next maker takes off what the last one lost", async () => {
    const { askId } = await landed();
    const held = await taken();
    const puzzleCalls = (await db.calls(askId)).length;
    await held.pay("ideas", "writer", 0.4);
    expect((await db.calls(askId))[puzzleCalls]).toEqual({
      step: "ideas",
      model: "writer",
      ended: "begun",
    });
    await db.age(askId, LEASE);
    // And not what the puzzle used.
    expect((await taken()).lostUsd).toBeCloseTo(0.4, 10);
  });

  it("killed in any step: the next carries on from the last call saved, which is not paid for again", async () => {
    for (const last of ENDINGS) {
      const { puzzleId, askId } = await landed();
      let dead = false;
      const pool = {
        connect: () => (dead ? new Promise(() => {}) : db.pool.connect()),
        query: (...args: Parameters<Pool["query"]>) =>
          dead ? new Promise(() => {}) : db.pool.query(...args),
      } as unknown as Pool;
      const { model, tasks } = fakeModel(({ task }) => {
        if (task === last) dead ||= !tasks().slice(0, -1).includes(last);
        return undefined;
      });
      start(model, { pool });
      await until(async () => dead);
      makers.length = 0;
      await db.age(askId, LEASE);
      start(model);
      expect(turnOf(await over(puzzleId)), last).toBe(TURNS.again);
      expect(tasks()).toEqual([
        ...ENDINGS.slice(0, ENDINGS.indexOf(last)),
        last,
        ...ENDINGS.slice(ENDINGS.indexOf(last)),
      ]);
      await makers.pop()!.stop();
    }
  });

  it("told to stop: it is given back at once, and the step in hand does not count", async () => {
    const { puzzleId } = await landed();
    const { model } = fakeModel(({ task }, signal) =>
      task === "stage" ? untilLetGo(signal) : undefined,
    );
    const maker = start(model);
    await until(
      async () => (await db.ending(puzzleId))?.tries_by_step["stage"] === 1,
    );
    await tick();
    await maker.stop();
    const left = (await db.ending(puzzleId))!;
    expect(left.leased_until).toBeNull();
    expect(left.tries_by_step).toEqual({});
    expect(left.work!["next"]).toBe("stage");
    const next = fakeModel();
    start(next.model);
    expect(turnOf(await over(puzzleId))).toBe(TURNS.again);
    expect(next.tasks()).toEqual(["stage", "again"]);
  });
});

describe("an ending that comes to less, or to nothing", () => {
  it("the first show stands when the second cannot be had", async () => {
    for (const again of [{ text: "no show" }, { ended: "refused" }] as const) {
      const { puzzleId } = await landed();
      const maker = start(
        fakeModel(({ task }) => (task === "again" ? again : undefined)).model,
      );
      expect(turnOf(await over(puzzleId))).toBe(TURNS.stage);
      await maker.stop();
      makers.length = 0;
    }
  });

  it("out of time with the first show in hand, it stands; with none there is no ending", async () => {
    const stopsAt = async (task: string) => {
      const { puzzleId, askId } = await landed();
      const maker = start(
        fakeModel((call, signal) =>
          call.task === task ? untilLetGo(signal) : undefined,
        ).model,
      );
      await until(
        async () => (await db.ending(puzzleId))?.tries_by_step[task] === 1,
      );
      await maker.stop({ blameless: false });
      makers.length = 0;
      await db.rows(
        "update slop_asks set ended_at = ended_at - $2 * interval '1 millisecond' where ask_id = $1",
        [askId, endingMs],
      );
      const next = fakeModel();
      const last = start(next.model);
      const ending = await over(puzzleId);
      await last.stop();
      makers.length = 0;
      expect(next.calls).toEqual([]);
      return turnOf(ending);
    };
    expect(await stopsAt("again")).toBe(TURNS.stage);
    expect(await stopsAt("stage")).toBeUndefined();
  });

  it("a step that ends its maker each time is started twice at most", async () => {
    const { puzzleId, askId } = await landed();
    for (const _ of [1, 2]) {
      void _;
      const held = await taken();
      await held.begin("ideas", (held.tries["ideas"] ?? 0) + 1);
      await db.age(askId, LEASE);
    }
    const { model, calls } = fakeModel();
    start(model);
    expect((await over(puzzleId)).show).toBeNull();
    expect(calls).toEqual([]);
  });

  it("no call is made that could take it past its own limit", async () => {
    const { puzzleId } = await landed();
    const { model, tasks } = fakeModel();
    start(model, { endingUsd: 0.03 });
    expect(turnOf(await over(puzzleId))).toBe(TURNS.stage);
    expect(tasks()).toEqual(["ideas", "stage"]);
  });

  it("an account that goes in the middle: its call is let go, and nothing is kept of what was typed", async () => {
    const { askId, puzzleId } = await landed();
    const { model } = fakeModel(({ task }, signal) =>
      task === "again" ? untilLetGo(signal) : undefined,
    );
    const maker = start(model);
    await until(
      async () => (await db.ending(puzzleId))?.tries_by_step["again"] === 1,
    );
    await db.erase(askId);
    await maker.stop();
    makers.length = 0;
    await db.age(askId, LEASE);
    expect(await endings().claim()).toBeNull();
    // The maker may have seen that the account is gone, and given it up, before it was stopped.
    await endings().finishOld();
    expect((await db.ending(puzzleId))?.finished_at).not.toBeNull();
    expect(await endings().tidy()).toBe(1);
    expect(await db.ending(puzzleId)).toMatchObject({ show: null, work: null });
  });

  it("the work goes a day after, and the show stays, for a puzzle whose waiting room is gone too", async () => {
    const { puzzleId } = await landed();
    start(fakeModel().model);
    await over(puzzleId);
    expect(await endings().tidy()).toBe(0);
    await db.rows(
      "update slop_endings set finished_at = finished_at - interval '25 hours'",
    );
    expect(await endings().tidy()).toBe(1);
    await db.rows("delete from slop_rooms");
    const kept = (await db.ending(puzzleId))!;
    expect(kept.work).toBeNull();
    expect(turnOf(kept)).toBe(TURNS.again);
  });
});
