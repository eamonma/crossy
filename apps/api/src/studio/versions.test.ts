// A puzzle's versions (PROTOCOL.md section 12c, "Versions"; design/studio/ARCHITECTURE.md section
// 4.4), and what clears the trash, over HTTP and a real database (testing.ts).
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type {
  PuzzleOpened,
  PuzzleVersion,
  StudioErrorBody,
  VersionList,
  VersionOpened,
} from "@crossy/protocol/studio";
import { BOOT_TIMEOUT_MS, DAY, MINUTE, puzzle, startHarness } from "./testing";
import type { Harness, Maker } from "./testing";
import { purgeTrash } from "./upkeep";

let h: Harness;
beforeAll(async () => {
  h = await startHarness();
}, BOOT_TIMEOUT_MS);
afterAll(() => h.stop(), 60_000);

const json = async <T>(res: Response): Promise<T> => (await res.json()) as T;
async function expectError(
  res: Response,
  status: number,
  error: string,
): Promise<StudioErrorBody> {
  const body = await json<StudioErrorBody>(res);
  expect({ status: res.status, error: body.error }).toEqual({ status, error });
  return body;
}
const list = async (
  maker: Maker,
  id: string,
  query = "",
): Promise<VersionList> => {
  const res = await h.call(maker, "GET", `/puzzles/${id}/versions${query}`);
  expect(res.status).toBe(200);
  return json(res);
};
const kinds = async (maker: Maker, id: string): Promise<string[]> =>
  (await list(maker, id)).versions.map((v) => `${v.kind} r${v.revision}`);
const name = (
  maker: Maker,
  id: string,
  revision: unknown,
  called: unknown,
): Promise<Response> =>
  h.call(maker, "POST", `/puzzles/${id}/versions`, {
    body: { name: called, revision },
  });
const restore = (
  maker: Maker,
  id: string,
  revision: number,
  versionId: unknown,
): Promise<Response> =>
  h.call(maker, "POST", `/puzzles/${id}/restore`, {
    body: { versionId },
    headers: { "if-match": `"r${revision}"` },
  });
const documentOf = async (maker: Maker, id: string) =>
  (await json<PuzzleOpened>(await h.call(maker, "GET", `/puzzles/${id}`)))
    .document;
const snapshots = async (id: string): Promise<number> =>
  (
    await h.admin.query("select 1 from studio_snapshots where puzzle_id = $1", [
      id,
    ])
  ).rowCount!;

describe("automatic versions", () => {
  it("keeps the puzzle as it was before the first save more than ten minutes after the last", async () => {
    const maker = await h.maker();
    const { id } = await h.create(maker, puzzle("CAT"));
    h.clock.now += 10 * MINUTE;
    await h.save(maker, id, 1, puzzle("CAR"));
    expect(await kinds(maker, id)).toEqual([]);
    h.clock.now += 1;
    await h.save(maker, id, 2, puzzle("CAB"));
    expect(await kinds(maker, id)).toEqual(["automatic r2"]);
    h.clock.now += 10 * MINUTE;
    await h.save(maker, id, 3, puzzle("COB"));
    expect(await kinds(maker, id)).toEqual(["automatic r2"]);
    h.clock.now += 1;
    // Nothing is written, so nothing is kept.
    await h.save(maker, id, 3, puzzle("COB"));
    await h.save(maker, id, 3, puzzle("BOB"));
    expect(await kinds(maker, id)).toEqual(["automatic r2"]);
    await h.save(maker, id, 4, puzzle("BOB"));
    expect(await kinds(maker, id)).toEqual(["automatic r4", "automatic r2"]);
    const [, first] = (await list(maker, id)).versions;
    const opened = await h.call(
      maker,
      "GET",
      `/puzzles/${id}/versions/${first!.id}`,
    );
    expect(await json<VersionOpened>(opened)).toEqual({
      ...first,
      document: puzzle("CAR"),
    });
  });

  it("thins them as it adds one, and never a named or a clash version", async () => {
    const maker = await h.maker();
    const { id } = await h.create(maker, puzzle("CAT"));
    await name(maker, id, 1, "Start");
    h.clock.now += 1;
    await h.save(maker, id, 1, puzzle("CAR"), { keepPrevious: "clash" });
    // Four in one hour of a day a fortnight ago; the newest of the day stays.
    const noon = Math.floor(h.clock.now / DAY) * DAY - 14 * DAY + DAY / 2;
    for (let i = 0; i < 4; i += 1)
      await h.admin.query(
        `with kept as (
           insert into studio_snapshots
             (puzzle_id, owner_id, schema_version, document, digest, progress, created_at)
           select puzzle_id, owner_id, 1, '{}', $2, '{}', now()
             from studio_puzzles where puzzle_id = $1 returning *)
         insert into studio_versions
           (puzzle_id, owner_id, snapshot_id, kind, revision, created_at)
         select puzzle_id, owner_id, snapshot_id, $4, 100 + $5::int, $3 from kept`,
        [
          id,
          `old ${i}`,
          new Date(noon + i * MINUTE),
          i === 1 ? "restore" : "automatic",
          i,
        ],
      );
    expect(await snapshots(id)).toBe(5);
    h.clock.now += 11 * MINUTE;
    await h.save(maker, id, 2, puzzle("CAB"));
    expect(await kinds(maker, id)).toEqual([
      "automatic r2",
      "clash r1",
      "named r1",
      "automatic r103",
    ]);
    expect(await snapshots(id)).toBe(3);
  });
});

describe("named versions", () => {
  it("names what is saved, once, and lists it without a letter", async () => {
    const maker = await h.maker();
    const { id } = await h.create(maker, puzzle("QQQQ"));
    const createdAt = new Date(h.clock.now).toISOString();
    const res = await name(maker, id, 1, "  Before the corner ");
    expect(res.status).toBe(201);
    const version = await json<PuzzleVersion>(res);
    expect(version).toEqual({
      id: version.id,
      kind: "named",
      name: "Before the corner",
      revision: 1,
      createdAt,
      progress: { squares: 25, filled: 4, entries: 10, clued: 0 },
    });
    // The answer was lost, and it is asked again.
    h.clock.now += 1_000;
    const again = await name(maker, id, 1, "Before the corner");
    expect(again.status).toBe(200);
    expect(await json(again)).toEqual(version);
    // The same content under another name is another version of the one copy.
    expect((await name(maker, id, 1, "Start")).status).toBe(201);
    const page = await list(maker, id);
    expect(page.versions.map((v) => v.name)).toEqual([
      "Start",
      "Before the corner",
    ]);
    expect(JSON.stringify(page)).not.toContain("QQ");
    expect(await snapshots(id)).toBe(1);
  });

  it("refuses a revision the puzzle has left, and a name that is none", async () => {
    const maker = await h.maker();
    const { id } = await h.create(maker, puzzle("CAT"));
    await h.save(maker, id, 1, puzzle("CAR"));
    const body = await expectError(
      await name(maker, id, 1, "Late"),
      412,
      "REVISION_MISMATCH",
    );
    expect(body.revision).toBe(2);
    for (const called of ["", "  ", "x".repeat(201), "a\u0000b", 7, null])
      await expectError(await name(maker, id, 2, called), 400, "VALIDATION");
    for (const revision of ["2", 1.5, null])
      await expectError(
        await name(maker, id, revision, "Now"),
        400,
        "VALIDATION",
      );
    expect((await list(maker, id)).versions).toEqual([]);
  });

  it("holds 200 named versions of a puzzle, counting no other kind", async () => {
    const maker = await h.maker();
    const { id } = await h.create(maker, puzzle("CAT"));
    await name(maker, id, 1, "First");
    await h.save(maker, id, 1, puzzle("CAR"), { keepPrevious: "clash" });
    const fill = (howMany: number) =>
      h.admin.query(
        `insert into studio_versions
           select gen_random_uuid(), puzzle_id, owner_id, snapshot_id, kind, name || n, revision,
                  created_at
             from studio_versions, generate_series(1, $2::int) n
            where puzzle_id = $1 and name = 'First'`,
        [id, howMany],
      );
    await fill(198);
    expect((await name(maker, id, 2, "The last")).status).toBe(201);
    const full = await expectError(
      await name(maker, id, 2, "One more"),
      422,
      "LIMIT_REACHED",
    );
    expect(full).toMatchObject({ limit: "versions", max: 200 });
    // Naming a clash version would make it one more; renaming a named one does not.
    const { rows } = await h.admin.query<{ kind: string; version_id: string }>(
      `select distinct on (kind) kind, version_id from studio_versions where puzzle_id = $1`,
      [id],
    );
    for (const { kind, version_id: version } of rows) {
      const path = `/puzzles/${id}/versions/${version}`;
      const res = await h.call(maker, "PATCH", path, {
        body: { name: "Mine" },
      });
      expect(`${kind} ${res.status}`).toBe(
        kind === "named" ? "named 200" : "clash 422",
      );
    }
    // A save that settles a clash is never refused for it.
    const saved = await h.save(maker, id, 2, puzzle("COT"), {
      keepPrevious: "clash",
    });
    expect(saved.status).toBe(200);
  });

  it("gives any version a name, which makes it a named one, and deletes one", async () => {
    const maker = await h.maker();
    const { id } = await h.create(maker, puzzle("CAT"));
    await h.save(maker, id, 1, puzzle("CAR"), { keepPrevious: "clash" });
    const [clash] = (await list(maker, id)).versions;
    const path = `/puzzles/${id}/versions/${clash!.id}`;
    const named = await h.call(maker, "PATCH", path, {
      body: { name: "From the phone" },
    });
    expect(named.status).toBe(200);
    const expected = { ...clash, kind: "named", name: "From the phone" };
    expect(await json(named)).toEqual(expected);
    expect((await list(maker, id)).versions).toEqual([expected]);
    await expectError(
      await h.call(maker, "PATCH", path, { body: { name: " " } }),
      400,
      "VALIDATION",
    );
    // The copy stays while another version points at it.
    await restore(maker, id, 2, clash!.id);
    await name(maker, id, 3, "Again");
    expect(await snapshots(id)).toBe(2);
    const gone = await h.call(maker, "DELETE", path);
    expect(gone.status).toBe(204);
    expect(await snapshots(id)).toBe(2);
    await expectError(
      await h.call(maker, "DELETE", path),
      404,
      "VERSION_NOT_FOUND",
    );
  });

  it("pages through them once each", async () => {
    const maker = await h.maker();
    const { id } = await h.create(maker, puzzle("CAT"));
    for (const called of ["a", "b", "c", "d", "e"])
      await name(maker, id, 1, called);
    const seen: (string | null)[] = [];
    let query = "?limit=2";
    for (let pages = 0; pages < 5; pages += 1) {
      const page = await list(maker, id, query);
      seen.push(...page.versions.map((v) => v.name));
      if (page.next === null) break;
      query = `?limit=2&cursor=${page.next}`;
    }
    expect([...seen].sort()).toEqual(["a", "b", "c", "d", "e"]);
  });
});

describe("restoring", () => {
  it("writes the version as a new revision and keeps what it replaced (INV-S6)", async () => {
    const maker = await h.maker();
    const { id } = await h.create(maker, puzzle("CAT", "Old"));
    const version = await json<PuzzleVersion>(await name(maker, id, 1, "Old"));
    await h.save(maker, id, 1, puzzle("COB", "New"));
    // Sent twice, as when the first answer is lost.
    for (let i = 0; i < 2; i += 1) {
      const res = await restore(maker, id, 2, version.id);
      expect(res.status).toBe(200);
      expect(await json(res)).toMatchObject({ revision: 3 });
    }
    expect(await documentOf(maker, id)).toEqual(puzzle("CAT", "Old"));
    expect((await kinds(maker, id)).sort()).toEqual(["named r1", "restore r2"]);
    // And back again: nothing is ever lost by restoring.
    const left = (await list(maker, id)).versions.find(
      (v) => v.kind === "restore",
    );
    await restore(maker, id, 3, left!.id);
    expect(await documentOf(maker, id)).toEqual(puzzle("COB", "New"));
  });

  it("needs a revision, the current one, and a version of this puzzle", async () => {
    const maker = await h.maker();
    const { id } = await h.create(maker, puzzle("CAT"));
    const { id: another } = await h.create(maker, puzzle("CAT"));
    const version = await json<PuzzleVersion>(await name(maker, id, 1, "Old"));
    const theirs = await json<PuzzleVersion>(
      await name(maker, another, 1, "Old"),
    );
    await h.save(maker, id, 1, puzzle("COB"));
    await expectError(
      await h.call(maker, "POST", `/puzzles/${id}/restore`, {
        body: { versionId: version.id },
      }),
      428,
      "PRECONDITION_REQUIRED",
    );
    const stale = await restore(maker, id, 1, version.id);
    expect((await expectError(stale, 412, "REVISION_MISMATCH")).revision).toBe(
      2,
    );
    for (const wrong of [theirs.id, randomUUID(), "not-a-uuid"])
      await expectError(
        await restore(maker, id, 2, wrong),
        404,
        "VERSION_NOT_FOUND",
      );
    await expectError(await restore(maker, id, 2, 7), 400, "VALIDATION");
    expect(await documentOf(maker, id)).toEqual(puzzle("COB"));
  });

  it("a save and a restore at once leave one winner, and the other is refused", async () => {
    const maker = await h.maker();
    const { id } = await h.create(maker, puzzle("CAT"));
    const version = await json<PuzzleVersion>(await name(maker, id, 1, "Old"));
    await h.save(maker, id, 1, puzzle("COB"));
    const answers = await Promise.all([
      restore(maker, id, 2, version.id),
      h.save(maker, id, 2, puzzle("BOB")),
    ]);
    expect(answers.map((res) => res.status).sort()).toEqual([200, 412]);
  });
});

describe("who may ask", () => {
  it("INV-S10: another maker's versions are answered as ones that do not exist, on every route", async () => {
    const maker = await h.maker();
    const other = await h.maker();
    const { id } = await h.create(maker, puzzle("CAT"));
    const version = await json<PuzzleVersion>(await name(maker, id, 1, "Mine"));
    const { id: own } = await h.create(other, puzzle("CAT"));
    for (const [method, tail, body] of [
      ["GET", "/versions", undefined],
      ["POST", "/versions", { name: "Mine", revision: 1 }],
      ["GET", `/versions/${version.id}`, undefined],
      ["PATCH", `/versions/${version.id}`, { name: "Yours" }],
      ["DELETE", `/versions/${version.id}`, undefined],
      ["POST", "/restore", { versionId: version.id }],
    ] as const) {
      const ask = (puzzleId: string) =>
        h.call(other, method, `/puzzles/${puzzleId}${tail}`, {
          body,
          headers: { "if-match": '"r1"' },
        });
      await expectError(await ask(id), 404, "STUDIO_PUZZLE_NOT_FOUND");
      // Nor can it be reached through a puzzle of their own.
      if (tail !== "/versions")
        await expectError(await ask(own), 404, "VERSION_NOT_FOUND");
    }
    expect((await list(maker, id)).versions).toEqual([version]);
  });

  it("answers PUZZLE_DELETED on every route while the puzzle is in the trash", async () => {
    const maker = await h.maker();
    const { id } = await h.create(maker, puzzle("CAT"));
    const version = await json<PuzzleVersion>(await name(maker, id, 1, "Mine"));
    await h.call(maker, "DELETE", `/puzzles/${id}`);
    for (const [method, tail, body] of [
      ["GET", "/versions", undefined],
      ["POST", "/versions", { name: "Mine", revision: 1 }],
      ["GET", `/versions/${version.id}`, undefined],
      ["PATCH", `/versions/${version.id}`, { name: "Yours" }],
      ["DELETE", `/versions/${version.id}`, undefined],
      ["POST", "/restore", { versionId: version.id }],
    ] as const)
      await expectError(
        await h.call(maker, method, `/puzzles/${id}${tail}`, {
          body,
          headers: { "if-match": '"r1"' },
        }),
        409,
        "PUZZLE_DELETED",
      );
    await h.call(maker, "POST", `/puzzles/${id}/undelete`);
    expect((await list(maker, id)).versions).toEqual([version]);
  });
});

describe("purging the trash", () => {
  it("removes a puzzle and its versions after 30 days, safely twice and twice at once", async () => {
    // What other tests left behind.
    await purgeTrash(h.db, new Date(h.clock.now + 31 * DAY));
    const maker = await h.maker();
    const { id: live } = await h.create(maker, puzzle("CAT"));
    const { id: later } = await h.create(maker, puzzle("CAT"));
    const old: string[] = [];
    for (let i = 0; i < 5; i += 1) {
      const { id } = await h.create(maker, puzzle("CAT"));
      await name(maker, id, 1, "Kept");
      await h.call(maker, "DELETE", `/puzzles/${id}`);
      old.push(id);
    }
    h.clock.now += 1;
    await h.call(maker, "DELETE", `/puzzles/${later}`);
    const almost = new Date(h.clock.now - 2 + 30 * DAY);
    expect(await purgeTrash(h.db, almost)).toBe(0);
    const due = new Date(h.clock.now - 1 + 30 * DAY);
    const counts = await Promise.all([
      purgeTrash(h.db, due),
      purgeTrash(h.db, due),
      purgeTrash(h.db, due),
    ]);
    expect(counts.reduce((a, b) => a + b)).toBe(5);
    expect(await purgeTrash(h.db, due)).toBe(0);
    for (const id of old) {
      expect(await h.row("studio_puzzles", "puzzle_id", id)).toBeUndefined();
      expect(await h.row("studio_versions", "puzzle_id", id)).toBeUndefined();
      expect(await snapshots(id)).toBe(0);
    }
    expect(await h.row("studio_puzzles", "puzzle_id", live)).toBeDefined();
    expect(await h.row("studio_puzzles", "puzzle_id", later)).toBeDefined();
  });
});
