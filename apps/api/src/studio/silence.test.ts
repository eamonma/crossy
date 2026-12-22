// INV-S11: nothing of a puzzle reaches a log. Every route is driven, its failures included, with a
// mark in every place a document holds text, and everything written out is searched for it.
import { randomUUID } from "node:crypto";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import type { Analytics } from "../analytics/analytics";
import type { Db } from "../db/client";
import { BOOT_TIMEOUT_MS, finished, puzzle, startHarness } from "./testing";
import type { Harness } from "./testing";

let h: Harness;
beforeAll(async () => {
  h = await startHarness();
}, BOOT_TIMEOUT_MS);
afterAll(() => h.stop(), 60_000);

/** Everything written to the console or the process's own streams, from here to the end of a test. */
function listen(): { heard(): string } {
  const lines: unknown[] = [];
  const hear = (...args: unknown[]): boolean => {
    for (const arg of args)
      lines.push(
        arg instanceof Error
          ? `${arg.stack} ${JSON.stringify(arg)} ${String(arg.cause)}`
          : typeof arg === "string"
            ? arg
            : JSON.stringify(arg),
      );
    return true;
  };
  for (const level of ["debug", "log", "info", "warn", "error"] as const)
    vi.spyOn(console, level).mockImplementation(hear);
  vi.spyOn(process.stdout, "write").mockImplementation(hear);
  vi.spyOn(process.stderr, "write").mockImplementation(hear);
  return { heard: () => lines.join("\n") };
}
afterEach(() => {
  vi.restoreAllMocks();
});

const MARK = "ZQXJK";
/** A document with the mark as letters, an answer, a clue, a title and a private note. */
function marked(tail = "") {
  const document = puzzle(MARK, `${MARK}${tail}`);
  document.answers = {
    [MARK]: {
      note: MARK,
      clues: [
        { id: "a", parts: [{ t: MARK }], source: "maker", accepted: true },
      ],
    },
  };
  return { ...document, notes: MARK };
}

describe("INV-S11: a Studio request leaves no content in any log line", () => {
  it("on every route, answered and refused", async () => {
    const captured: unknown[] = [];
    const analytics = {
      capture: (...event: unknown[]) => void captured.push(event),
      shutdown: () => Promise.resolve(),
    } as unknown as Analytics;
    const app = h.makeApp({ analytics });
    const maker = await h.maker();
    const id = randomUUID();
    const log = listen();
    const statuses: number[] = [];
    const send = async (method: string, path: string, options = {}) => {
      const res = await h.call(maker, method, `/puzzles${path}`, {
        app,
        ...options,
      });
      statuses.push(res.status);
      return res;
    };
    const from = (revision: number) => ({ "if-match": `"r${revision}"` });
    const fresh = { "if-none-match": "*" };
    await send("PUT", `/${id}`, {
      headers: fresh,
      body: { document: marked() },
    });
    await send("PUT", `/${id}`, {
      headers: from(1),
      body: { document: marked("2") },
    });
    await send("GET", `/${id}`);
    await send("GET", "");
    // Refused: stale, broken (the address holds the answer), too new, not JSON, too large, no feature.
    await send("PUT", `/${id}`, {
      headers: from(1),
      body: { document: marked("3") },
    });
    const broken = marked();
    broken.answers[MARK]!.answer = `${MARK}A`;
    const refused = await send("PUT", `/${id}`, {
      headers: from(2),
      body: { document: broken },
    });
    expect(await refused.text()).toContain(`ans/${MARK}`);
    await send("PUT", `/${id}`, {
      headers: from(2),
      body: { document: { ...marked(), schemaVersion: 9 } },
    });
    await send("PUT", `/${id}`, { headers: from(2), raw: `{"${MARK}` });
    await send("PUT", `/${id}`, {
      headers: from(2),
      raw: MARK.repeat(300_000),
    });
    // A version's name is the maker's words too.
    const named = await send("POST", `/${id}/versions`, {
      body: { name: MARK, revision: 2 },
    });
    const version = `/${id}/versions/${((await named.json()) as { id: string }).id}`;
    await send("GET", `/${id}/versions`);
    await send("GET", version);
    await send("PATCH", version, { body: { name: `${MARK}2` } });
    await send("PATCH", version, { body: { name: MARK.repeat(100) } });
    await send("POST", `/${id}/restore`, {
      headers: from(2),
      body: { versionId: MARK },
    });
    // Publishing: not ready, then ready, then corrected and withdrawn.
    const publish = (revision: number) =>
      send("POST", `/${id}/editions`, {
        headers: { "idempotency-key": randomUUID() },
        body: { revision },
      });
    await publish(2);
    const words = ["ZQ", "XJ", "XK", "ZX", "QJ", "QK"];
    const clues = Object.fromEntries(words.map((word) => [word, MARK]));
    for (const [i, letters] of ["ZQXJ", "ZQXK"].entries()) {
      const document = finished(letters, { title: MARK, byline: MARK, clues });
      await send("PUT", `/${id}`, { headers: from(2 + i), body: { document } });
      await publish(3 + i);
    }
    await send("GET", `/${id}/editions`);
    await send("POST", `/${id}/editions/2/withdraw`);
    await send("DELETE", `/${id}`);
    await send("GET", `/${id}`);
    await send("POST", `/${id}/undelete`);
    expect(statuses).toEqual([
      201, 200, 200, 200, 412, 422, 422, 400, 413, 201, 200, 200, 200, 400, 404,
      422, 200, 201, 200, 201, 200, 200, 204, 409, 200,
    ]);
    expect(log.heard()).not.toContain(MARK);
    expect(JSON.stringify(captured)).not.toContain(MARK);
  });

  it("when the database fails, whatever its error says", async () => {
    // Later versions of the query builder put a failed statement's values in the message.
    const failure = Object.assign(
      new Error(`Failed query: insert ... params: ${JSON.stringify(marked())}`),
      { code: "XX000", detail: MARK, where: MARK },
    );
    const db = new Proxy(h.db, {
      get: (target, key) =>
        key === "transaction"
          ? () => Promise.reject(failure)
          : (Reflect.get(target, key) as unknown),
    }) as Db;
    const maker = await h.maker();
    const app = h.makeApp({ db });
    const log = listen();
    const res = await h.call(maker, "PUT", `/puzzles/${randomUUID()}`, {
      app,
      headers: { "if-none-match": "*" },
      body: { document: marked() },
    });
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({
      error: "INTERNAL",
      message: "internal server error",
    });
    expect(log.heard()).not.toContain(MARK);
    // What is left still says where to look.
    expect(log.heard()).toContain("XX000");
    expect(log.heard()).toContain("silence.test.ts");
  });
});
