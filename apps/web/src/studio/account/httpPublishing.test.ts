// What publishing and versions send and what each answer means, by PROTOCOL.md section 12c.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Edition, PuzzleVersion } from "@crossy/protocol/studio";
import { drawn } from "../contracts/fakes";
import { httpPublishing } from "./httpPublishing";
import { httpVersions } from "./httpVersions";

const T = "2026-12-22T10:00:00.000Z";
const AT = Date.parse(T);
const EDITION: Edition = {
  number: 2,
  puzzleId: "z",
  change: "clues",
  revision: 7,
  publishedAt: T,
  withdrawnAt: null,
};
const PUBLISHED = {
  number: 2,
  puzzleId: "z",
  revision: 7,
  publishedAt: AT,
  withdrawnAt: null,
};

let answers: (Response | Error)[];
let calls: { method: string; path: string; headers: Headers; body: unknown }[];
let current: string | null;
beforeEach(() => {
  answers = [];
  calls = [];
  current = "me";
  vi.stubGlobal("fetch", (url: string, init: RequestInit = {}) => {
    calls.push({
      method: init.method ?? "GET",
      path: url.replace("https://api.test", ""),
      headers: new Headers(init.headers),
      body:
        init.body === undefined ? undefined : JSON.parse(init.body as string),
    });
    const next = answers.shift() ?? new Response(null, { status: 500 });
    return next instanceof Error ? Promise.reject(next) : Promise.resolve(next);
  });
});
afterEach(() => vi.unstubAllGlobals());

const deps = {
  apiBase: "https://api.test",
  signedIn: () => current,
  bearer: {
    getToken: () => Promise.resolve("t"),
    refresh: () => Promise.resolve(null),
  },
};
const publishing = httpPublishing("me", deps);
const versions = httpVersions("me", deps);
const says = (status: number, body?: unknown): void =>
  void answers.push(
    new Response(body === undefined ? null : JSON.stringify(body), { status }),
  );
const refuses = (status: number, error: string, more = {}): void =>
  says(status, { error, message: "", ...more });

describe("publishing over HTTP", () => {
  it("publishes a revision under one key, and tells a new edition from the same one", async () => {
    says(201, { edition: EDITION });
    expect(await publishing.publish("p", 7, "k")).toEqual({
      status: "published",
      edition: PUBLISHED,
      unchanged: false,
    });
    expect(calls[0]).toMatchObject({
      method: "POST",
      path: "/studio/puzzles/p/editions",
      body: { revision: 7 },
    });
    expect(calls[0]!.headers.get("idempotency-key")).toBe("k");
    expect(calls[0]!.headers.get("content-type")).toBe("application/json");
    says(200, { edition: EDITION, unchanged: true });
    expect(await publishing.publish("p", 7, "k")).toMatchObject({
      unchanged: true,
    });
  });

  it.each([
    [412, "REVISION_MISMATCH", { status: "movedOn" }],
    [409, "PUZZLE_DELETED", { status: "deleted" }],
    [404, "STUDIO_PUZZLE_NOT_FOUND", { status: "gone" }],
    [422, "SCHEMA_UNKNOWN", { status: "tooNew" }],
    [429, "RATE_LIMITED", { status: "tooOften" }],
    [403, "FULL_ACCOUNT_REQUIRED", { status: "notSignedIn" }],
    [500, "INTERNAL", { status: "offline" }],
  ])("publishing answered %i %s", async (status, code, means) => {
    refuses(status, code);
    expect(await publishing.publish("p", 7, "k")).toEqual(means);
  });

  it("says what is not ready, and that a maker without the feature may not", async () => {
    refuses(422, "NOT_PUBLISHABLE", {
      errors: [
        { code: "CLUE_MISSING", entries: [] },
        { code: "DEGENERATE_GRID" },
      ],
    });
    expect(await publishing.publish("p", 7, "k")).toEqual({
      status: "notReady",
      errors: [{ code: "CLUE_MISSING", entries: [] }, { code: "SQUARE_EMPTY" }],
    });
    says(404, { message: "Not Found" });
    expect(await publishing.publish("p", 7, "k")).toEqual({
      status: "notAllowed",
    });
  });

  it("lists and withdraws editions", async () => {
    says(200, { editions: [EDITION, { ...EDITION, withdrawnAt: T }] });
    expect(await publishing.editions("p")).toEqual({
      status: "listed",
      editions: [PUBLISHED, { ...PUBLISHED, withdrawnAt: AT }],
    });
    says(200, { edition: { ...EDITION, withdrawnAt: T } });
    expect(await publishing.withdraw("p", 2)).toEqual({
      status: "withdrawn",
      edition: { ...PUBLISHED, withdrawnAt: AT },
    });
    expect(calls[1]).toMatchObject({
      method: "POST",
      path: "/studio/puzzles/p/editions/2/withdraw",
    });
    refuses(404, "EDITION_NOT_FOUND");
    expect(await publishing.withdraw("p", 2)).toEqual({ status: "gone" });
  });

  it("starts a room, and finds the maker's newest one still going", async () => {
    says(201, { gameId: "g", inviteCode: "ABC" });
    expect(await publishing.startRoom("z")).toEqual({
      status: "open",
      room: { gameId: "g", code: "ABC" },
    });
    expect(calls[0]).toMatchObject({ path: "/games", body: { puzzleId: "z" } });
    refuses(404, "PUZZLE_NOT_FOUND");
    expect(await publishing.startRoom("z")).toEqual({ status: "none" });

    const game = (gameId: string, over = {}) => ({
      gameId,
      inviteCode: gameId.toUpperCase(),
      createdBy: "me",
      createdAt: T,
      completedAt: null,
      abandonedAt: null,
      puzzle: { puzzleId: "z" },
      ...over,
    });
    says(200, {
      games: [
        game("theirs", { createdBy: "other" }),
        game("done", { completedAt: T }),
        game("ended", { abandonedAt: T }),
        game("another", { puzzle: { puzzleId: "y" } }),
        game("old", { createdAt: "2026-12-01T00:00:00Z" }),
        game("new"),
      ],
    });
    expect(await publishing.room("z")).toEqual({
      status: "open",
      room: { gameId: "new", code: "NEW" },
    });
    says(200, { games: [] });
    expect(await publishing.room("z")).toEqual({ status: "none" });
  });
});

describe("versions over HTTP", () => {
  const VERSION: PuzzleVersion = {
    id: "v",
    kind: "clash",
    name: null,
    revision: 3,
    createdAt: T,
    progress: { squares: 9, filled: 5, entries: 6, clued: 1 },
  };
  const KEPT = {
    id: "v",
    kind: "clash",
    name: null,
    revision: 3,
    keptAt: AT,
    squares: 9,
    filled: 5,
    entries: 6,
    clued: 1,
  };

  it("lists by page and opens one", async () => {
    says(200, { versions: [VERSION], next: "a/b" });
    expect(await versions.list("p", null)).toEqual({
      status: "listed",
      versions: [KEPT],
      next: "a/b",
    });
    says(200, { versions: [], next: null });
    await versions.list("p", "a/b");
    expect(calls.map(({ path }) => path)).toEqual([
      "/studio/puzzles/p/versions",
      "/studio/puzzles/p/versions?cursor=a%2Fb",
    ]);
    const document = drawn(["CAT"]);
    says(200, { ...VERSION, document });
    expect(await versions.open("p", "v")).toEqual({
      status: "opened",
      document,
    });
    refuses(404, "VERSION_NOT_FOUND");
    expect(await versions.open("p", "v")).toEqual({ status: "none" });
  });

  it("names what is saved at a revision", async () => {
    says(201, { ...VERSION, kind: "named", name: "Before" });
    expect(await versions.name("p", 3, "Before")).toMatchObject({
      status: "named",
      version: { kind: "named", name: "Before" },
    });
    expect(calls[0]).toMatchObject({
      method: "POST",
      path: "/studio/puzzles/p/versions",
      body: { name: "Before", revision: 3 },
    });
    refuses(412, "REVISION_MISMATCH", { revision: 4 });
    expect(await versions.name("p", 3, "x")).toEqual({ status: "movedOn" });
    refuses(422, "LIMIT_REACHED", { limit: "versions", max: 200 });
    expect(await versions.name("p", 3, "x")).toEqual({ status: "tooMany" });
  });

  it("renames and deletes one, and one that has gone is deleted already", async () => {
    says(200, { ...VERSION, kind: "named", name: "After" });
    expect(await versions.rename("p", "v", "After")).toMatchObject({
      status: "renamed",
      version: { id: "v", kind: "named", name: "After" },
    });
    says(204);
    expect(await versions.remove("p", "v")).toEqual({ status: "removed" });
    expect(calls).toMatchObject([
      {
        method: "PATCH",
        path: "/studio/puzzles/p/versions/v",
        body: { name: "After" },
      },
      { method: "DELETE", path: "/studio/puzzles/p/versions/v" },
    ]);
    refuses(404, "VERSION_NOT_FOUND");
    expect(await versions.rename("p", "v", "x")).toEqual({ status: "none" });
    refuses(404, "VERSION_NOT_FOUND");
    expect(await versions.remove("p", "v")).toEqual({ status: "removed" });
    refuses(409, "PUZZLE_DELETED");
    expect(await versions.remove("p", "v")).toEqual({ status: "deleted" });
  });

  it("INV-S6: uses a version from the revision it replaces", async () => {
    says(200, { revision: 8, updatedAt: T });
    expect(await versions.use("p", "v", 7)).toEqual({
      status: "used",
      revision: 8,
    });
    expect(calls[0]).toMatchObject({
      method: "POST",
      path: "/studio/puzzles/p/restore",
      body: { versionId: "v" },
    });
    expect(calls[0]!.headers.get("if-match")).toBe('"r7"');
    refuses(412, "REVISION_MISMATCH", { revision: 9 });
    expect(await versions.use("p", "v", 7)).toEqual({ status: "movedOn" });
  });

  it("INV-S10: asks nothing for a maker who is not the one signed in", async () => {
    current = "other";
    for (const answer of [
      versions.list("p", null),
      versions.use("p", "v", 1),
      publishing.publish("p", 1, "k"),
      publishing.startRoom("z"),
    ])
      expect(await answer).toEqual({ status: "notSignedIn" });
    expect(calls).toEqual([]);
  });
});
