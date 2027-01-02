// Publishing a Studio puzzle to rooms (PROTOCOL.md section 12c, "Publishing"), over HTTP and a real
// database (testing.ts). Rooms, the library and uploads are driven through their own routes.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { EndingStrip } from "@crossy/protocol/boards";
import { toFill } from "@crossy/protocol/studio";
import type {
  Edition,
  EditionList,
  Look,
  Published,
  PuzzleList,
  StudioDocument,
  StudioErrorBody,
  VersionList,
} from "@crossy/protocol/studio";
import { apply, createDocument, derive, Looks } from "@crossy/studio";
import { createNoopFeatureFlags } from "../analytics/feature-flags";
import {
  BOOT_TIMEOUT_MS,
  DAY,
  finished,
  MINUTE,
  puzzle,
  startHarness,
} from "./testing";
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

const send = (
  maker: Maker,
  id: string,
  revision: unknown,
  key: string = randomUUID(),
): Promise<Response> =>
  h.call(maker, "POST", `/puzzles/${id}/editions`, {
    body: { revision },
    headers: { "idempotency-key": key },
  });
async function publish(
  maker: Maker,
  id: string,
  revision: number,
  key?: string,
): Promise<Published> {
  const res = await send(maker, id, revision, key);
  const body = await json<Published>(res);
  expect({ status: res.status, body }).toMatchObject({
    status: body.unchanged ? 200 : 201,
  });
  return body;
}
/** A puzzle in the account, published. */
async function published(
  maker: Maker,
  document: StudioDocument,
): Promise<{ id: string; edition: Edition }> {
  const { id } = await h.create(maker, document);
  return { id, edition: (await publish(maker, id, 1)).edition };
}
/** Save over the revision named, and publish what was saved. */
async function correct(
  maker: Maker,
  id: string,
  revision: number,
  document: StudioDocument,
): Promise<Published> {
  expect((await h.save(maker, id, revision, document)).status).toBe(200);
  return publish(maker, id, revision + 1);
}
const withdraw = (
  maker: Maker,
  id: string,
  number: number | string,
): Promise<Response> =>
  h.call(maker, "POST", `/puzzles/${id}/editions/${number}/withdraw`);
const editions = async (maker: Maker, id: string): Promise<Edition[]> => {
  const res = await h.call(maker, "GET", `/puzzles/${id}/editions`);
  expect(res.status).toBe(200);
  return (await json<EditionList>(res)).editions;
};

interface LibraryRow {
  puzzleId: string;
  title: string | null;
  author: string | null;
}
const library = async (maker: Maker): Promise<LibraryRow[]> =>
  (
    await json<{ puzzles: LibraryRow[] }>(
      await h.request(maker, "GET", "/puzzles"),
    )
  ).puzzles;
const libraryIds = async (maker: Maker): Promise<string[]> =>
  (await library(maker)).map((row) => row.puzzleId).sort();
const startRoom = (maker: Maker, puzzleId: string): Promise<Response> =>
  h.request(maker, "POST", "/games", { puzzleId });
const upload = (maker: Maker, letters: string): Promise<Response> =>
  h.request(maker, "POST", "/puzzles", {
    size: { rows: 2, cols: 2 },
    grid: [...letters],
    clues: {
      across: ["1. Clue for 1 across", "3. Clue for 3 across"],
      down: ["1. Clue for 1 down", "2. Clue for 2 down"],
    },
    title: "Uploaded",
    author: "Someone",
  });

describe("the whole way", () => {
  it("INV-6: a room plays the edition it started on, holds no solution, and a new room gets the fix", async () => {
    const maker = await h.maker();
    const { id, edition } = await published(
      maker,
      finished("ZQXJ", { title: "Test", clues: { ZQ: "A tpyo" } }),
    );
    expect(edition).toEqual({
      number: 1,
      puzzleId: edition.puzzleId,
      change: "first",
      revision: 1,
      publishedAt: new Date(h.clock.now).toISOString(),
      withdrawnAt: null,
    });
    const first = await startRoom(maker, edition.puzzleId);
    expect(first.status).toBe(201);
    const { gameId } = await json<{ gameId: string }>(first);
    const seen = async (game: string): Promise<string> =>
      (await h.request(maker, "GET", `/games/${game}`)).text();
    const before = await seen(gameId);
    expect(before).toContain("A tpyo");
    expect(before).toContain('"Test"');
    expect(before).not.toContain("solution");
    // Everything but the invite code, whose random letters spell one of the answers now and then.
    const { inviteCode } = JSON.parse(before) as { inviteCode: string };
    expect(inviteCode).toMatch(/^[2-9A-HJ-NP-Z]{8}$/);
    expect(before.replace(`"${inviteCode}"`, "")).not.toMatch(
      /ZQ|XJ|ZX|QJ|"[ZQXJ]"/,
    );

    const fixed = await correct(
      maker,
      id,
      1,
      finished("ZQXJ", { title: "Test", clues: { ZQ: "A typo" } }),
    );
    expect(fixed.edition).toMatchObject({
      number: 2,
      change: "clues",
      revision: 2,
    });
    const again = await startRoom(maker, fixed.edition.puzzleId);
    const second = await json<{ gameId: string }>(again);
    expect(await seen(second.gameId)).toContain("A typo");
    expect(await seen(gameId)).toContain("A tpyo");
    // The library shows the one that is current, and only that one starts a room.
    expect(await libraryIds(maker)).toEqual([fixed.edition.puzzleId]);
    await expectError(
      await startRoom(maker, edition.puzzleId),
      404,
      "PUZZLE_NOT_FOUND",
    );
  });
});

describe("what can be published", () => {
  it("says what to put right, with no letters, and writes nothing", async () => {
    const maker = await h.maker();
    const { id } = await h.create(maker, puzzle("QQQQ", " "));
    const res = await send(maker, id, 1);
    const body = await expectError(res, 422, "NOT_PUBLISHABLE");
    expect(body.errors?.map((e) => e.code)).toEqual([
      "SQUARE_EMPTY",
      "TITLE_MISSING",
    ]);
    expect(body.errors?.[0]?.squares).toHaveLength(21);

    const unclued = finished("QXQX");
    unclued.answers = {};
    await h.save(maker, id, 1, unclued);
    const clueless = await expectError(
      await send(maker, id, 2),
      422,
      "NOT_PUBLISHABLE",
    );
    expect(clueless.errors).toEqual([
      {
        code: "CLUE_MISSING",
        entries: [
          { dir: "across", row: 0, col: 0 },
          { dir: "across", row: 1, col: 0 },
          { dir: "down", row: 0, col: 0 },
          { dir: "down", row: 0, col: 1 },
        ],
      },
    ]);

    const black = finished("QXQX");
    black.answers = {};
    black.grid.squares = black.grid.squares.map(() => ({ kind: "block" }));
    await h.save(maker, id, 2, black);
    const nothing = await send(maker, id, 3);
    expect((await expectError(nothing, 422, "NOT_PUBLISHABLE")).errors).toEqual(
      [{ code: "DEGENERATE_GRID" }],
    );

    expect(await editions(maker, id)).toEqual([]);
    expect(await library(maker)).toEqual([]);
    expect(await h.row("studio_versions", "puzzle_id", id)).toBeUndefined();
  });

  it("says that a name came in with a file, and publishes once the maker answers for the name", async () => {
    const maker = await h.maker();
    const document = finished("CATS", { title: "Pets" });
    document.meta.byline = "Ada Vale";
    document.meta.bylineFrom = "file";
    const { id } = await h.create(maker, document);
    const refused = await expectError(
      await send(maker, id, 1),
      422,
      "NOT_PUBLISHABLE",
    );
    // The code alone: the answer says nothing that is in the puzzle.
    expect(refused.errors).toEqual([{ code: "NAME_FROM_FILE" }]);
    expect(await library(maker)).toEqual([]);

    await h.save(maker, id, 1, apply(document, { type: "ownNames" }));
    expect((await send(maker, id, 2)).status).toBe(201);
  });

  it("INV-S12: stores nothing private with the puzzle, and text a column would refuse is mended", async () => {
    const maker = await h.maker();
    const document = finished("CATS", {
      title: "A\u0000 title",
      clues: { CA: "Half a \ud83d face\u0000" },
    });
    document.notes = "PRIVATE";
    document.answers["CA"]!.note = "PRIVATE";
    document.answers["CA"]!.clues.push({
      id: "spare",
      parts: [{ t: "PRIVATE" }],
      source: "suggested",
      accepted: false,
    });
    const { edition } = await published(maker, document);
    const row = await h.row("puzzles", "puzzle_id", edition.puzzleId);
    expect(row).toMatchObject({ title: "A title", author: "Ada" });
    const stored = JSON.stringify(row);
    expect(stored).toContain("Half a � face");
    expect(stored).not.toContain("PRIVATE");
  });

  it("refuses a revision the puzzle has left, and a request it cannot read", async () => {
    const maker = await h.maker();
    const { id } = await h.create(maker, finished("CATS"));
    await h.save(maker, id, 1, finished("COTS"));
    const stale = await send(maker, id, 1);
    expect((await expectError(stale, 412, "REVISION_MISMATCH")).revision).toBe(
      2,
    );
    await expectError(await send(maker, id, "2"), 400, "VALIDATION");
    await expectError(await send(maker, id, 2, "again"), 400, "VALIDATION");
    const keyless = await h.call(maker, "POST", `/puzzles/${id}/editions`, {
      body: { revision: 2 },
    });
    await expectError(keyless, 400, "VALIDATION");
    expect(await editions(maker, id)).toEqual([]);
  });

  it("INV-S9: refuses a stored document from a schema this server does not know", async () => {
    const maker = await h.maker();
    const { id } = await h.create(maker, finished("CATS"));
    await h.admin.query(
      "update studio_puzzles set document = $2, schema_version = 9 where puzzle_id = $1",
      [id, JSON.stringify({ ...finished("CATS"), schemaVersion: 9 })],
    );
    await expectError(await send(maker, id, 1), 422, "SCHEMA_UNKNOWN");
  });
});

describe("what makes an edition", () => {
  it("numbers corrections and says what each changed; going back is an edition too", async () => {
    const maker = await h.maker();
    const first = finished("CATS");
    const { id, edition } = await published(maker, first);
    const letters = await correct(maker, id, 1, finished("COTS"));
    const circled = finished("COTS");
    circled.grid.squares[0] = {
      ...circled.grid.squares[0],
      circle: true,
    } as StudioDocument["grid"]["squares"][number];
    const circle = await correct(maker, id, 2, circled);
    const back = await correct(maker, id, 3, first);
    expect(back.edition).toMatchObject({
      number: 4,
      change: "grid",
      puzzleId: edition.puzzleId,
    });
    const all = await editions(maker, id);
    expect(all.map((e) => `${e.number} ${e.change} r${e.revision}`)).toEqual([
      "4 grid r4",
      "3 grid r3",
      "2 grid r2",
      "1 first r1",
    ]);
    // Out of retirement, and the two between are in it.
    expect(await libraryIds(maker)).toEqual([edition.puzzleId]);
    expect((await startRoom(maker, edition.puzzleId)).status).toBe(201);
    for (const { edition: old } of [letters, circle])
      expect((await startRoom(maker, old.puzzleId)).status).toBe(404);
  });

  it("adds none for the same puzzle, and shows a new title, byline or style at once", async () => {
    const maker = await h.maker();
    const { id, edition } = await published(maker, finished("CATS"));
    const { gameId } = await json<{ gameId: string }>(
      await startRoom(maker, edition.puzzleId),
    );
    expect(await publish(maker, id, 1)).toEqual({ edition, unchanged: true });

    const renamed = finished("CATS", {
      title: "Better",
      byline: "",
      clues: {
        CA: [{ t: "Clue for " }, { t: "1 across", s: ["i"] }],
      },
    });
    expect(await correct(maker, id, 1, renamed)).toEqual({
      edition,
      unchanged: true,
    });
    expect(await library(maker)).toMatchObject([
      { puzzleId: edition.puzzleId, title: "Better", author: null },
    ]);
    const view = async (game: string): Promise<string> =>
      (await h.request(maker, "GET", `/games/${game}`)).text();
    expect(await view(gameId)).toContain('"Better"');
    expect(await view(gameId)).not.toContain('"runs"');
    const fresh = await json<{ gameId: string }>(
      await startRoom(maker, edition.puzzleId),
    );
    expect(await view(fresh.gameId)).toContain('"runs"');
    expect(await editions(maker, id)).toEqual([edition]);
  });

  it("keeps the document behind an edition as a version nobody can rename or delete", async () => {
    const maker = await h.maker();
    const { id } = await published(maker, finished("CATS"));
    await correct(maker, id, 1, finished("COTS"));
    const { versions } = await json<VersionList>(
      await h.call(maker, "GET", `/puzzles/${id}/versions`),
    );
    const kept = versions.map((v) => `${v.kind} r${v.revision}`).sort();
    expect(kept).toEqual(["edition r1", "edition r2"]);
    const old = versions.find((v) => v.revision === 1)!;
    const path = `/puzzles/${id}/versions/${old.id}`;
    const rename = await h.call(maker, "PATCH", path, { body: { name: "A" } });
    await expectError(rename, 409, "VERSION_PUBLISHED");
    await expectError(
      await h.call(maker, "DELETE", path),
      409,
      "VERSION_PUBLISHED",
    );
    const restored = await h.call(maker, "POST", `/puzzles/${id}/restore`, {
      body: { versionId: old.id },
      headers: { "if-match": '"r2"' },
    });
    expect(restored.status).toBe(200);
  });

  it("shows in the list of puzzles", async () => {
    const maker = await h.maker();
    const { id } = await h.create(maker, finished("CATS"));
    await h.create(maker, puzzle());
    const row = async () => {
      const res = await h.call(maker, "GET", "/puzzles");
      const { puzzles } = await json<PuzzleList>(res);
      expect(puzzles.filter((p) => p.id !== id)).toMatchObject([
        { editions: 0, published: false },
      ]);
      const { editions, published: on } = puzzles.find((p) => p.id === id)!;
      return [editions, on];
    };
    expect(await row()).toEqual([0, false]);
    await publish(maker, id, 1);
    expect(await row()).toEqual([1, true]);
    await correct(maker, id, 1, finished("COTS"));
    await withdraw(maker, id, 1);
    expect(await row()).toEqual([2, true]);
    await withdraw(maker, id, 2);
    expect(await row()).toEqual([2, false]);
  });
});

describe("a dressed puzzle", () => {
  const look = (colors: string, last: Record<string, unknown> = {}): Look => {
    const dressed = Looks.dress(undefined, "current");
    return Looks.setOn(Looks.recolor(dressed, 0, colors), 1, last as never);
  };
  /** A black square, so that the river has a bed. */
  const wearing = (own: Look | undefined, clue = "Feline"): StudioDocument => {
    const document = createDocument({
      rows: 2,
      cols: 3,
      preset: "mini",
      title: "Dressed",
      byline: "Ada",
    });
    [..."CATS"].forEach((letter, i) => {
      document.grid.squares[i < 2 ? i : i + 1] = {
        kind: "open",
        fill: toFill(letter),
      };
    });
    document.grid.squares[2] = { kind: "block" };
    document.grid.squares[5] = { kind: "block" };
    for (const { letters } of derive(document).entries)
      document.answers[letters!] = {
        clues: [
          {
            id: letters!,
            parts: [{ t: letters === "CA" ? clue : "Clue" }],
            source: "maker",
            accepted: true,
          },
        ],
      };
    return own === undefined ? document : { ...document, look: own };
  };
  const open = async (maker: Maker, puzzleId: string) => {
    const { gameId } = await json<{ gameId: string }>(
      await startRoom(maker, puzzleId),
    );
    const read = async () => {
      const text = await (
        await h.request(maker, "GET", `/games/${gameId}`)
      ).text();
      return {
        text,
        puzzle: (
          JSON.parse(text) as {
            puzzle: { art?: { colors: { day: string[] } }[] };
          }
        ).puzzle,
      };
    };
    const ending = () => h.request(maker, "GET", `/games/${gameId}/ending`);
    const complete = () =>
      h.admin.query(
        `insert into game_state (game_id, status, completed_at) values ($1, 'completed', now())
           on conflict (game_id) do update set status = 'completed', completed_at = now()`,
        [gameId],
      );
    return { read, ending, complete };
  };

  it("INV-6: a room has the board it is solved on, and hears how it ends only once it is completed", async () => {
    const maker = await h.maker();
    const { edition } = await published(
      maker,
      wearing(look("red", { "board/lit": { line: "scat" } })),
    );
    const room = await open(maker, edition.puzzleId);
    const { text, puzzle } = await room.read();
    expect(puzzle.art?.[0]?.colors.day).toContain("#d93a4b");
    expect(text).not.toMatch(/scat|flood|river|boards|ending/i);
    expect((await room.ending()).status).toBe(404);
    await room.complete();
    const { strip } = await json<{ strip: EndingStrip }>(await room.ending());
    expect(strip.boards[1]!.lit).toMatchObject({
      line: "scat",
      cells: [4, 0, 1, 3],
    });
  });

  it("is the same puzzle in another look: new rooms get the look, and the room in play keeps its own", async () => {
    const maker = await h.maker();
    const { id, edition } = await published(maker, wearing(undefined));
    const plain = await open(maker, edition.puzzleId);
    expect(await correct(maker, id, 1, wearing(look("water")))).toEqual({
      edition,
      unchanged: true,
    });
    const water = await open(maker, edition.puzzleId);
    expect((await correct(maker, id, 2, wearing(look("red")))).unchanged).toBe(
      true,
    );
    const red = await open(maker, edition.puzzleId);
    expect((await correct(maker, id, 3, wearing(undefined))).unchanged).toBe(
      true,
    );
    const bare = await open(maker, edition.puzzleId);
    const colors = await Promise.all(
      [plain, water, red, bare].map(async ({ read }) =>
        (await read()).puzzle.art?.[0]?.colors.day.includes("#d93a4b"),
      ),
    );
    expect(colors).toEqual([undefined, false, true, undefined]);
  });

  it("calls a mended clue a change to the clues alone, whatever it wears", async () => {
    const maker = await h.maker();
    const { id } = await published(maker, wearing(look("water")));
    const { edition } = await correct(
      maker,
      id,
      1,
      wearing(look("red"), "It purrs"),
    );
    expect(edition).toMatchObject({ number: 2, change: "clues" });
  });

  it("is refused by what is the matter, and nothing is written", async () => {
    const maker = await h.maker();
    const long = Looks.setTime(
      Looks.copyBoard(look("water"), 1, "m"),
      1,
      14_000,
    );
    const { id } = await h.create(
      maker,
      wearing(
        Looks.setOn(Looks.setTime(long, 2, 9_000), 2, {
          "board/dark": 1,
          "board/lit": { line: "dogs" },
        }),
      ),
    );
    const { errors } = await expectError(
      await send(maker, id, 1),
      422,
      "NOT_PUBLISHABLE",
    );
    expect(errors).toEqual([
      { code: "LOOK_LINE_NOT_IN_GRID" },
      { code: "LOOK_TOO_LONG" },
    ]);
    expect(await library(maker)).toEqual([]);
  });
});

describe("lost answers and two devices", () => {
  it("gives the same key the edition it made, also after later ones", async () => {
    const maker = await h.maker();
    const { id } = await h.create(maker, finished("CATS"));
    const key = randomUUID();
    const { edition } = await publish(maker, id, 1, key);
    expect(await publish(maker, id, 1, key)).toEqual({ edition });
    await correct(maker, id, 1, finished("COTS"));
    expect(await publish(maker, id, 1, key)).toEqual({ edition });
    expect(await editions(maker, id)).toHaveLength(2);

    await expectError(
      await send(maker, id, 2, key),
      422,
      "IDEMPOTENCY_KEY_REUSED",
    );
    const { id: another } = await h.create(maker, finished("CATS"));
    await expectError(
      await send(maker, another, 1, key),
      422,
      "IDEMPOTENCY_KEY_REUSED",
    );
    // Another maker's keys are their own.
    const other = await h.maker();
    const { id: theirs } = await h.create(other, finished("CATS"));
    expect((await publish(other, theirs, 1, key)).edition.number).toBe(1);
  });

  it("two devices at once make one edition, whether by one key or two", async () => {
    const maker = await h.maker();
    for (const same of [true, false]) {
      const { id } = await h.create(maker, finished(same ? "CATS" : "DOGS"));
      const key = randomUUID();
      const answers = await Promise.all(
        Array.from({ length: 4 }, () =>
          send(maker, id, 1, same ? key : undefined),
        ),
      );
      expect(answers.map((res) => res.status).sort()).toEqual(
        same ? [201, 201, 201, 201] : [200, 200, 200, 201],
      );
      const [only, ...more] = await editions(maker, id);
      expect(more).toEqual([]);
      for (const res of answers)
        expect((await json<Published>(res)).edition).toEqual(only);
    }
  });
});

describe("withdrawing", () => {
  it("takes the puzzle out of the library and leaves the room in play alone", async () => {
    const maker = await h.maker();
    const { id, edition } = await published(maker, finished("CATS"));
    const { edition: second } = await correct(maker, id, 1, finished("COTS"));
    const { gameId } = await json<{ gameId: string }>(
      await startRoom(maker, second.puzzleId),
    );
    const withdrawnAt = new Date(h.clock.now).toISOString();
    for (let i = 0; i < 2; i += 1) {
      const res = await withdraw(maker, id, 2);
      expect(res.status).toBe(200);
      expect(await json(res)).toEqual({ edition: { ...second, withdrawnAt } });
      h.clock.now += 1_000;
    }
    // The one before does not come back.
    expect(await library(maker)).toEqual([]);
    for (const { puzzleId } of [edition, second])
      expect((await startRoom(maker, puzzleId)).status).toBe(404);
    const room = await h.request(maker, "GET", `/games/${gameId}`);
    expect(room.status).toBe(200);

    // Published again as it was: a new edition of the same puzzle.
    const { edition: third } = await publish(maker, id, 2);
    expect(third).toMatchObject({
      number: 3,
      change: "none",
      puzzleId: second.puzzleId,
    });
    expect(await libraryIds(maker)).toEqual([second.puzzleId]);
    // An old edition that shares the puzzle can be withdrawn without hiding it.
    await withdraw(maker, id, 2);
    await withdraw(maker, id, 1);
    expect(await libraryIds(maker)).toEqual([second.puzzleId]);
    for (const number of [4, 0, "x", "1.5", "99999999999"])
      await expectError(
        await withdraw(maker, id, number),
        404,
        "EDITION_NOT_FOUND",
      );
  });

  it("never hides a puzzle the maker uploaded, before publishing or after", async () => {
    const maker = await h.maker();
    const uploaded = await json<{ puzzleId: string }>(
      await upload(maker, "CATS"),
    );
    const { id, edition } = await published(maker, finished("CATS"));
    expect(edition.puzzleId).toBe(uploaded.puzzleId);
    await correct(maker, id, 1, finished("COTS"));
    expect(await libraryIds(maker)).toContain(edition.puzzleId);
    await withdraw(maker, id, 1);
    expect(await libraryIds(maker)).toContain(edition.puzzleId);
    expect((await startRoom(maker, edition.puzzleId)).status).toBe(201);

    const { id: later, edition: made } = await published(
      maker,
      finished("DOGS"),
    );
    await withdraw(maker, later, 1);
    expect(await libraryIds(maker)).not.toContain(made.puzzleId);
    const res = await upload(maker, "DOGS");
    expect(res.status).toBe(200);
    expect(await json(res)).toMatchObject({
      puzzleId: made.puzzleId,
      duplicate: true,
    });
    expect(await libraryIds(maker)).toContain(made.puzzleId);
    // It is an upload from now on.
    await publish(maker, later, 1);
    await withdraw(maker, later, 2);
    expect((await startRoom(maker, made.puzzleId)).status).toBe(201);
  });

  it("keeps a puzzle that another Studio puzzle's latest edition is", async () => {
    const maker = await h.maker();
    const one = await published(maker, finished("CATS"));
    const two = await published(maker, finished("CATS"));
    expect(two.edition.puzzleId).toBe(one.edition.puzzleId);
    await correct(maker, one.id, 1, finished("COTS"));
    expect(await libraryIds(maker)).toContain(two.edition.puzzleId);
    await withdraw(maker, two.id, 1);
    expect(await libraryIds(maker)).not.toContain(two.edition.puzzleId);
  });

  it("agrees with the editions when two such puzzles are published at once", async () => {
    const maker = await h.maker();
    const one = await published(maker, finished("CATS"));
    const { id: two } = await h.create(maker, finished("COTS"));
    await h.save(maker, one.id, 1, finished("DOGS"));
    await h.save(maker, two, 1, finished("CATS"));
    // One leaves CATS as the other arrives at it.
    await Promise.all([publish(maker, one.id, 2), publish(maker, two, 2)]);
    expect(await libraryIds(maker)).toHaveLength(2);
    expect(await libraryIds(maker)).toContain(one.edition.puzzleId);
  });
});

describe("the trash", () => {
  it("leaves editions published, to be listed and withdrawn there and after the purge", async () => {
    const maker = await h.maker();
    const { id, edition } = await published(maker, finished("CATS"));
    const { edition: second } = await correct(maker, id, 1, finished("COTS"));
    await h.call(maker, "DELETE", `/puzzles/${id}`);
    await expectError(await send(maker, id, 2), 409, "PUZZLE_DELETED");
    expect(await libraryIds(maker)).toEqual([second.puzzleId]);
    expect(await editions(maker, id)).toEqual([second, edition]);
    expect((await withdraw(maker, id, 1)).status).toBe(200);

    await purgeTrash(h.db, new Date(h.clock.now + 31 * DAY));
    expect(await h.row("studio_puzzles", "puzzle_id", id)).toBeUndefined();
    expect(await editions(maker, id)).toHaveLength(2);
    expect((await startRoom(maker, second.puzzleId)).status).toBe(201);
    expect((await withdraw(maker, id, 2)).status).toBe(200);
    expect(await library(maker)).toEqual([]);
    await expectError(await send(maker, id, 2), 404, "STUDIO_PUZZLE_NOT_FOUND");
    // A device that still has it saves it again under its id, and the count goes on.
    await h.create(maker, finished("CATS"), id);
    expect((await publish(maker, id, 1)).edition).toMatchObject({
      number: 3,
      puzzleId: edition.puzzleId,
    });
  });
});

describe("who may ask", () => {
  it("asks for the feature for a puzzle's first edition and no other", async () => {
    const maker = await h.maker();
    const { id } = await h.create(maker, finished("CATS"));
    const app = h.makeApp({ featureFlags: createNoopFeatureFlags() });
    const press = (method: string, tail: string, body?: object) =>
      h.call(maker, method, `/puzzles/${id}/editions${tail}`, {
        app,
        body,
        headers: { "idempotency-key": randomUUID() },
      });
    const first = await press("POST", "", { revision: 1 });
    expect(first.status).toBe(404);
    expect(await first.text()).toBe("404 Not Found");
    await publish(maker, id, 1);
    await h.save(maker, id, 1, finished("COTS"));
    expect((await press("POST", "", { revision: 2 })).status).toBe(201);
    expect((await press("GET", "")).status).toBe(200);
    expect((await press("POST", "/2/withdraw")).status).toBe(200);
  });

  it("INV-S10: another maker's editions are answered as ones that do not exist", async () => {
    const maker = await h.maker();
    const other = await h.maker();
    const { id, edition } = await published(maker, finished("CATS"));
    for (const at of [id, randomUUID()]) {
      const list = await h.call(other, "GET", `/puzzles/${at}/editions`);
      await expectError(list, 404, "STUDIO_PUZZLE_NOT_FOUND");
      await expectError(
        await send(other, at, 1),
        404,
        "STUDIO_PUZZLE_NOT_FOUND",
      );
      await expectError(await withdraw(other, at, 1), 404, "EDITION_NOT_FOUND");
    }
    expect(await editions(maker, id)).toEqual([edition]);
  });

  it("lets a maker publish 20 times an hour", async () => {
    const maker = await h.maker();
    const { id } = await published(maker, finished("CATS"));
    // Requests that are refused count too.
    const rest = await Promise.all(
      Array.from({ length: 20 }, () => send(maker, id, "one")),
    );
    const statuses = rest.map((res) => res.status).sort();
    expect(statuses).toEqual([...Array<number>(19).fill(400), 429]);
    h.clock.now += 60 * MINUTE;
    expect((await send(maker, id, 1)).status).toBe(200);
  });
});

describe("deleting the account", () => {
  it("clears the byline of what was published, and its editions; rooms and uploads stay", async () => {
    const maker = await h.maker();
    const friend = await h.maker();
    const { id, edition } = await published(maker, finished("CATS"));
    await correct(maker, id, 1, finished("COTS"));
    await upload(maker, "DOGS");
    const room = await json<{ gameId: string; inviteCode: string }>(
      await startRoom(maker, (await editions(maker, id))[0]!.puzzleId),
    );
    await h.request(friend, "POST", `/games/${room.gameId}/join`, {
      code: room.inviteCode,
    });
    const theirs = await published(friend, finished("CATS"));

    const gone = await h.request(maker, "DELETE", "/account");
    expect(gone.status).toBe(200);
    expect(await h.row("studio_editions", "owner_id", maker.id)).toBe(
      undefined,
    );
    const { rows } = await h.admin.query<{
      title: string;
      author: string | null;
    }>("select title, author from puzzles where created_by = $1", [maker.id]);
    expect(rows.map((r) => [r.title, r.author]).sort()).toEqual([
      ["Small", null],
      ["Small", null],
      ["Uploaded", "Someone"],
    ]);
    const seen = await h.request(friend, "GET", `/games/${room.gameId}`);
    expect(seen.status).toBe(200);
    expect(theirs.edition.puzzleId).not.toBe(edition.puzzleId);
    expect(await library(friend)).toMatchObject([{ author: "Ada" }]);
  });
});
