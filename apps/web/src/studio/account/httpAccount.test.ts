// What each call sends and what each answer means, by PROTOCOL.md section 12c.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  PuzzleList,
  PuzzleOpened,
  StudioErrorBody,
} from "@crossy/protocol/studio";
import { drawn } from "../contracts/fakes";
import { httpAccount } from "./httpAccount";

const DOC = drawn(["CAT"]);
const T = "2026-12-21T10:00:00.000Z";
const AT = Date.parse(T);
const SAVED = { revision: 4, updatedAt: T };

let answers: (Response | Error)[];
let calls: { method: string; url: string; headers: Headers; body: unknown }[];
let current: string | null;
beforeEach(() => {
  answers = [];
  calls = [];
  current = "me";
  vi.stubGlobal("fetch", (url: string, init: RequestInit = {}) => {
    calls.push({
      method: init.method ?? "GET",
      url,
      headers: new Headers(init.headers),
      body:
        init.body === undefined ? undefined : JSON.parse(init.body as string),
    });
    const next = answers.shift();
    return next instanceof Error
      ? Promise.reject(next)
      : Promise.resolve(next ?? new Response(null, { status: 500 }));
  });
});
afterEach(() => vi.unstubAllGlobals());

const account = httpAccount("me", {
  apiBase: "https://api.test",
  signedIn: () => current,
  bearer: {
    getToken: () => Promise.resolve(current && `token of ${current}`),
    refresh: () => Promise.resolve(null),
  },
});
const says = (
  status: number,
  body?: unknown,
  headers: HeadersInit = {},
): void =>
  void answers.push(
    new Response(body === undefined ? null : JSON.stringify(body), {
      status,
      headers,
    }),
  );
const refuses = (
  status: number,
  error: StudioErrorBody["error"] | "FULL_ACCOUNT_REQUIRED" | "RATE_LIMITED",
  headers?: HeadersInit,
): void => says(status, { error, message: "" }, headers);
const create = () => account.create("p", DOC);
const save = () => account.save("p", DOC, 3, false);
const open = () => account.open("p", 3);

describe("a maker's account over HTTP", () => {
  it("creates only a puzzle that is not there", async () => {
    says(201, { revision: 1, updatedAt: T });
    expect(await create()).toEqual({ status: "saved", revision: 1 });
    const [call] = calls;
    expect(call).toMatchObject({
      method: "PUT",
      url: "https://api.test/studio/puzzles/p",
      body: { document: DOC },
    });
    expect(call!.headers.get("if-none-match")).toBe("*");
    expect(call!.headers.get("content-type")).toBe("application/json");
    expect(call!.headers.get("authorization")).toBe("Bearer token of me");
  });

  it("INV-S6: names the revision a save started from, and keeps the other copy when asked", async () => {
    says(200, SAVED, { etag: 'W/"r99"' });
    // The revision is the body's. A proxy may have changed the tag.
    expect(await save()).toEqual({ status: "saved", revision: 4 });
    expect(calls[0]!.headers.get("if-match")).toBe('"r3"');
    expect(calls[0]!.body).toEqual({ document: DOC });
    says(200, SAVED);
    await account.save("p", DOC, 3, true);
    expect(calls[1]!.body).toEqual({ document: DOC, keepPrevious: "clash" });
  });

  it("opens a puzzle, or hears that it is where it was", async () => {
    const opened: PuzzleOpened = {
      id: "p",
      document: DOC,
      createdAt: T,
      ...SAVED,
    };
    says(200, opened);
    expect(await open()).toEqual({
      status: "opened",
      revision: 4,
      document: DOC,
      savedAt: AT,
    });
    expect(calls[0]!.headers.get("if-none-match")).toBe('"r3"');
    says(304);
    expect(await open()).toEqual({ status: "unchanged" });
    says(200, opened);
    await account.open("p", null);
    expect(calls[2]!.headers.has("if-none-match")).toBe(false);
  });

  it("reads every page of the list, and the picture without its letters", async () => {
    const listed: PuzzleList["puzzles"][number] = {
      id: "p",
      title: " Pets ",
      rows: 2,
      cols: 3,
      preset: "custom",
      progress: { squares: 4, filled: 1, entries: 1, clued: 0 },
      picture: ["o.#", "_.."],
      revision: 4,
      editions: 0,
      published: true,
      createdAt: T,
      updatedAt: T,
    };
    says(200, { puzzles: [listed], next: "a/b" } satisfies PuzzleList);
    says(200, {
      puzzles: [{ ...listed, id: "q", deletedAt: T }],
      next: null,
    } satisfies PuzzleList);
    const puzzle = {
      id: "p",
      title: "Pets",
      rows: 2,
      cols: 3,
      blocks: [2, 3],
      filled: [0],
      openSquares: 4,
      revision: 4,
      published: true,
      createdAt: AT,
      savedAt: AT,
    };
    expect(await account.list("deleted")).toEqual({
      status: "listed",
      puzzles: [puzzle, { ...puzzle, id: "q", deletedAt: AT }],
    });
    expect(calls.map(({ url }) => url)).toEqual([
      "https://api.test/studio/puzzles?limit=100&trash=1",
      "https://api.test/studio/puzzles?limit=100&trash=1&cursor=a%2Fb",
    ]);
    says(200, { puzzles: [listed], next: "more" });
    says(503);
    expect(await account.list("kept")).toEqual({ status: "offline" });
  });

  it("deletes and restores", async () => {
    says(204);
    expect(await account.remove("p")).toEqual({ status: "removed" });
    says(200, SAVED);
    expect(await account.restore("p")).toEqual({ status: "restored" });
    expect(calls.map(({ method, url }) => [method, url])).toEqual([
      ["DELETE", "https://api.test/studio/puzzles/p"],
      ["POST", "https://api.test/studio/puzzles/p/undelete"],
    ]);
  });

  it("says so when a full account takes no puzzle out of the trash", async () => {
    refuses(422, "LIMIT_REACHED");
    expect(await account.restore("p")).toEqual({
      status: "refused",
      reason: "tooMany",
    });
  });

  it.each([
    [409, "PUZZLE_DELETED", { status: "deleted" }],
    [404, "STUDIO_PUZZLE_NOT_FOUND", { status: "gone" }],
    [412, "REVISION_MISMATCH", { status: "changedElsewhere" }],
    [409, "SCHEMA_TOO_OLD", { status: "tooNew" }],
    [422, "SCHEMA_UNKNOWN", { status: "tooNew" }],
    [413, "DOCUMENT_TOO_LARGE", { status: "refused", reason: "tooLarge" }],
    [422, "LIMIT_REACHED", { status: "refused", reason: "tooMany" }],
    [422, "DOCUMENT_INVALID", { status: "refused", reason: "other" }],
    [409, "PUZZLE_EXISTS", { status: "refused", reason: "other" }],
    [403, "FULL_ACCOUNT_REQUIRED", { status: "notSignedIn" }],
  ] as const)("a save answered %i %s", async (status, code, means) => {
    refuses(status, code);
    expect(await save()).toEqual(means);
  });

  it("a caller without the feature is refused, and a missing route is not a missing puzzle", async () => {
    says(404, { message: "Not Found" });
    expect(await create()).toEqual({ status: "refused", reason: "other" });
    // An API that is older than this page. The puzzle must not be taken for gone.
    for (const call of [
      save,
      open,
      () => account.remove("p"),
      () => account.restore("p"),
    ]) {
      says(404);
      expect(await call()).toEqual({ status: "offline" });
    }
  });

  it("waits when the server is down, slow or asks for time", async () => {
    answers.push(new TypeError("Failed to fetch"));
    expect(await save()).toEqual({ status: "offline" });
    says(502);
    expect(await open()).toEqual({ status: "offline" });
    refuses(429, "RATE_LIMITED", { "retry-after": "12" });
    expect(await save()).toEqual({ status: "offline", retryAfterMs: 12_000 });
    answers.push(new Response("<html>", { status: 200 }));
    expect(await save()).toEqual({ status: "offline" });
  });

  it("INV-S10: sends nothing for a maker who is not the one signed in", async () => {
    says(401);
    expect(await save()).toEqual({ status: "notSignedIn" });
    for (const someone of ["other", null]) {
      current = someone;
      for (const call of [create, save, open, () => account.list("kept")])
        expect(await call()).toEqual({ status: "notSignedIn" });
    }
    expect(calls).toHaveLength(1);
  });
});
