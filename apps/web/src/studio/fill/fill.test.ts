// The port end to end: the page's side and the worker's side, joined by copied messages as a real
// worker's are, on the shipped word list.
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import {
  decodeWordList,
  TracePlayer,
  WORD_LISTS,
  type FillProgress,
  type FillRequest,
  type FillResult,
  type Lexicon,
} from "@crossy/fill";
import { afterEach, describe, expect, test, vi } from "vitest";
import { createFillClient, type FillStatus, type WorkerLike } from "./client";
import { createHost } from "./host";
import type { HostOptions } from "./host";
import { loadWordList } from "./loadWordList";
import type { FromWorker, ToWorker } from "./messages";
import { FillError } from "../contracts/fill";

const file = readFileSync(
  new URL(
    `../../../../../packages/fill/words/${WORD_LISTS[0]!.file}`,
    import.meta.url,
  ),
);
const { lexicon } = decodeWordList(gunzipSync(file));

/** A worker made of host.ts, on this thread. */
class HostWorker implements WorkerLike {
  onmessage: ((e: MessageEvent<FromWorker>) => void) | null = null;
  onerror: ((e: ErrorEvent) => void) | null = null;
  onmessageerror: ((e: MessageEvent) => void) | null = null;
  terminated = false;
  readonly heard: ToWorker[] = [];
  private readonly hear: (m: ToWorker) => void;

  constructor(load: HostOptions["load"]) {
    this.hear = createHost({
      post: (m, transfer) => {
        const data = structuredClone(m, { transfer });
        setTimeout(() => {
          if (!this.terminated)
            this.onmessage?.({ data } as MessageEvent<FromWorker>);
        });
      },
      load,
      clock: () => performance.now(),
      later: (run) => void setTimeout(() => !this.terminated && run()),
    });
  }
  postMessage(m: ToWorker) {
    const data = structuredClone(m);
    this.heard.push(data);
    setTimeout(() => !this.terminated && this.hear(data));
  }
  terminate() {
    this.terminated = true;
  }
  crash() {
    this.onerror?.({ message: "out of memory" } as ErrorEvent);
  }
}

function setUp(load: HostOptions["load"] = async () => lexicon) {
  const workers: HostWorker[] = [];
  const client = createFillClient({
    spawn: () => {
      workers.push(new HostWorker(load));
      return workers.at(-1)!;
    },
    listUrl: "/words",
  });
  const states: [FillStatus, boolean][] = [];
  client.watch((s, restarted) => states.push([s, restarted]));
  return { client, workers, states };
}

let asked = 0;
const ask = (pattern: string[], more: Partial<FillRequest> = {}) => ({
  requestId: `r${++asked}`,
  pattern,
  locked: [],
  wordLists: [],
  minScore: 50,
  excluded: [],
  ownWords: 0,
  ...more,
});
const MINI = ["#...#", ".....", ".....", ".....", "#...#"];
const WIDE = Array.from({ length: 15 }, () => ".".repeat(15));
const all = async <T>(it: AsyncIterable<T>) => {
  const out: T[] = [];
  for await (const x of it) out.push(x);
  return out;
};
const codeOf = (p: Promise<unknown>) =>
  p.then(
    () => "no error",
    (e: FillError) => e.code,
  );

describe("the fill port", () => {
  test("nothing starts until a question is asked, then one worker answers them all", async () => {
    const { client, workers, states } = setUp();
    expect(workers).toHaveLength(0);
    expect(client.status).toBe("idle");
    const s = await client.survey(ask(MINI));
    expect(s.entries).toHaveLength(10);
    await client.ready();
    await client.survey(ask(MINI));
    expect(workers).toHaveLength(1);
    expect(states).toEqual([
      ["loading", false],
      ["ready", false],
    ]);
  });

  test("everyone waiting for the word list hears how much has come", async () => {
    const { client } = setUp(async (_, heard) => {
      heard(0.5);
      return lexicon;
    });
    const shares: number[] = [];
    await Promise.all([
      client.ready((share) => shares.push(share)),
      client.ready((share) => shares.push(share)),
    ]);
    expect(shares).toEqual([0.5, 0.5]);
  });

  test("autofill yields progress, then one result", async () => {
    const { client } = setUp();
    const req = { ...ask(MINI), budgetMs: 5000, seed: 1, everyMs: 0 };
    const said = await all(client.autofill(req));
    const results = said.filter((x) => x.type === "result");
    expect(results).toHaveLength(1);
    expect(said.at(-1)).toMatchObject({
      type: "result",
      requestId: req.requestId,
      ending: "filled",
    });
  });

  test("a trace survives the crossing", async () => {
    const { client } = setUp();
    const said = await all(
      client.autofill({ ...ask(MINI), budgetMs: 5000, seed: 1, trace: true }),
    );
    const player = new TracePlayer(said[0]!.trace!.open!);
    for (const s of said) player.feed(s.trace!);
    for (const [i, v] of (said.at(-1) as FillResult).squares)
      expect(player.letterAt(i)).toBe(v);
  });

  test("cancel is prompt, keeps what there was, and it can go on", async () => {
    const { client } = setUp();
    const req = { ...ask(WIDE), budgetMs: 60_000, seed: 1, everyMs: 20 };
    let asked = 0;
    const said: (FillProgress | FillResult)[] = [];
    let took = Infinity;
    for await (const x of client.autofill(req)) {
      said.push(x);
      if (x.type === "progress" && !asked) {
        asked = performance.now();
        client.cancel(req.requestId);
      }
      if (x.type === "result") took = performance.now() - asked;
    }
    const result = said.at(-1) as FillResult;
    expect(result.ending).toBe("stopped");
    expect(result.squares.length).toBeGreaterThan(0);
    expect(took).toBeLessThan(500);
    const more = await all(client.resume(req.requestId, 50));
    expect(more.at(-1)).toMatchObject({
      type: "result",
      ending: "ranOutOfTime",
    });
  }, 20_000);

  test("a survey is answered while autofill works", async () => {
    const { client } = setUp();
    const req = { ...ask(WIDE), budgetMs: 60_000, seed: 1, everyMs: 20 };
    const work = all(client.autofill(req));
    await client.survey(ask(MINI));
    client.cancel(req.requestId);
    expect((await work).at(-1)).toMatchObject({ ending: "stopped" });
  }, 20_000);

  test("leaving a loop early stops the work", async () => {
    const { client, workers } = setUp();
    const words = client.candidates({
      ...ask(WIDE),
      entry: { dir: "across", row: 0, col: 0 },
      limit: 1000,
      proveMs: 1000,
    });
    for await (const c of words) if (c.word) break;
    expect(workers[0]!.heard.at(-1)).toMatchObject({
      type: "stop",
      quietly: true,
    });
  });

  test("stopped before the word list arrives, a search still ends with a result", async () => {
    let arrive: (list: Lexicon) => void = () => {};
    const { client, workers } = setUp(
      () => new Promise((done) => (arrive = done)),
    );
    const req = { ...ask(MINI), budgetMs: 1000, seed: 1 };
    const work = all(client.autofill(req));
    await Promise.resolve();
    client.cancel(req.requestId);
    await new Promise((done) => setTimeout(done, 5));
    arrive(lexicon);
    expect(await work).toMatchObject([{ type: "result", ending: "stopped" }]);
    expect(workers[0]!.heard.some((m) => m.type === "ask")).toBe(false);
  });

  test("a crash ends what was asked with an error that says so, and a new worker takes over", async () => {
    const { client, workers, states } = setUp();
    await client.ready();
    const work = all(
      client.autofill({ ...ask(WIDE), budgetMs: 60_000, seed: 1 }),
    );
    await new Promise((done) => setTimeout(done, 20));
    workers[0]!.crash();
    expect(await codeOf(work)).toBe("restarted");
    expect(workers[0]!.terminated).toBe(true);
    expect((await client.survey(ask(MINI))).fillable).toBe("notSure");
    expect(workers).toHaveLength(2);
    expect(states.slice(2)).toEqual([
      ["loading", true],
      ["ready", false],
    ]);
  });

  test("a crash while the word list loads loses no question", async () => {
    let first = true;
    const { client, workers } = setUp(() =>
      first ? new Promise(() => (first = false)) : Promise.resolve(lexicon),
    );
    const s = client.survey(ask(MINI));
    await new Promise((done) => setTimeout(done, 5));
    workers[0]!.crash();
    expect((await s).entries).toHaveLength(10);
  });

  test("a worker that keeps crashing is not started for ever, until someone asks again", async () => {
    const { client, workers } = setUp();
    const ready = client.ready();
    for (let i = 0; i < 3; i++) workers[i]!.crash();
    expect(await codeOf(ready)).toBe("unavailable");
    expect(client.status).toBe("failed");
    expect(workers).toHaveLength(3);
    await client.ready();
    expect(client.status).toBe("ready");
  });

  test("a word list that did not arrive is said, and asked for again next time", async () => {
    let offline = true;
    const { client } = setUp(async () => {
      if (offline) throw new Error("offline");
      return lexicon;
    });
    expect(await codeOf(client.survey(ask(MINI)))).toBe("wordListUnavailable");
    expect(client.status).toBe("failed");
    offline = false;
    expect((await client.survey(ask(MINI))).fillable).toBe("notSure");
  });

  test("looks words up, and says what a word scores", async () => {
    const { client } = setUp();
    const found = await client.findWords({
      requestId: "w",
      pattern: "C?T",
      minScore: 50,
      excluded: [],
      limit: 3,
    });
    expect(found.total).toBeGreaterThan(2);
    expect(found.words).toHaveLength(3);
    expect(await client.scores(["CAT", "QXZZZ"])).toEqual([
      expect.any(Number),
      null,
    ]);
  });

  test("a request that makes no sense fails alone", async () => {
    const { client } = setUp();
    const none = client.candidates({
      ...ask(MINI),
      entry: { dir: "across", row: 9, col: 9 },
      limit: 1,
    });
    expect(await codeOf(all(none))).toBe("badRequest");
    expect(await codeOf(all(client.resume("never", 10)))).toBe("badRequest");
    expect((await client.survey(ask(MINI))).entries).toHaveLength(10);
  });
});

describe("loadWordList", () => {
  afterEach(() => vi.unstubAllGlobals());
  const answer = (body: BodyInit, init: ResponseInit) =>
    vi.stubGlobal("fetch", async () => new Response(body, init));

  test("unzips and indexes the file", async () => {
    answer(new Uint8Array(file), { status: 200 });
    expect((await loadWordList("/words")).size).toBe(WORD_LISTS[0]!.words);
  });

  test("says how much of it has come", async () => {
    answer(new Uint8Array(file), {
      status: 200,
      headers: { "content-length": String(file.byteLength) },
    });
    const heard: number[] = [];
    await loadWordList("/words", (share) => heard.push(share));
    expect(heard.at(-1)).toBe(1);
    expect(heard).toEqual([...heard].sort((a, b) => a - b));
  });

  test("a missing file is an error, also when the app's page comes back for it", async () => {
    answer("no", { status: 404 });
    await expect(loadWordList("/words")).rejects.toThrow("404");
    answer("<!doctype html>", {
      status: 200,
      headers: { "content-type": "text/html; charset=utf-8" },
    });
    await expect(loadWordList("/words")).rejects.toThrow();
  });
});
