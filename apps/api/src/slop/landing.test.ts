// A finished puzzle turns into a game (PROTOCOL.md section 12e, "The turn into a game"), and every race
// around that moment (design/slop/ARCHITECTURE.md section 3). Where the order decides, it is held to one:
// `inOrder` starts each act while the waiting room is locked, and then lets go.
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import type { GameView } from "../games/routes";
import type { SlopWait } from "@crossy/protocol";
import { landFinished } from "./landing";
import {
  BOOT_TIMEOUT_MS,
  errorOf,
  finished,
  MASK,
  MINUTE,
  solutionOf,
  startHarness,
  TITLE,
  tokenOf,
  WORDS,
} from "./testing";
import type { Harness, Person } from "./testing";

let h: Harness;
let mara: Person;
let ivo: Person;
beforeAll(async () => {
  h = await startHarness();
}, BOOT_TIMEOUT_MS);
afterAll(() => h.stop(), 60_000);
beforeEach(async () => {
  await h.admin.query("delete from slop_rooms");
  h.events.length = 0;
  await h.maker.beat();
  mara = await h.person("Mara");
  ivo = await h.person("Ivo", []);
});

const land = (): Promise<number> => landFinished(h.deps, new Date(h.clock.now));

/** Mara's waiting room with Ivo in it. */
async function together(more: object = {}): Promise<SlopWait> {
  const wait = await h.ask(mara, more);
  h.wait(1_000);
  expect((await h.join(ivo, wait)).status).toBe(200);
  h.wait(1_000);
  return wait;
}
/** The same, with its game on. */
async function played(document = finished()) {
  const wait = await together();
  await h.maker.finish(wait.ask.askId, document);
  const { gameId } = await h.look(mara, wait.waitingRoomId);
  return { wait, gameId: gameId! };
}
/** In the order they were seated, which no two people share: colours and succession go by it. */
const seats = async (gameId: string) => {
  const rows = await h.rows<{ user_id: string; role: string; joined_at: Date }>(
    "select user_id, role, joined_at from memberships where game_id = $1 order by joined_at",
    [gameId],
  );
  expect(new Set(rows.map((r) => r.joined_at.getTime())).size).toBe(
    rows.length,
  );
  return rows.map(({ user_id, role }) => ({ user_id, role }));
};
const games = () =>
  h.rows<{ game_id: string }>(
    "select g.game_id from games g join puzzles p using (puzzle_id) where p.created_by = $1",
    [mara.id],
  );
const stop = (wait: SlopWait) => () =>
  h.ok<SlopWait>(mara, "DELETE", `/slop/rooms/${wait.waitingRoomId}/ask`);
const look = (who: Person, wait: SlopWait) => () =>
  h.look(who, wait.waitingRoomId);

describe("the turn into a game", () => {
  it("the puzzle is in the asker's library, they host it, and everyone is seated in the order they came", async () => {
    const wait = await h.ask(mara);
    const guest = await h.person("Guest", "guest");
    const zoe = await h.person("Zoe", []);
    for (const who of [zoe, guest, ivo]) {
      h.wait(1_000);
      expect((await h.join(who, wait)).status).toBe(200);
    }
    h.events.length = 0;
    const document = finished();
    await h.maker.finish(wait.ask.askId, document);
    h.wait(57_000);
    const seen = await h.look(ivo, wait.waitingRoomId);
    expect(seen).toMatchObject({
      gameId: expect.any(String),
      ask: { state: "ready", title: TITLE, mask: MASK },
    });
    expect(await seats(seen.gameId!)).toEqual([
      { user_id: mara.id, role: "host" },
      { user_id: zoe.id, role: "solver" },
      { user_id: guest.id, role: "spectator" },
      { user_id: ivo.id, role: "solver" },
    ]);
    const [puzzle] = await h.rows(
      `select p.puzzle_id, title, author, made_by, p.created_by, source, retired_at,
              g.puzzle_snapshot -> 'solution' as solution
         from puzzles p join games g using (puzzle_id) where game_id = $1`,
      [seen.gameId],
    );
    expect(puzzle).toEqual({
      puzzle_id: expect.any(String),
      title: TITLE,
      author: "Slop, for Mara",
      made_by: "slop",
      created_by: mara.id,
      source: { kind: "slop" },
      retired_at: null,
      solution: solutionOf(document),
    });
    expect(
      await h.rows(
        "select ended_how, puzzle_id from slop_asks where ask_id = $1",
        [wait.ask.askId],
      ),
    ).toEqual([{ ended_how: "landed", puzzle_id: puzzle!["puzzle_id"] }]);
    expect(h.events).toEqual([
      {
        distinctId: mara.id,
        event: "slop_ended",
        properties: {
          askId: wait.ask.askId,
          size: 9,
          level: "easy",
          how: "landed",
          seconds: 60,
        },
      },
      {
        distinctId: mara.id,
        event: "room_created",
        properties: { roomId: seen.gameId, puzzleId: puzzle!["puzzle_id"] },
      },
    ]);
  });

  it("lands by itself when everybody has gone, and a failure is copied", async () => {
    const wait = await h.ask(mara);
    const zoe = await h.person("Zoe");
    const other = await h.ask(zoe);
    expect(await land()).toBe(0);
    await h.maker.finish(wait.ask.askId);
    await h.maker.fail(other.ask.askId, "noCrossword");
    expect(await land()).toBe(2);
    expect(await land()).toBe(0);
    expect(await games()).toHaveLength(1);
    const { games: list } = await h.ok<{ games: { createdBy: string }[] }>(
      mara,
      "GET",
      "/games",
    );
    expect(list.map((g) => g.createdBy)).toEqual([mara.id]);
    expect(
      await h.rows("select ended_how from slop_asks where ask_id = $1", [
        other.ask.askId,
      ]),
    ).toEqual([{ ended_how: "failed" }]);
    expect((await h.look(zoe, other.waitingRoomId)).ask).toMatchObject({
      state: "failed",
      why: "noCrossword",
    });
  });

  it("landing twice at once, from every side: one game", async () => {
    const wait = await together();
    await h.maker.finish(wait.ask.askId);
    const [one, two] = await h.inOrder<[SlopWait, SlopWait, number]>(
      wait.waitingRoomId,
      [look(mara, wait), look(ivo, wait), land],
    );
    expect(one.gameId).not.toBeNull();
    expect(two.gameId).toBe(one.gameId);
    expect(await games()).toEqual([{ game_id: one.gameId }]);
    expect(h.events.filter((e) => e.event === "room_created")).toHaveLength(1);
    expect(h.events.filter((e) => e.event === "slop_ended")).toHaveLength(1);

    const more = await h.ask(await h.person("Zoe"));
    await h.maker.finish(more.ask.askId);
    await Promise.all(Array.from({ length: 6 }, land));
    expect(h.events.filter((e) => e.event === "room_created")).toHaveLength(2);
  });

  it("all of it is written or none: a seat that fails leaves no puzzle, no game and an ask still running", async () => {
    const wait = await together();
    await h.maker.finish(wait.ask.askId);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await h.admin.query(
      `alter table memberships add constraint no_seat check (user_id <> '${ivo.id}') not valid`,
    );
    try {
      expect(await land()).toBe(0);
      expect(
        (await h.call(mara, "GET", `/slop/rooms/${wait.waitingRoomId}`)).status,
      ).toBe(500);
      expect(
        await h.rows("select 1 from puzzles where created_by = $1", [mara.id]),
      ).toEqual([]);
      expect(
        await h.rows("select 1 from slop_asks where ended_at is null"),
      ).toHaveLength(1);
    } finally {
      await h.admin.query("alter table memberships drop constraint no_seat");
      vi.restoreAllMocks();
    }
    expect(await land()).toBe(1);
    expect(await games()).toHaveLength(1);
  });

  it("a puzzle that is none fails, and is not tried forever", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const unaccepted = finished();
    Object.values(unaccepted.answers)[0]!.clues[0]!.accepted = false;
    for (const document of [{}, [], { schemaVersion: 99 }, unaccepted]) {
      const who = await h.person("Zoe");
      const wait = await h.ask(who);
      await h.maker.finish(wait.ask.askId, document);
      const seen = await h.look(who, wait.waitingRoomId);
      expect(seen.gameId).toBeNull();
      expect(seen.ask).toMatchObject({
        state: "failed",
        why: "unfinished",
        title: null,
      });
      expect(await land()).toBe(0);
    }
    vi.restoreAllMocks();
  });
});

describe("an ask that no maker finishes", () => {
  const TEN_MINUTES = 10 * MINUTE;
  const how = async (wait: SlopWait) => {
    const [row] = await h.rows<{ ended_how: string | null }>(
      "select ended_how from slop_asks where ask_id = $1",
      [wait.ask.askId],
    );
    return row!.ended_how;
  };
  /** A maker took it up, and holds it for `ms` from now. */
  const held = (wait: SlopWait, ms: number): Promise<void> =>
    h.maker.save(wait.ask.askId, {
      state: "grid",
      checked: true,
      title: TITLE,
      leased_until: new Date(h.clock.now + ms).toISOString(),
    });

  it("ten minutes after it was asked it has failed for whoever looks, and the person may ask again", async () => {
    const wait = await h.ask(mara);
    h.wait(TEN_MINUTES - 1);
    expect((await h.join(ivo, wait)).status).toBe(200);
    expect((await h.look(ivo, wait.waitingRoomId)).ask.state).toBe("queued");
    h.wait(1);
    expect((await h.look(ivo, wait.waitingRoomId)).ask).toMatchObject({
      state: "failed",
      why: "unfinished",
      title: null,
    });
    expect(await how(wait)).toBe("failed");
    await h.maker.beat();
    const next = await h.ok<SlopWait>(
      mara,
      "POST",
      `/slop/rooms/${wait.waitingRoomId}/asks`,
      { words: WORDS, size: 9, level: "easy" },
    );
    expect(next.ask.state).toBe("queued");
  });

  it("the person who asks again finds it over, with nobody having looked", async () => {
    const wait = await h.ask(mara);
    await held(wait, 20_000);
    h.wait(TEN_MINUTES);
    await h.maker.beat();
    const next = await h.ask(mara, { words: "shrimp law" });
    expect(next.waitingRoomId).not.toBe(wait.waitingRoomId);
    expect(await how(wait)).toBe("failed");
  });

  it("the sweep ends one taken up and dropped, one given back and one nobody took, and no other", async () => {
    const asks: Record<string, SlopWait> = {};
    for (const name of ["dropped", "back", "never", "held"])
      asks[name] = await h.ask(await h.person(name));
    h.wait(TEN_MINUTES - 60_000);
    await h.maker.beat();
    asks["young"] = await h.ask(await h.person("young"));
    await held(asks["dropped"]!, 20_000);
    await h.maker.save(asks["back"]!.ask.askId, { leased_until: null });
    expect(await land()).toBe(0);
    h.wait(60_000);
    await held(asks["held"]!, 1);
    expect(await land()).toBe(3);
    expect(await land()).toBe(0);
    expect(
      Object.fromEntries(
        await Promise.all(
          Object.entries(asks).map(async ([name, w]) => [name, await how(w)]),
        ),
      ),
    ).toEqual({
      dropped: "failed",
      back: "failed",
      never: "failed",
      held: null,
      young: null,
    });
  });

  it("a puzzle that was finished in time is still a game, however late anyone looks", async () => {
    const wait = await h.ask(mara);
    await h.maker.finish(wait.ask.askId);
    h.wait(TEN_MINUTES * 6);
    expect((await h.look(mara, wait.waitingRoomId)).gameId).not.toBeNull();
  });
});

describe("a stop as the puzzle finishes", () => {
  it("the stop first: stopped, and the puzzle is dropped", async () => {
    const wait = await together();
    await h.maker.finish(wait.ask.askId);
    const [stopped, seen] = await h.inOrder<[SlopWait, SlopWait]>(
      wait.waitingRoomId,
      [stop(wait), look(ivo, wait)],
    );
    for (const answer of [stopped, seen]) {
      expect(answer.gameId).toBeNull();
      expect(answer.ask).toMatchObject({ state: "stopped", mask: null });
    }
    expect(await land()).toBe(0);
    expect(await games()).toEqual([]);
  });

  it("the game first: the answer to the stop says where it is", async () => {
    const wait = await together();
    await h.maker.finish(wait.ask.askId);
    const [seen, stopped] = await h.inOrder<[SlopWait, SlopWait]>(
      wait.waitingRoomId,
      [look(ivo, wait), stop(wait)],
    );
    expect(seen.gameId).not.toBeNull();
    expect(stopped.gameId).toBe(seen.gameId);
    expect(stopped.ask.state).toBe("ready");
  });

  it("the maker failed as they stopped it: stopped", async () => {
    const wait = await h.ask(mara);
    await h.maker.fail(wait.ask.askId, "unfinished");
    expect((await stop(wait)()).ask.state).toBe("stopped");
    expect((await h.look(mara, wait.waitingRoomId)).ask.state).toBe("stopped");
  });

  it("another try after the game is there: nothing is asked, and the answer says where", async () => {
    const wait = await together();
    await h.maker.finish(wait.ask.askId);
    // Nobody has looked, so the ask itself is what finds it finished. Making is off, and it still says.
    await h.maker.beat(0);
    const answer = await h.ok<SlopWait>(
      mara,
      "POST",
      `/slop/rooms/${wait.waitingRoomId}/asks`,
      { words: "shrimp law", size: 9, level: "easy" },
      200,
    );
    expect(answer.gameId).not.toBeNull();
    expect(answer.ask.askId).toBe(wait.ask.askId);
    expect(await h.rows("select 1 from slop_asks")).toHaveLength(1);
  });
});

describe("a join around the game", () => {
  it("as the game is made, the join first: among the people seated", async () => {
    const wait = await together();
    const zoe = await h.person("Zoe", []);
    await h.maker.finish(wait.ask.askId);
    const [joined, seen] = await h.inOrder<[Response, SlopWait]>(
      wait.waitingRoomId,
      [() => h.join(zoe, wait), look(mara, wait)],
    );
    expect(await joined.json()).toEqual({ waitingRoomId: wait.waitingRoomId });
    expect((await seats(seen.gameId!)).map((s) => s.user_id)).toEqual([
      mara.id,
      ivo.id,
      zoe.id,
    ]);
  });

  it("as the game is made, the game first: a seat in it", async () => {
    const wait = await together();
    const zoe = await h.person("Zoe", []);
    await h.maker.finish(wait.ask.askId);
    const [seen, joined] = await h.inOrder<[SlopWait, Response]>(
      wait.waitingRoomId,
      [look(mara, wait), () => h.join(zoe, wait)],
    );
    expect(await joined.json()).toEqual({ gameId: seen.gameId });
    expect((await seats(seen.gameId!)).map((s) => s.user_id)).toEqual([
      mara.id,
      ivo.id,
      zoe.id,
    ]);
  });

  it("as it is solved: in time before the session has written it, and no seat after (INV-6)", async () => {
    const { wait, gameId } = await played();
    const zoe = await h.person("Zoe", []);
    const sam = await h.person("Sam", []);
    expect(await (await h.join(zoe, wait)).json()).toEqual({ gameId });
    h.wait(MINUTE_MS);
    // The session's write and Sam's press at one moment. Whichever he read, he has a seat only if it was
    // not over when he read it.
    const holder = await h.admin.connect();
    await holder.query("begin");
    await holder.query(
      "select 1 from slop_rooms where room_id = $1 for update",
      [wait.waitingRoomId],
    );
    const pressed = h.join(sam, wait);
    await h.solve(gameId);
    await holder.query("commit");
    holder.release();
    const [{ puzzle_id: puzzleId }] = (await h.rows(
      "select puzzle_id from games where game_id = $1",
      [gameId],
    )) as [{ puzzle_id: string }];
    expect(await errorOf(await pressed)).toEqual({
      status: 409,
      error: "SLOP_OVER",
      how: "solved",
      puzzleId,
    });
    expect((await seats(gameId)).map((s) => s.user_id)).not.toContain(sam.id);

    // Who had a seat goes back. For anyone else there is a room of their own to start.
    expect(await (await h.join(ivo, wait)).json()).toEqual({ gameId });
    await h.ok(sam, "POST", "/games", { puzzleId }, 201);
    expect(await h.ok(null, "GET", `/slop/link/${tokenOf(wait)}`)).toEqual({
      state: "solved",
      host: "Mara",
      people: ["Mara", "Ivo", "Zoe"],
      title: TITLE,
      words: WORDS,
      wordsPrivate: false,
    });
  });
  const MINUTE_MS = 60_000;

  it("a game closed unsolved, and somebody its host removed", async () => {
    const { wait, gameId } = await played();
    const zoe = await h.person("Zoe", []);
    await h.ok(mara, "DELETE", `/games/${gameId}/members/${ivo.id}`);
    expect(await errorOf(await h.join(ivo, wait))).toEqual({
      status: 403,
      error: "DENIED",
    });
    await h.close(gameId);
    expect(await errorOf(await h.join(zoe, wait))).toEqual({
      status: 409,
      error: "SLOP_OVER",
      how: "closed",
    });
    expect(
      await h.ok(null, "GET", `/slop/link/${tokenOf(wait)}`),
    ).toMatchObject({ state: "closed", people: [], title: TITLE });
  });

  it("a guest with only the link can wait, and is seated as a guest", async () => {
    const wait = await h.ask(mara);
    const guest = await h.person("Guest", "guest");
    h.wait(1_000);
    expect(await (await h.join(guest, wait)).json()).toEqual({
      waitingRoomId: wait.waitingRoomId,
    });
    await h.maker.settled(wait.ask.askId);
    await h.ok(guest, "PATCH", `/slop/rooms/${wait.waitingRoomId}/me`, {
      start: 3,
    });
    const seen = await h.look(guest, wait.waitingRoomId);
    expect(seen.people.at(-1)).toMatchObject({ userId: guest.id, start: 3 });
    await h.maker.finish(wait.ask.askId);
    const { gameId } = await h.look(guest, wait.waitingRoomId);
    expect(await seats(gameId!)).toContainEqual({
      user_id: guest.id,
      role: "spectator",
    });
    await h.ok(guest, "GET", `/games/${gameId}`);

    const late = await h.person("Late", "guest");
    expect(await (await h.join(late, wait)).json()).toEqual({ gameId });
    expect(await seats(gameId!)).toContainEqual({
      user_id: late.id,
      role: "spectator",
    });
  });
});

describe("an account deleted in the middle", () => {
  const leave = (who: Person) => () => h.call(who, "DELETE", "/account");

  it("the ask stops, the words are erased and the waiting room closes", async () => {
    const wait = await together();
    await h.maker.settled(wait.ask.askId);
    expect((await leave(mara)()).status).toBe(200);
    await h.maker.finish(wait.ask.askId);
    expect(await land()).toBe(0);
    const [row] = await h.rows(
      "select words, ended_how, closed_at is not null as closed from slop_asks join slop_rooms using (room_id)",
    );
    expect(row).toEqual({ words: null, ended_how: "stopped", closed: true });
    const seen = await h.look(ivo, wait.waitingRoomId);
    expect(seen.ask).toMatchObject({ state: "stopped", words: null });
    expect(seen.people.map((p) => p.userId)).toEqual([ivo.id]);
    const zoe = await h.person("Zoe", []);
    for (const who of [zoe, ivo])
      expect(await errorOf(await h.join(who, wait))).toEqual({
        status: 409,
        error: "SLOP_OVER",
        how: "neverMade",
      });
    expect(
      await h.ok(null, "GET", `/slop/link/${tokenOf(wait)}`),
    ).toMatchObject({ state: "neverMade", host: null });
  });

  it("the deletion first as it lands: no game", async () => {
    const wait = await together();
    await h.maker.finish(wait.ask.askId);
    const [gone, seen] = await h.inOrder<[Response, SlopWait]>(
      wait.waitingRoomId,
      [leave(mara), look(ivo, wait)],
    );
    expect(gone.status).toBe(200);
    expect(seen.gameId).toBeNull();
    expect(await games()).toEqual([]);
  });

  it("the game first as they go: it is a game like any other of theirs, and has a host", async () => {
    const wait = await together();
    await h.maker.finish(wait.ask.askId);
    const [seen, gone] = await h.inOrder<[SlopWait, Response]>(
      wait.waitingRoomId,
      [look(ivo, wait), leave(mara)],
    );
    expect(await gone.json()).toMatchObject({ successions: 1, abandoned: [] });
    expect(await seats(seen.gameId!)).toEqual([
      { user_id: ivo.id, role: "host" },
    ]);
    const view = await h.ok<GameView>(ivo, "GET", `/games/${seen.gameId}`);
    expect(view).toMatchObject({
      puzzleAuthor: "Slop",
      puzzleTitle: TITLE,
      slop: { askedBy: null, words: null },
    });
  });

  it("a game of theirs alone, made as they go, is not left without a host", async () => {
    const wait = await h.ask(mara);
    await h.maker.finish(wait.ask.askId);
    const [, gone] = await h.inOrder<[number, Response]>(wait.waitingRoomId, [
      land,
      leave(mara),
    ]);
    const [game] = await games();
    expect(await gone.json()).toMatchObject({ abandoned: [game!.game_id] });
  });

  it("a friend who goes is not seated, and everyone else is", async () => {
    const wait = await together();
    await h.maker.finish(wait.ask.askId);
    const [, seen] = await h.inOrder<[Response, SlopWait]>(wait.waitingRoomId, [
      leave(ivo),
      look(mara, wait),
    ]);
    expect(await seats(seen.gameId!)).toEqual([
      { user_id: mara.id, role: "host" },
    ]);
  });
});

describe("slop on GET /games/{id}", () => {
  it("says who asked, for whom and what, by the rules for this reader", async () => {
    const { wait, gameId } = await played();
    const slop = async (who: Person, id = gameId) =>
      (await h.ok<GameView>(who, "GET", `/games/${id}`)).slop;
    const shown = {
      askId: wait.ask.askId,
      level: "easy",
      askedBy: { userId: mara.id, name: "Mara" },
      words: WORDS,
      wordsPrivate: false,
    };
    expect(await slop(ivo)).toEqual(shown);
    await h.ok(mara, "PATCH", `/slop/asks/${wait.ask.askId}`, {
      wordsPrivate: true,
    });
    const kept = { ...shown, wordsPrivate: true };
    expect(await slop(ivo)).toEqual({ ...kept, words: null });
    expect(await slop(mara)).toEqual(kept);

    // Another room of the same puzzle says the same.
    const zoe = await h.person("Zoe", []);
    const [row] = await h.rows<{ puzzle_id: string }>(
      "select puzzle_id from games where game_id = $1",
      [gameId],
    );
    const { gameId: hers } = await h.ok<{ gameId: string }>(
      zoe,
      "POST",
      "/games",
      { puzzleId: row!.puzzle_id },
    );
    expect(await slop(zoe, hers)).toEqual({ ...kept, words: null });
  });

  it("is null for a puzzle Slop did not make", async () => {
    const [row] = await h.rows<{ puzzle_id: string }>(
      `insert into puzzles (data) select data from puzzles limit 1 returning puzzle_id`,
    );
    const { gameId } = await h.ok<{ gameId: string }>(mara, "POST", "/games", {
      puzzleId: row!.puzzle_id,
    });
    const view = await h.ok<GameView>(mara, "GET", `/games/${gameId}`);
    expect(view.slop).toBeNull();
  });
});

describe("the label and the byline", () => {
  it("a publish of the same puzzle changes neither, and taking it back leaves it in the library", async () => {
    const maker = await h.person("Mara", ["slop", "slopmaking", "studio"]);
    const document = finished();
    const wait = await h.ask(maker);
    await h.maker.finish(wait.ask.askId, document);
    await h.look(maker, wait.waitingRoomId);
    const read = async () =>
      (
        await h.rows(
          `select puzzle_id, title, author, made_by, source ->> 'kind' as kind, retired_at
             from puzzles where created_by = $1`,
          [maker.id],
        )
      )[0];
    const before = await read();
    const id = crypto.randomUUID();
    const mine = {
      ...document,
      meta: { ...document.meta, title: "All my own work", byline: "Mara" },
    };
    const saved = await h.call(
      maker,
      "PUT",
      `/studio/puzzles/${id}`,
      { document: mine },
      { "if-none-match": "*" },
    );
    expect(saved.status).toBe(201);
    const published = await h.call(
      maker,
      "POST",
      `/studio/puzzles/${id}/editions`,
      { revision: 1 },
      { "idempotency-key": crypto.randomUUID() },
    );
    const { edition } = (await published.json()) as {
      edition: { puzzleId: string; number: number };
    };
    expect(edition.puzzleId).toBe(before!["puzzle_id"]);
    expect(await read()).toEqual({ ...before, title: "All my own work" });
    await h.ok(
      maker,
      "POST",
      `/studio/puzzles/${id}/editions/${edition.number}/withdraw`,
    );
    expect(await read()).toMatchObject({ made_by: "slop", retired_at: null });
    await h.call(maker, "DELETE", "/account");
    expect(await read()).toMatchObject({ made_by: "slop", author: "Slop" });
  });

  it("a puzzle the asker has already is played as it is", async () => {
    const { gameId } = await played();
    const again = await h.ask(mara);
    await h.maker.finish(again.ask.askId);
    const seen = await h.look(mara, again.waitingRoomId);
    expect(seen.gameId).not.toBeNull();
    expect(seen.gameId).not.toBe(gameId);
    expect(
      await h.rows("select 1 from puzzles where created_by = $1", [mara.id]),
    ).toHaveLength(1);
  });
});
