// Keeping a Studio puzzle in its maker's account (PROTOCOL.md section 12c): create, save, open,
// list and the trash, over HTTP and a real database (testing.ts).
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type {
  PuzzleList,
  PuzzleOpened,
  PuzzleSaved,
  StudioErrorBody,
} from "@crossy/protocol/studio";
import { createNoopFeatureFlags } from "../analytics/feature-flags";
import { BOOT_TIMEOUT_MS, MINUTE, puzzle, startHarness } from "./testing";
import type { Harness, Maker } from "./testing";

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
  expect(body.message).not.toBe("");
  return body;
}
const open = (maker: Maker, id: string, headers = {}): Promise<Response> =>
  h.call(maker, "GET", `/puzzles/${id}`, { headers });
const list = async (maker: Maker, query = ""): Promise<PuzzleList> => {
  const res = await h.call(maker, "GET", `/puzzles${query}`);
  expect(res.status).toBe(200);
  return json(res);
};

describe("who may ask", () => {
  it("needs a token, then a full account, and answers no-store", async () => {
    const id = randomUUID();
    const guest = { id: "", token: await h.auth.mintAnonymous() };
    for (const [method, path] of [
      ["GET", "/puzzles"],
      ["GET", `/puzzles/${id}`],
      ["PUT", `/puzzles/${id}`],
      ["DELETE", `/puzzles/${id}`],
      ["POST", `/puzzles/${id}/undelete`],
    ] as const) {
      await expectError(await h.call(null, method, path), 401, "UNAUTHORIZED");
      const refused = await h.call(guest, method, path);
      expect(refused.headers.get("cache-control")).toBe("no-store");
      await expectError(refused, 403, "FULL_ACCOUNT_REQUIRED");
    }
  });

  it("asks for the feature to create, and for nothing after that", async () => {
    const maker = await h.maker();
    const { id, res } = await h.create(maker, puzzle("CAT"));
    expect(res.status).toBe(201);

    // The same maker where no flag answers, as when the flag service is down.
    const app = h.makeApp({ featureFlags: createNoopFeatureFlags() });
    const as = (method: string, path: string, options = {}) =>
      h.call(maker, method, path, { app, ...options });
    const create = await as("PUT", `/puzzles/${randomUUID()}`, {
      body: { document: puzzle() },
      headers: { "if-none-match": "*" },
    });
    expect(create.status).toBe(404);
    expect(await create.text()).toBe("404 Not Found");
    const save = await as("PUT", `/puzzles/${id}`, {
      body: { document: puzzle("CATS") },
      headers: { "if-match": '"r1"' },
    });
    expect(save.status).toBe(200);
    expect((await as("GET", `/puzzles/${id}`)).status).toBe(200);
    expect((await as("GET", "/puzzles")).status).toBe(200);
    expect((await as("DELETE", `/puzzles/${id}`)).status).toBe(204);
    expect((await as("POST", `/puzzles/${id}/undelete`)).status).toBe(200);
  });

  it("INV-S10: another maker's puzzle is answered as one that does not exist, on every route", async () => {
    const maker = await h.maker();
    const other = await h.maker();
    const { id } = await h.create(maker, puzzle("CAT", "Mine"));
    const nowhere = randomUUID();
    for (const [method, tail, options] of [
      ["GET", "", {}],
      ["GET", "", { headers: { "if-none-match": '"r1"' } }],
      [
        "PUT",
        "",
        { headers: { "if-match": '"r1"' }, body: { document: puzzle("CAT") } },
      ],
      ["DELETE", "", {}],
      ["POST", "/undelete", {}],
    ] as const) {
      const seen = async (at: string) => {
        const res = await h.call(
          other,
          method,
          `/puzzles/${at}${tail}`,
          options,
        );
        return { status: res.status, body: await res.text() };
      };
      const answer = await seen(id);
      expect(answer.status).toBe(404);
      expect(answer).toEqual(await seen(nowhere));
    }
    expect((await list(other)).puzzles).toEqual([]);
    const row = await h.row("studio_puzzles", "puzzle_id", id);
    expect(row).toMatchObject({ revision: 1, deleted_at: null });
  });
});

describe("PUT /studio/puzzles/{id} with If-None-Match: creating", () => {
  it("creates at revision 1, and the document comes back as it was sent", async () => {
    const maker = await h.maker();
    const document = {
      ...puzzle("CATS#", "Pets"),
      notes: "a\u0000b \ud800 é",
      later: { kept: true },
    };
    const { id, res } = await h.create(maker, document);
    expect(res.status).toBe(201);
    const at = new Date(h.clock.now).toISOString();
    expect(await json(res)).toEqual({ revision: 1, updatedAt: at });

    const opened = await open(maker, id);
    expect(opened.status).toBe(200);
    expect(opened.headers.get("etag")).toBe('"r1"');
    expect(opened.headers.get("cache-control")).toBe("no-store");
    expect(await json<PuzzleOpened>(opened)).toEqual({
      id,
      revision: 1,
      createdAt: at,
      updatedAt: at,
      document,
    });
  });

  it("is safe to send twice: the same document is 200, another is 412", async () => {
    const maker = await h.maker();
    const { id } = await h.create(maker, puzzle("CAT"));
    const again = await h.create(maker, puzzle("CAT"), id);
    expect(again.res.status).toBe(200);
    expect(await json(again.res)).toMatchObject({ revision: 1 });
    const { res } = await h.create(maker, puzzle("CAR"), id);
    const body = await expectError(res, 412, "REVISION_MISMATCH");
    expect(body.revision).toBe(1);
  });

  it("two at once make one puzzle, and both are told so", async () => {
    const maker = await h.maker();
    const id = randomUUID();
    const answers = await Promise.all(
      Array.from({ length: 6 }, () => h.create(maker, puzzle("CAT"), id)),
    );
    const statuses = answers.map(({ res }) => res.status).sort();
    expect(statuses).toEqual([200, 200, 200, 200, 200, 201]);
  });

  it("says only that an id is taken when it is someone else's, in the trash or not", async () => {
    const maker = await h.maker();
    const { id } = await h.create(maker, puzzle("CAT", "Secret"));
    const other = await h.maker();
    for (let i = 0; i < 2; i += 1) {
      const { res } = await h.create(other, puzzle("CAT", "Secret"), id);
      const body = await expectError(res, 409, "PUZZLE_EXISTS");
      expect(Object.keys(body).sort()).toEqual(["error", "message"]);
      await h.call(maker, "DELETE", `/puzzles/${id}`);
    }
  });

  it("holds 500 puzzles outside the trash", async () => {
    const maker = await h.maker();
    const { id } = await h.create(maker, puzzle());
    await h.admin.query(
      `insert into studio_puzzles
         select gen_random_uuid(), owner_id, revision, schema_version, document, document_bytes,
                digest, title, preset, rows, cols, progress, picture, checkpoint_at, created_at,
                updated_at, deleted_at
           from studio_puzzles, generate_series(1, 499) where puzzle_id = $1`,
      [id],
    );
    const { res } = await h.create(maker, puzzle());
    const body = await expectError(res, 422, "LIMIT_REACHED");
    expect(body).toMatchObject({ limit: "puzzles", max: 500 });
    // A create that already happened is still answered as done, and a save is never refused for it.
    expect((await h.create(maker, puzzle(), id)).res.status).toBe(200);
    expect((await h.save(maker, id, 1, puzzle("CAT"))).status).toBe(200);
    // The trash makes room, and what is in it comes out only while there is some.
    expect((await h.call(maker, "DELETE", `/puzzles/${id}`)).status).toBe(204);
    expect((await h.create(maker, puzzle())).res.status).toBe(201);
    await expectError(
      await h.call(maker, "POST", `/puzzles/${id}/undelete`),
      422,
      "LIMIT_REACHED",
    );
  });
});

describe("PUT /studio/puzzles/{id} with If-Match: saving (INV-S6)", () => {
  it("adds one to the revision and replaces the document and its list columns", async () => {
    const maker = await h.maker();
    const { id } = await h.create(maker, puzzle("CAT", "One"));
    h.clock.now += 1_000;
    const res = await h.save(maker, id, 1, puzzle("CATS#", "Two"));
    expect(res.status).toBe(200);
    const updatedAt = new Date(h.clock.now).toISOString();
    expect(await json<PuzzleSaved>(res)).toEqual({ revision: 2, updatedAt });
    const opened = await json<PuzzleOpened>(await open(maker, id));
    expect(opened).toMatchObject({ revision: 2, updatedAt });
    expect(opened.document).toEqual(puzzle("CATS#", "Two"));
    const { puzzles } = await list(maker);
    expect(puzzles).toMatchObject([
      { title: "Two", picture: ["oooo#", ".....", ".....", ".....", "....."] },
    ]);
  });

  it("refuses a stale save with the current revision and writes nothing", async () => {
    const maker = await h.maker();
    const { id } = await h.create(maker, puzzle("CAT"));
    await h.save(maker, id, 1, puzzle("CAR"));
    const body = await expectError(
      await h.save(maker, id, 1, puzzle("COT")),
      412,
      "REVISION_MISMATCH",
    );
    expect(body.revision).toBe(2);
    const opened = await json<PuzzleOpened>(await open(maker, id));
    expect(opened.document).toEqual(puzzle("CAR"));
  });

  it("answers a save whose answer was lost as done, by content and not by key order", async () => {
    const maker = await h.maker();
    const { id } = await h.create(maker, puzzle("CAT"));
    await h.save(maker, id, 1, puzzle("CAR"));
    const before = await h.row("studio_puzzles", "puzzle_id", id);
    h.clock.now += 1_000;
    const turned = Object.fromEntries(Object.entries(puzzle("CAR")).reverse());
    const again = await h.save(maker, id, 1, turned);
    expect(again.status).toBe(200);
    expect(await json(again)).toMatchObject({ revision: 2 });
    expect(await h.row("studio_puzzles", "puzzle_id", id)).toEqual(before);
  });

  it("two simultaneous saves from one revision leave one winner", async () => {
    const maker = await h.maker();
    const { id } = await h.create(maker, puzzle("CAT"));
    for (let revision = 1; revision <= 5; revision += 1) {
      const sent = ["CAB", "COD", "CUE", "CRY"].map((letters) =>
        puzzle(letters, `Round ${revision}`),
      );
      const answers = await Promise.all(
        sent.map((document) => h.save(maker, id, revision, document)),
      );
      const statuses = answers.map((res) => res.status);
      expect([...statuses].sort()).toEqual([200, 412, 412, 412]);
      const opened = await json<PuzzleOpened>(await open(maker, id));
      expect(opened.revision).toBe(revision + 1);
      expect(opened.document).toEqual(sent[statuses.indexOf(200)]);
      for (const res of answers)
        expect(await json(res)).toMatchObject({ revision: revision + 1 });
    }
  });

  it("keeps the copy a clash replaces, once, in the same transaction", async () => {
    const maker = await h.maker();
    const { id } = await h.create(maker, puzzle("CAT", "Phone"));
    await h.save(maker, id, 1, puzzle("CAR", "Phone"));
    const mine = puzzle("COT", "Laptop");
    // Refused, so nothing is kept.
    await h.save(maker, id, 1, mine, { keepPrevious: "clash" });
    expect(await h.row("studio_versions", "puzzle_id", id)).toBeUndefined();
    // Sent twice, as when the first answer is lost.
    for (let i = 0; i < 2; i += 1) {
      const res = await h.save(maker, id, 2, mine, { keepPrevious: "clash" });
      expect(res.status).toBe(200);
      expect(await json(res)).toMatchObject({ revision: 3 });
    }
    const { rows } = await h.admin.query(
      `select kind, name, revision, document, v.owner_id
         from studio_versions v join studio_snapshots using (snapshot_id) where v.puzzle_id = $1`,
      [id],
    );
    expect(rows).toEqual([
      {
        kind: "clash",
        name: null,
        revision: 2,
        document: puzzle("CAR", "Phone"),
        owner_id: maker.id,
      },
    ]);
    const opened = await json<PuzzleOpened>(await open(maker, id));
    expect(opened.document).toEqual(mine);
  });

  it("never refuses a clash for want of room: past 200 the oldest goes, with its copy", async () => {
    const maker = await h.maker();
    const { id } = await h.create(maker, puzzle("CAT"));
    await h.admin.query(
      `with kept as (
         insert into studio_snapshots
           (puzzle_id, owner_id, schema_version, document, digest, progress, created_at)
         select puzzle_id, owner_id, 1, '{}', 'old ' || n, '{}', now()
           from studio_puzzles, generate_series(1, 200) n where puzzle_id = $1
         returning *)
       insert into studio_versions
         (puzzle_id, owner_id, snapshot_id, kind, revision, created_at)
       select puzzle_id, owner_id, snapshot_id, 'clash', 1,
              '2020-01-01'::timestamptz + substr(digest, 5)::int * interval '1 day'
         from kept`,
      [id],
    );
    const res = await h.save(maker, id, 1, puzzle("CAR"), {
      keepPrevious: "clash",
    });
    expect(res.status).toBe(200);
    const { rows } = await h.admin.query<{ digest: string }>(
      `select digest from studio_versions v join studio_snapshots using (snapshot_id)
        where v.puzzle_id = $1 order by v.created_at`,
      [id],
    );
    expect(rows).toHaveLength(200);
    expect(rows[0]?.digest).toBe("old 2");
    expect(await h.row("studio_snapshots", "digest", "old 1")).toBeUndefined();
    const held = await h.admin.query(
      "select 1 from studio_snapshots where puzzle_id = $1",
      [id],
    );
    expect(held.rowCount).toBe(200);
  });

  it("needs a precondition it can read", async () => {
    const maker = await h.maker();
    const { id } = await h.create(maker, puzzle("CAT"));
    const put = (headers: Record<string, string>) =>
      h.call(maker, "PUT", `/puzzles/${id}`, {
        body: { document: puzzle("CAR") },
        headers,
      });
    await expectError(await put({}), 428, "PRECONDITION_REQUIRED");
    for (const headers of [
      { "if-match": "*" },
      { "if-match": 'W/"r1"' },
      { "if-match": '"1"' },
      { "if-match": '"r1", "r2"' },
      { "if-match": '"r0"' },
      { "if-none-match": '"r1"' },
      { "if-match": '"r1"', "if-none-match": "*" },
    ])
      await expectError(
        await put(headers as Record<string, string>),
        400,
        "VALIDATION",
      );
    expect(await h.row("studio_puzzles", "puzzle_id", id)).toMatchObject({
      revision: 1,
    });
  });

  it("refuses a body that is not JSON, holds no document, or asks to keep something unknown", async () => {
    const maker = await h.maker();
    const { id } = await h.create(maker, puzzle("CAT"));
    const headers = { "if-match": '"r1"' };
    for (const options of [
      { raw: "{" },
      { raw: "null" },
      { raw: "" },
      { body: {} },
      { body: { document: puzzle("CAR"), keepPrevious: "always" } },
    ])
      await expectError(
        await h.call(maker, "PUT", `/puzzles/${id}`, { headers, ...options }),
        400,
        "VALIDATION",
      );
    await expectError(
      await h.call(maker, "PUT", "/puzzles/not-a-uuid", {
        headers: { "if-none-match": "*" },
        body: { document: puzzle() },
      }),
      400,
      "VALIDATION",
    );
  });

  it("refuses a document that breaks a rule, and one from a newer schema", async () => {
    const maker = await h.maker();
    const { id } = await h.create(maker, puzzle("CAT"));
    const broken = { ...puzzle("CAT"), rules: { preset: "none" } };
    const body = await expectError(
      await h.save(maker, id, 1, broken),
      422,
      "DOCUMENT_INVALID",
    );
    expect(body.problems).toContainEqual({ rule: "D10", at: "rules/preset" });
    await expectError(
      await h.save(maker, id, 1, { ...puzzle("CAT"), schemaVersion: 9 }),
      422,
      "SCHEMA_UNKNOWN",
    );
    await h.admin.query(
      "update studio_puzzles set schema_version = 2 where puzzle_id = $1",
      [id],
    );
    await expectError(
      await h.save(maker, id, 1, puzzle("CAR")),
      409,
      "SCHEMA_TOO_OLD",
    );
  });

  it("refuses more than 1 MB before parsing it, however the size is told", async () => {
    const maker = await h.maker();
    const { id } = await h.create(maker, puzzle("CAT"));
    // Not JSON: a parse would answer 400.
    const over = "x".repeat(1_048_577);
    const headers = { "if-match": '"r1"' };
    const path = `/puzzles/${id}`;
    const told = { ...headers, "content-length": String(over.length) };
    await expectError(
      await h.call(maker, "PUT", path, { raw: over, headers: told }),
      413,
      "DOCUMENT_TOO_LARGE",
    );
    await expectError(
      await h.call(maker, "PUT", path, { raw: over, headers }),
      413,
      "DOCUMENT_TOO_LARGE",
    );
    await expectError(
      await h.call(maker, "PUT", path, { raw: over.slice(1), headers }),
      400,
      "VALIDATION",
    );
  });
});

describe("GET /studio/puzzles/{id}", () => {
  it("answers 304 to the revision the device has, strong or weakened by a proxy", async () => {
    const maker = await h.maker();
    const { id } = await h.create(maker, puzzle("CAT"));
    for (const tag of ['"r1"', 'W/"r1"', '"r9", "r1"']) {
      const res = await open(maker, id, { "if-none-match": tag });
      expect(res.status).toBe(304);
      expect(res.headers.get("etag")).toBe('"r1"');
      expect(await res.text()).toBe("");
    }
    await h.save(maker, id, 1, puzzle("CAR"));
    const res = await open(maker, id, { "if-none-match": '"r1"' });
    expect(res.status).toBe(200);
    expect(res.headers.get("etag")).toBe('"r2"');
  });

  it("answers an id that could never be one as unknown", async () => {
    const maker = await h.maker();
    await expectError(
      await open(maker, "not-a-uuid"),
      404,
      "STUDIO_PUZZLE_NOT_FOUND",
    );
  });
});

describe("GET /studio/puzzles", () => {
  it("lists the maker's puzzles, most recently saved first, without a letter (INV-S10)", async () => {
    const maker = await h.maker();
    const first = await h.create(maker, puzzle("QQQQ", "First"));
    h.clock.now += 1_000;
    const second = await h.create(maker, puzzle("", " "));
    const createdAt = new Date(h.clock.now).toISOString();
    h.clock.now += 1_000;
    await h.save(maker, first.id, 1, puzzle("QQQQQ", "First"));
    const page = await list(maker);
    expect(page.next).toBeNull();
    expect(page.puzzles.map((p) => p.id)).toEqual([first.id, second.id]);
    expect(page.puzzles[1]).toEqual({
      id: second.id,
      title: "",
      rows: 5,
      cols: 5,
      preset: "mini",
      progress: { squares: 25, filled: 0, entries: 10, clued: 0 },
      picture: [".....", ".....", ".....", ".....", "....."],
      revision: 1,
      editions: 0,
      published: false,
      createdAt,
      updatedAt: createdAt,
    });
    expect(JSON.stringify(page)).not.toContain("QQ");
  });

  it("pages through every puzzle once, ties included", async () => {
    const maker = await h.maker();
    const ids: string[] = [];
    for (let i = 0; i < 7; i += 1) {
      // Three share each instant.
      if (i % 3 === 0) h.clock.now += 1;
      ids.push((await h.create(maker, puzzle())).id);
    }
    const seen: string[] = [];
    let query = "?limit=2";
    for (let pages = 0; pages < 10; pages += 1) {
      const page = await list(maker, query);
      seen.push(...page.puzzles.map((p) => p.id));
      if (page.next === null) break;
      query = `?limit=2&cursor=${encodeURIComponent(page.next)}`;
    }
    expect(seen).toHaveLength(7);
    expect([...seen].sort()).toEqual([...ids].sort());
    for (const cursor of ["nonsense", "MjAyNg", "%00"])
      await expectError(
        await h.call(maker, "GET", `/puzzles?cursor=${cursor}`),
        400,
        "VALIDATION",
      );
  });
});

describe("the trash", () => {
  it("takes a puzzle out of the list and gives it back as it was", async () => {
    const maker = await h.maker();
    const { id } = await h.create(maker, puzzle("CAT", "Kept"));
    const { id: earlier } = await h.create(maker, puzzle());
    await h.call(maker, "DELETE", `/puzzles/${earlier}`);
    h.clock.now += MINUTE;
    const deletedAt = new Date(h.clock.now).toISOString();
    const gone = await h.call(maker, "DELETE", `/puzzles/${id}`);
    expect(gone.status).toBe(204);
    expect(await gone.text()).toBe("");
    // Deleting it again leaves the day it is purged alone.
    h.clock.now += MINUTE;
    const again = await h.call(maker, "DELETE", `/puzzles/${id}`);
    expect(again.status).toBe(204);

    expect((await list(maker)).puzzles).toEqual([]);
    const trash = await list(maker, "?trash=1");
    expect(trash.puzzles.map((p) => p.id)).toEqual([id, earlier]);
    expect(trash.puzzles[0]).toMatchObject({ title: "Kept", deletedAt });

    await expectError(await open(maker, id), 409, "PUZZLE_DELETED");
    await expectError(
      await open(maker, id, { "if-none-match": '"r1"' }),
      409,
      "PUZZLE_DELETED",
    );
    for (const document of [puzzle("CAT", "Kept"), puzzle("CAR")]) {
      const save = await h.save(maker, id, 1, document);
      await expectError(save, 409, "PUZZLE_DELETED");
      const { res } = await h.create(maker, document, id);
      await expectError(res, 409, "PUZZLE_DELETED");
    }

    for (let i = 0; i < 2; i += 1) {
      const back = await h.call(maker, "POST", `/puzzles/${id}/undelete`);
      expect(back.status).toBe(200);
      expect(await json(back)).toMatchObject({ revision: 1 });
    }
    expect((await list(maker)).puzzles.map((p) => p.id)).toEqual([id]);
    expect((await h.save(maker, id, 1, puzzle("CAR"))).status).toBe(200);
  });
});

describe("the rates", () => {
  it("lets a maker write 60 times a minute and read 600, each on its own count", async () => {
    const maker = await h.maker();
    const app = h.makeApp();
    const { id } = await h.create(maker, puzzle());
    const remove = () => h.call(maker, "DELETE", `/puzzles/${id}`, { app });
    const statuses = async (times: number, call: () => Promise<Response>) => {
      const all = await Promise.all(Array.from({ length: times }, call));
      return [...new Set(all.map(({ status }) => status))];
    };
    expect(await statuses(60, remove)).toEqual([204]);
    const limited = await remove();
    expect(Number(limited.headers.get("retry-after"))).toBeGreaterThan(0);
    await expectError(limited, 429, "RATE_LIMITED");
    // An id that is no id is counted like any read, and asks the database for no puzzle.
    const read = () => h.call(maker, "GET", "/puzzles/none", { app });
    expect(await statuses(600, read)).toEqual([404]);
    await expectError(await read(), 429, "RATE_LIMITED");
    // Another maker is not held to it, and a minute later neither is this one.
    const other = await h.maker();
    const theirs = await h.call(other, "GET", "/puzzles", { app });
    expect(theirs.status).toBe(200);
    h.clock.now += MINUTE;
    expect((await remove()).status).toBe(204);
    // 660 requests: 0.4 s alone, over 5 s beside every other package's tests.
  }, 30_000);
});

describe("deleting the account", () => {
  const remove = (maker: Maker, app = h.makeApp()) =>
    app.request("/account", {
      method: "DELETE",
      headers: { authorization: `Bearer ${maker.token}` },
    });

  it("deletes that maker's puzzles, the trash included, and nobody else's", async () => {
    const maker = await h.maker();
    const other = await h.maker();
    const kept = await h.create(other, puzzle("CAT"));
    await h.create(maker, puzzle("CAT"));
    const { id } = await h.create(maker, puzzle("CAR"));
    await h.call(maker, "DELETE", `/puzzles/${id}`);
    expect((await remove(maker)).status).toBe(200);
    expect(await h.row("studio_puzzles", "owner_id", maker.id)).toBeUndefined();
    const theirs = await h.row("studio_puzzles", "owner_id", other.id);
    expect(theirs?.puzzle_id).toBe(kept.id);
  });

  it("is one transaction: if the account's row cannot be cleared, the puzzles stay", async () => {
    const maker = await h.maker();
    const { id } = await h.create(maker, puzzle("CAT"));
    await h.admin.query(
      "update users set display_name = 'Ada' where user_id = $1",
      [maker.id],
    );
    // Fails the last statement of the deletion, the one that clears the name.
    await h.admin.query(
      `create function refuse() returns trigger language plpgsql as
         $$ begin raise exception 'refused'; end $$;
       create trigger refuse before update on users
         for each row when (old.display_name is not null and new.display_name is null)
         execute function refuse();`,
    );
    try {
      expect((await remove(maker)).status).toBe(500);
    } finally {
      await h.admin.query("drop function refuse cascade");
    }
    expect(await h.row("studio_puzzles", "puzzle_id", id)).toBeDefined();
  });
});
