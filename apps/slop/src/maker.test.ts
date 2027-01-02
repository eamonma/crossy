// The loop on a real Postgres, with a model that costs nothing and a builder that has one board. A maker
// that is killed can no longer write to the database, not even to give the lease back.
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
import { compile, migrate } from "@crossy/studio";
import type { GridPort, ModelCall, ModelReply } from "@crossy/slop";
import { openEndings } from "./endings";
import type { Making } from "./job";
import { startMaker } from "./maker";
import type { Maker } from "./maker";
import type { Model } from "./model";
import { openTables } from "./tables";
import type { Held, Tables } from "./tables";
import { ANSWERS, grids, MASK, ROWS, words } from "./testing/board";
import { IDEA, openBrain, TITLE } from "./testing/brain";
import { readable, startDatabase, WORDS } from "./testing/database";
import type { Database, Job } from "./testing/database";

const LEASE = 20_000;
const MINUTE = 60_000;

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

/** What each call could cost at the most. It costs 0.01. */
const MOST = 0.012;

type Answer = Partial<ModelReply> | object | string;
/** What it says to one call instead of its usual answer, or undefined. `signal` fires when it is let go. */
type Script = (
  call: ModelCall,
  signal: AbortSignal,
) => Promise<Answer | undefined> | Answer | undefined;

/** One mind for every maker of a test, as the real one is. */
function fakeModel(script: Script = () => undefined) {
  const brain = openBrain();
  const calls: ModelCall[] = [];
  const model: Model = {
    most: () => MOST,
    async ask(call, signal) {
      calls.push(call);
      const said = (await script(call, signal)) ?? brain(call);
      const usual: ModelReply = {
        ended: "done",
        text: typeof said === "string" ? said : JSON.stringify(said),
        tokensIn: 100,
        tokensCached: 50,
        tokensOut: 10,
        usd: 0.01,
      };
      return typeof said === "object" && "ended" in said
        ? { ...usual, ...said }
        : usual;
    },
  };
  return { model, calls, tasks: () => calls.map((call) => call.task) };
}
const DROPPED: Partial<ModelReply> = { ended: "dropped", text: "" };
/** Answers when it is let go, as an adapter does. */
const untilLetGo = (signal: AbortSignal): Promise<Answer> =>
  new Promise((resolve) => {
    const go = (): void => resolve(DROPPED);
    if (signal.aborted) go();
    signal.addEventListener("abort", go);
  });

function start(
  model: Model,
  {
    pool = db.pool,
    tables = openTables(pool),
    ...more
  }: Partial<Omit<Making, "model">> & {
    readonly tables?: Tables;
    /** What the endings are held through. */
    readonly pool?: Pool;
    readonly puzzleUsd?: number;
  } = {},
): Maker {
  const { puzzleUsd = 5, ...making } = more;
  const stills = { draw: () => Promise.resolve({ png: "c3RpbGxz" }) };
  const price = { in: 1, out: 1, read: 1, write: 1 };
  const maker = startMaker(
    tables,
    openEndings(pool),
    {
      model,
      grids,
      words,
      stills,
      settings: {
        puzzleUsd,
        endingUsd: 1,
        models: {
          main: { name: "writer", price },
          small: { name: "solver", price },
        },
      },
      ...making,
    },
    { lookEveryMs: 20 },
  );
  makers.push(maker);
  return maker;
}

/** One claim only: no second claim can be in flight when we expire the lease. */
function mortal() {
  let dead = false;
  const pool = {
    query: (...args: Parameters<Pool["query"]>) =>
      dead
        ? Promise.reject(new Error("maker stopped"))
        : db.pool.query(...args),
  } as unknown as Pool;
  const tables = openTables(pool);
  let taken = false;
  return {
    die: () => void (dead = true),
    isDead: () => dead,
    /** `after` hears of each step as it is saved. */
    tables: (after: (nth: number) => void = () => {}): Tables => ({
      ...tables,
      async claim() {
        if (taken) return null;
        const held = await tables.claim();
        if (held === null) return null;
        taken = true;
        let nth = 0;
        const save: Held["save"] = async (saved) => {
          const done = await held.save(saved);
          after((nth += 1));
          return !dead && done;
        };
        return { ...held, save, release: () => Promise.resolve() };
      },
    }),
  };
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
const over = (askId: string): Promise<Job> =>
  until(async () => {
    const job = await db.job(askId);
    return job !== undefined && job.finished_at !== null && job;
  });
/** The log has it, or soon does: a job is over in the table a moment before the maker says why. */
const told = (what: string | RegExp): Promise<void> =>
  waitFor(() => expect(lines.join("\n")).toMatch(what));
const tick = (ms = 100): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

const USUAL = ["words", "pick", "write", "verify", "cold", "half"];
/** A bigger board has more batches, and the last three calls are made side by side. */
const kinds = (tasks: readonly string[]): string[] => [...new Set(tasks)];

describe("one puzzle", () => {
  it("from an ask to a document that compiles, every clue accepted, and the time and the lease as they should be", async () => {
    const { model, tasks } = fakeModel();
    const askId = await db.ask();
    start(model);
    const job = await over(askId);
    expect(job).toMatchObject({
      state: "done",
      checked: true,
      names_someone: false,
      title: TITLE,
      idea: IDEA,
      turned: null,
      mask: MASK,
      failed: null,
      leased_until: null,
      patterns: [1, 2, 3].map((n) => ({ n, mask: MASK })),
    });
    expect(job.tries_by_step).toEqual({});
    const document = migrate(job.document);
    expect(compile(document).puzzle.clues.across.length).toBeGreaterThan(10);
    const clues = Object.values(document.answers).flatMap((a) => a.clues ?? []);
    expect(clues.length).toBeGreaterThan(25);
    expect(clues.every((clue) => clue.accepted)).toBe(true);
    expect(kinds(tasks())).toEqual(USUAL);
    const calls = await db.calls(askId);
    expect(calls).toHaveLength(tasks().length);
    expect(kinds(calls.map((call) => call.model))).toEqual([
      "writer",
      "solver",
    ]);
    expect(kinds(calls.map((call) => call.step))).toEqual([
      "words",
      "pick",
      "clues",
      "checks",
    ]);
  });

  it("the same ask gives the builder the same seed, whoever makes it", async () => {
    const seeds: number[] = [];
    const heard: GridPort = {
      build: (search, tried) => {
        seeds.push(search.seed);
        return grids.build(search, tried);
      },
    };
    const first = await db.ask();
    start(fakeModel().model, { grids: heard });
    await over(first);
    await db.rows("delete from slop_jobs");
    await over(first);
    expect(seeds).toHaveLength(2);
    expect(seeds[1]).toBe(seeds[0]);
  });

  it("two are made at once, and a third waits its turn", async () => {
    let open = (): void => {};
    const gate = new Promise<undefined>((resolve) => {
      open = () => resolve(undefined);
    });
    const { model, tasks } = fakeModel(() => gate);
    const asks = [await db.ask(), await db.ask(), await db.ask()];
    start(model);
    await until(async () => tasks().length === 2);
    await tick();
    expect(tasks()).toHaveLength(2);
    expect(await db.job(asks[2]!)).toBeUndefined();
    open();
    for (const ask of asks) expect((await over(ask)).state).toBe("done");
  });

  it("the patterns tried are written as the builder goes, and are black squares and nothing else (INV-6)", async () => {
    let finish = (): void => {};
    const slow: GridPort = {
      build: async (search, tried) => {
        for (let i = 0; i < 20; i += 1) tried?.(ROWS);
        tried?.(["PIGEON"]);
        await new Promise<void>((resolve) => (finish = resolve));
        tried?.(ROWS);
        return grids.build(search);
      },
    };
    const askId = await db.ask();
    start(fakeModel().model, { grids: slow });
    const during = await until(async () => {
      const job = await db.job(askId);
      return job?.state === "grid" && job.patterns.length > 0 && job;
    });
    expect(during.mask).toBeNull();
    expect(during.patterns.map((p) => p.n)).toEqual(
      Array.from({ length: 20 }, (_, i) => i + 1),
    );
    finish();
    const { patterns } = await over(askId);
    expect(patterns.at(-1)).toEqual({ n: 21, mask: MASK });
    for (const { mask, ...more } of patterns) {
      expect(mask.join("")).toMatch(/^[.#]{81}$/);
      expect(Object.keys(more)).toEqual(["n"]);
    }
  });
});

describe("a maker that goes, and another that carries on", () => {
  /** What one maker, left alone, asks of the model. */
  const alone = async (): Promise<string[]> => {
    const { model, tasks } = fakeModel();
    const askId = await db.ask();
    start(model);
    await over(askId);
    await makers.pop()!.stop();
    return tasks();
  };

  it("killed after any step: nothing is paid for twice, and the puzzle is made", async () => {
    const usual = await alone();
    for (let step = 1; step <= 6; step += 1) {
      const { model, tasks } = fakeModel();
      const first = mortal();
      const askId = await db.ask();
      start(model, {
        tables: first.tables((nth) => nth === step && first.die()),
      });
      await until(async () => first.isDead());
      await makers.pop()!.stop();
      await db.age(askId, LEASE);
      start(model);
      const job = await over(askId);
      expect(job.state, `after step ${step}`).toBe("done");
      expect(tasks().sort(), `after step ${step}`).toEqual([...usual].sort());
      expect(await db.calls(askId)).toHaveLength(usual.length);
      await makers.pop()!.stop();
    }
  });

  it("killed in the middle of any step: only that step is paid for again", async () => {
    const usual = await alone();
    const stepOf: Record<string, readonly string[]> = {
      words: ["words"],
      pick: ["pick"],
      write: ["write"],
      half: ["verify", "cold", "half"],
    };
    for (const [task, again] of Object.entries(stepOf)) {
      const first = mortal();
      // With all of the step's calls in hand: each was written down before it was made.
      let left = usual.filter((one) => one === task).length;
      const { model, tasks } = fakeModel((call) => {
        if (call.task === task && (left -= 1) === 0) first.die();
        return undefined;
      });
      const askId = await db.ask();
      start(model, { tables: first.tables() });
      await until(async () => first.isDead());
      await makers.pop()!.stop();
      await db.age(askId, LEASE);
      start(model);
      expect((await over(askId)).state, task).toBe("done");
      const twice = usual.filter((one) => again.includes(one));
      expect(tasks().sort(), task).toEqual([...usual, ...twice].sort());
      // The one it died with is on the count at its most, since nobody can say what it cost.
      const calls = await db.calls(askId);
      expect(calls, task).toHaveLength(tasks().length);
      expect(
        calls.some(({ ended }) => ended === "begun"),
        task,
      ).toBe(true);
      await makers.pop()!.stop();
    }
  });

  it("what a call cost before the maker died counts against the puzzle", async () => {
    const first = mortal();
    const { model } = fakeModel((call) => {
      if (call.task !== "words") return undefined;
      return first.isDead() ? undefined : DROPPED;
    });
    // The first call is written down, and then the maker dies.
    const tables = first.tables();
    const askId = await db.ask();
    start(model, {
      tables: {
        ...tables,
        async claim() {
          const held = await tables.claim();
          return (
            held && {
              ...held,
              paid: async (...call) => {
                await held.paid(...call);
                first.die();
              },
            }
          );
        },
      },
    });
    await until(async () => first.isDead());
    await makers.pop()!.stop();
    await db.age(askId, LEASE);
    start(model, { puzzleUsd: 0.025 });
    const job = await over(askId);
    // One of 0.01 before and one after, and a third could go past 0.025.
    expect(job).toMatchObject({ state: "failed", failed: "unfinished" });
    expect(await db.calls(askId)).toEqual([
      { step: "words", model: "writer", ended: "dropped" },
      { step: "words", model: "writer", ended: "done" },
    ]);
  });

  it("two makers and one ask: it is made once", async () => {
    const usual = await alone();
    const { model, tasks } = fakeModel();
    for (let i = 0; i < 2; i += 1) start(model);
    const askId = await db.ask();
    expect((await over(askId)).state).toBe("done");
    await tick();
    expect(tasks().sort()).toEqual([...usual].sort());
  });

  it("one so slow that its lease ran out writes nothing more, and lets its calls go", async () => {
    let letGo = 0;
    let isFirst = true;
    const { model } = fakeModel(async (call, signal) => {
      if (call.task !== "write" || !isFirst) return undefined;
      isFirst = false;
      await untilLetGo(signal);
      letGo += 1;
      // It answers all the same, with clues that would be saved if anyone still listened.
      return { "1A": ["The slow one's clue"] };
    });
    const askId = await db.ask();
    start(model);
    await until(async () => !isFirst);
    await db.age(askId, LEASE);
    const second = start(model);
    const job = await over(askId);
    // The first finds out at its next renewal.
    await until(async () => letGo === 1);
    await tick();
    expect(job.state).toBe("done");
    expect(await db.job(askId)).toEqual(job);
    expect(JSON.stringify(job)).not.toContain("slow one");
    await second.stop();
  });

  it("a step that ends its maker each time is started twice, and then the ask fails", async () => {
    let starts = 0;
    const broken: GridPort = {
      build: () => {
        starts += 1;
        return Promise.reject(new Error("PIGEON"));
      },
    };
    const askId = await db.ask();
    start(fakeModel().model, { grids: broken });
    expect(await over(askId)).toMatchObject({
      state: "failed",
      failed: "unfinished",
    });
    expect(starts).toBe(2);
    await told("why=tooOften");
    expect(lines.join("\n")).not.toContain("PIGEON");
  });
});

describe("told to stop", () => {
  it("SIGTERM: nothing new is taken, the lease is given back at once, and the step in hand does not count", async () => {
    let held = 0;
    let isStopping = false;
    const { model, tasks } = fakeModel(async (call, signal) => {
      if (call.task !== "write" || isStopping) return undefined;
      held += 1;
      return untilLetGo(signal);
    });
    const askId = await db.ask();
    const first = start(model);
    await until(async () => held === 1);
    const from = Date.now();
    isStopping = true;
    await first.stop();
    expect(Date.now() - from).toBeLessThan(2_000);
    const left = (await db.job(askId))!;
    expect(left).toMatchObject({
      state: "clues",
      leased_until: null,
      finished_at: null,
    });
    expect(left.tries_by_step).toEqual({});
    // What the call had cost was written before the lease went.
    expect((await db.calls(askId)).at(-1)).toMatchObject({
      step: "clues",
      ended: "dropped",
    });
    const later = await db.ask();
    await tick();
    expect(await db.job(later)).toBeUndefined();
    start(model);
    expect((await over(askId)).state).toBe("done");
    expect((await over(later)).state).toBe("done");
    // The words were not asked for again.
    expect(tasks().filter((task) => task === "words")).toHaveLength(2);
  });

  it("a build in hand is not waited for", async () => {
    let isBuilding = false;
    const endless: GridPort = {
      build: () => {
        isBuilding = true;
        return new Promise(() => {});
      },
    };
    const askId = await db.ask();
    const first = start(fakeModel().model, { grids: endless });
    await until(async () => isBuilding);
    await first.stop();
    expect((await db.job(askId))!.leased_until).toBeNull();
  });

  it("because something here broke: the step in hand counts", async () => {
    let isBuilding = false;
    const endless: GridPort = {
      build: () => {
        isBuilding = true;
        return new Promise(() => {});
      },
    };
    const askId = await db.ask();
    const first = start(fakeModel().model, { grids: endless });
    await until(async () => isBuilding);
    await first.stop({ blameless: false });
    expect(await db.job(askId)).toMatchObject({
      leased_until: null,
      tries_by_step: { grid: 1 },
    });
  });

  it("the person stopped it: its call is let go, and no other is made", async () => {
    let isWriting = false;
    const { model, tasks } = fakeModel((call, signal) => {
      if (call.task !== "write") return undefined;
      isWriting = true;
      return untilLetGo(signal);
    });
    const askId = await db.ask();
    start(model);
    await until(async () => isWriting);
    await db.end(askId);
    const job = await until(async () => {
      const now = await db.job(askId);
      return now?.leased_until === null && now;
    });
    await tick();
    expect(job).toMatchObject({ state: "clues", finished_at: null });
    expect(tasks()).toEqual(["words", "pick", "write"]);
    expect((await db.calls(askId)).at(-1)!.ended).toBe("dropped");
  });

  it("the person stopped it between two steps: the next is not begun", async () => {
    const { model, tasks } = fakeModel(async (call) => {
      if (call.task === "pick")
        await db.rows(
          "update slop_asks set ended_at = now(), ended_how = 'stopped'",
        );
      return undefined;
    });
    const askId = await db.ask();
    start(model);
    await until(async () => (await db.job(askId))?.leased_until === null);
    await tick();
    expect(tasks()).toEqual(["words", "pick"]);
    expect((await db.job(askId))!.mask).toBeNull();
  });
});

describe("what ends a puzzle", () => {
  /** A maker's tables, but for one act of a job it holds. */
  const but = (more: (held: Held) => Partial<Held>): Tables => {
    const tables = openTables(db.pool);
    return {
      ...tables,
      async claim() {
        const held = await tables.claim();
        return held && { ...held, ...more(held) };
      },
    };
  };

  it("a call that cannot be written down is not made", async () => {
    const { model, tasks } = fakeModel();
    const askId = await db.ask();
    start(model, {
      tables: but(() => ({ pay: () => Promise.reject(new Error("PIGEON")) })),
    });
    expect(await over(askId)).toMatchObject({ state: "failed" });
    expect(tasks()).toEqual([]);
    await told("in=pay");
    expect(lines.join("\n")).not.toContain("PIGEON");
  });

  it("what a call cost, when that cannot be written, stays at its most and the puzzle is made", async () => {
    const { model, tasks } = fakeModel();
    const askId = await db.ask();
    start(model, {
      tables: but(() => ({ paid: () => Promise.reject(new Error("PIGEON")) })),
    });
    expect((await over(askId)).state).toBe("done");
    const [row] = await db.rows<{ usd: number; n: number }>(
      "select sum(usd)::float8 as usd, count(*)::int as n from slop_calls where ask_id = $1 and ended = 'begun'",
      [askId],
    );
    expect(row!.n).toBe(tasks().length);
    expect(row!.usd).toBeCloseTo(tasks().length * MOST, 6);
  });

  it("the month, whatever the API let in: no call, and the ask fails", async () => {
    await db.rows(
      `insert into slop_calls (ask_id, step, model, tokens_in, tokens_out, tokens_cached, ms, ended, usd)
       values (gen_random_uuid(), 'words', 'writer', 0, 0, 0, 0, 'done', $1)`,
      [SLOP_LIMITS.monthStopUsd],
    );
    const { model, tasks } = fakeModel();
    const askId = await db.ask();
    start(model);
    expect(await over(askId)).toMatchObject({
      state: "failed",
      failed: "unfinished",
    });
    expect(tasks()).toEqual([]);
    await told("slop spending code=monthFull");
  });

  it("the most it may use: no call past it", async () => {
    const { model, tasks } = fakeModel();
    const askId = await db.ask();
    start(model, { puzzleUsd: 0.025 });
    expect(await over(askId)).toMatchObject({
      state: "failed",
      failed: "unfinished",
      document: null,
    });
    expect(tasks()).toEqual(["words", "pick"]);
    await told("why=overBudget");
  });

  it("three minutes, wherever they went: in the line, in a call, or with a maker that died", async () => {
    const { model, tasks } = fakeModel((call, signal) =>
      call.task === "pick" ? untilLetGo(signal) : undefined,
    );
    const waited = await db.ask({ ago: 3 * MINUTE + 1 });
    const nearly = await db.ask({ ago: 3 * MINUTE - 1500 });
    start(model);
    for (const askId of [waited, nearly])
      expect(await over(askId)).toMatchObject({
        state: "failed",
        failed: "unfinished",
      });
    expect(await db.calls(waited)).toEqual([]);
    expect(tasks()).toEqual(["words", "pick"]);
    await told(`ask=${waited} why=outOfTime`);
    await told(new RegExp(`ask=${nearly} step=pick .*why=outOfTime`));
  });

  it("the model will not take the words: refused, and nothing of them is told", async () => {
    for (const said of [{ verdict: "refuse" }, { ended: "refused" }]) {
      const askId = await db.ask();
      start(fakeModel(() => said).model);
      expect(await over(askId)).toMatchObject({
        state: "failed",
        failed: "refused",
        checked: false,
        title: null,
        idea: null,
        turned: null,
      });
      await makers.pop()!.stop();
    }
  });

  it("a call that drops, or says nothing that can be read, is made once more; twice is the end", async () => {
    for (const bad of [DROPPED, "I would rather not say.", "{", "[]", ""]) {
      let nth = 0;
      const once = fakeModel((call) =>
        call.task === "pick" && (nth += 1) === 1 ? bad : undefined,
      );
      const askId = await db.ask();
      start(once.model);
      expect((await over(askId)).state).toBe("done");
      await makers.pop()!.stop();

      const always = fakeModel((call) =>
        call.task === "pick" ? bad : undefined,
      );
      const other = await db.ask();
      start(always.model);
      expect(await over(other)).toMatchObject({
        state: "failed",
        failed: "unfinished",
      });
      expect(always.tasks()).toEqual(["words", "pick", "pick"]);
      await makers.pop()!.stop();
    }
  });

  it("an answer of the right form and no sense never becomes a puzzle", async () => {
    const nonsense = [
      { verdict: "make", title: 7, words: "PIGEON", names: { a: 1 } },
      { verdict: "make", title: TITLE, words: [{ written: "\0\ud800" }, null] },
      { verdict: "perhaps" },
    ];
    for (const said of nonsense) {
      const askId = await db.ask();
      start(fakeModel((c) => (c.task === "words" ? said : undefined)).model);
      expect(await over(askId)).toMatchObject({
        state: "failed",
        failed: "noCrossword",
      });
      await makers.pop()!.stop();
    }
    const askId = await db.ask();
    start(
      fakeModel((c) =>
        c.task === "write" || c.task === "fix"
          ? { "1A": [{}, 4], "99Z": ["?"], constructor: ["?"] }
          : undefined,
      ).model,
    );
    expect(await over(askId)).toMatchObject({
      state: "failed",
      failed: "unfinished",
      document: null,
    });
  });
});

describe("INV-6 and INV-S11: what is told", () => {
  const read = async (askId: string): Promise<string> =>
    readable((await db.job(askId))!);

  it("no answer, clue or typed word in a log line at any time, and none in a column the API reads", async () => {
    const seen: string[] = [];
    const { model } = fakeModel(async (call) => {
      seen.push(await read(askId));
      // A title and an idea with an answer in each, and a sentence that says a name.
      return call.task === "words"
        ? {
            verdict: "turn",
            names: ["Bernadette"],
            title: "Goat, Bernadette",
            idea: "Ask Bernadette about the scarecrow.",
            turned: "It is about a scarecrow now.",
            words: ["scarecrow", "barn", "goat", "tractor", "hayloft"],
          }
        : undefined;
    });
    const askId = await db.ask({ words: "bernadette is a goat" });
    start(model);
    // It has no title that can be shown, so it is asked for once more and then fails.
    seen.push(await over(askId).then(() => read(askId)));
    await makers.pop()!.stop();

    const good = fakeModel(async (call) => {
      seen.push(await read(other));
      return call.task === "pick" ? DROPPED : undefined;
    });
    const other = await db.ask();
    start(good.model);
    seen.push(await over(other).then(() => read(other)));
    await makers.pop()!.stop();

    const whole = await db.ask();
    start(
      fakeModel(async () => {
        seen.push(await read(whole));
        return undefined;
      }).model,
    );
    const job = await over(whole);
    seen.push(await read(whole));

    // The control: the letters and the clues are where a mistake would find them.
    expect(JSON.stringify(job.work)).toContain("SCARECROW");
    expect(JSON.stringify(job.document)).toContain("Xq1z");
    expect(seen.length).toBeGreaterThan(10);
    for (const secret of [...ANSWERS, "GOAT", "Xq", "Bernadette"])
      for (const said of seen)
        expect(said.toUpperCase()).not.toContain(secret.toUpperCase());
    const heard = lines.join("\n");
    expect(lines.length).toBeGreaterThan(10);
    for (const secret of [
      ...ANSWERS,
      "Xq",
      WORDS,
      "bernadette",
      TITLE,
      IDEA,
      "farm",
    ])
      expect(heard.toUpperCase()).not.toContain(secret.toUpperCase());
  });

  it("a fault of the database's, whose message holds the row, is logged by its code", async () => {
    await db.rows(
      "alter table slop_jobs add constraint no_title check (title is null) not valid",
    );
    try {
      const askId = await db.ask();
      start(fakeModel().model);
      await until(async () => lines.some((line) => line.includes("23514")));
      expect((await over(askId)).failed).toBe("unfinished");
      expect(lines.join("\n")).not.toContain(TITLE);
    } finally {
      await db.rows("alter table slop_jobs drop constraint no_title");
    }
  });
});

describe("the heartbeat", () => {
  it("is written at once, and says when for whoever asks after its health", async () => {
    const maker = start(fakeModel().model);
    expect(maker.beatAt).toBeNull();
    await until(async () => maker.beatAt);
    const rows = await db.rows<{ beat_at: Date }>("select * from slop_maker");
    expect(rows).toHaveLength(1);
  });

  it("words that were erased take what was made of them along", async () => {
    const askId = await db.ask();
    start(fakeModel().model);
    await over(askId);
    await makers.pop()!.stop();
    await db.erase(askId);
    start(fakeModel().model);
    await until(async () => (await db.job(askId))!.title === null);
    expect(await db.job(askId)).toMatchObject({ document: null, work: null });
  });
});
