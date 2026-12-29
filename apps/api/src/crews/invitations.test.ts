// Invitations: what a person is shown, what Join does, and what someone who was asked and never came may
// see (PROTOCOL.md section 12d). The rules are vectors/crews/state.json; these are the same rules over a
// real Postgres, with the races of design/crews/ARCHITECTURE.md section 3.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readInvitations } from "@crossy/protocol";
import type { Crew, CrewGames, CrewPage, Invitations } from "@crossy/protocol";
import {
  BOOT_TIMEOUT_MS,
  DAY,
  FACE,
  MINUTE,
  SECRETS,
  startHarness,
} from "./testing";
import type { Harness, Person } from "./testing";
import { ENDED_KEPT_MS, tidyCrews } from "./upkeep";

let h: Harness;
beforeAll(async () => {
  h = await startHarness();
}, BOOT_TIMEOUT_MS);
afterAll(() => h?.stop(), 60_000);

const EMPTY: Invitations = { waiting: [], passed: [], ended: [], notices: [] };
const error = async (res: Response): Promise<unknown> => ({
  status: res.status,
  ...((await res.json()) as object),
  message: undefined,
});
const join = (who: Person, id: string) =>
  h.call(who, "POST", `/invitations/${id}/join`);
const mark = (who: Person, id: string, what: string) =>
  h.ok(who, "PATCH", `/invitations/${id}`, { mark: what }, 204);
/** The one thing waiting for a person. */
async function waitingFor(who: Person) {
  const { waiting } = await h.invitations(who);
  expect(waiting).toHaveLength(1);
  return waiting[0]!;
}
const hasSeat = async (gameId: string, who: Person): Promise<boolean> =>
  (
    await h.rows(
      "select 1 from memberships where game_id = $1 and user_id = $2",
      [gameId, who.id],
    )
  ).length > 0;
const isIn = async (crewId: string, who: Person): Promise<boolean> =>
  (await h.call(who, "GET", `/crews/${crewId}`)).status === 200;

describe("GET /invitations", () => {
  it("lists a puzzle with its face, who asked, and who of the crew is there", async () => {
    const [maya, theo, stranger] = await h.people("Maya", "Theo", "Stranger");
    const { crewId } = await h.crew(maya!, theo!);
    await h.ok(maya!, "PATCH", `/crews/${crewId}`, { name: "Sunday crew" });
    const { gameId } = await h.start(maya!, crewId);
    h.rooms.set(gameId, new Set([maya!.id, stranger!.id]));

    const res = await h.call(theo!, "GET", "/invitations");
    expect(res.headers.get("cache-control")).toBe("private, no-cache");
    const list = (await res.json()) as Invitations;
    const { crew } = await h.ok<CrewPage>(theo!, "GET", `/crews/${crewId}`);
    expect(list).toEqual({
      ...EMPTY,
      waiting: [
        {
          invitationId: expect.any(String) as string,
          kind: "puzzle",
          askedAt: expect.any(String) as string,
          toast: true,
          fromGameId: null,
          askedBy: { userId: maya!.id, name: "Maya", inCrew: true },
          crew: { crewId, name: "Sunday crew", people: crew.people },
          game: { gameId, ...FACE, here: [maya!.id], filled: null },
          wait: null,
        },
      ],
    });
    expect(readInvitations(list)).toEqual(list);
    h.rooms.set(gameId, null);
    expect((await waitingFor(theo!)).game!.here).toBeNull();
    // Nobody else has any of it.
    expect(await h.invitations(maya!)).toEqual(EMPTY);
    expect(await h.invitations(stranger!)).toEqual(EMPTY);
  });

  it("is 304 to the tag it last gave, until something changes", async () => {
    const [maya, theo] = await h.people("Maya", "Theo");
    const { crewId } = await h.crew(maya!, theo!);
    const ask = (tag?: string) =>
      h.call(
        theo!,
        "GET",
        "/invitations",
        undefined,
        tag === undefined ? {} : { "if-none-match": tag },
      );
    const tag = (await ask()).headers.get("etag")!;
    expect(tag).toMatch(/^"[\w-]+"$/);
    for (const sent of [tag, `W/${tag}`, `"other", ${tag}`]) {
      const res = await ask(sent);
      expect(res.status).toBe(304);
      expect(await res.text()).toBe("");
      expect(res.headers.get("etag")).toBe(tag);
    }
    await h.start(maya!, crewId);
    const next = await ask(tag);
    expect(next.status).toBe(200);
    expect(next.headers.get("etag")).not.toBe(tag);
  });

  it("is for full accounts, and writes nothing", async () => {
    const guest = await h.person("Guest", "guest");
    expect((await h.call(guest, "GET", "/invitations")).status).toBe(403);
    expect((await h.call(null, "GET", "/invitations")).status).toBe(401);
  });

  it("INV-6: never holds an invite code, a letter or a clue, whatever is on it", async () => {
    const [maya, theo, june] = await h.people("Maya", "Theo", "June");
    const { crewId } = await h.crew(maya!, theo!, june!);
    const games = [];
    for (let i = 0; i < 4; i += 1) games.push(await h.start(maya!, crewId));
    const { waiting } = await h.invitations(theo!);
    await mark(theo!, waiting[0]!.invitationId, "passed");
    await h.solve(games[0]!.gameId);
    await h.close(games[1]!.gameId);
    // A question of another crew's, with a room of its own behind it.
    const { crew, gameId } = await h.asked(june!, [theo!]);

    const text = await (await h.call(theo!, "GET", "/invitations")).text();
    const list = JSON.parse(text) as Invitations;
    expect(list.waiting.map((w) => w.kind)).toEqual(["crew", "puzzle"]);
    expect(list.waiting[0]).toMatchObject({
      crew: { crewId: crew.crewId },
      fromGameId: gameId,
      game: null,
    });
    expect(list.passed).toHaveLength(1);
    expect(list.ended.map((e) => e.how).sort()).toEqual(["closed", "solved"]);
    const codes = await h.rows("select invite_code as code from games");
    expect(codes.length).toBeGreaterThanOrEqual(6);
    for (const secret of [...SECRETS, ...codes.map((row) => String(row.code))])
      expect(text).not.toContain(secret);
    expect(text).not.toMatch(/code|clue|solution|letter|answer|cell/i);
  });

  it("says how a puzzle they missed went, once, and who closed one", async () => {
    const [maya, theo, june, stranger] = await h.people(
      "Maya",
      "Theo",
      "June",
      "Stranger",
    );
    const { crewId } = await h.crew(maya!, theo!, june!);
    const solved = await h.start(maya!, crewId);
    for (const who of [june!, stranger!]) await h.seat(solved.gameId, who);
    h.wait(MINUTE);
    await h.solve(solved.gameId);
    const closed = await h.start(maya!, crewId);
    await h.close(closed.gameId);

    const { ended } = await h.invitations(theo!);
    expect(ended).toMatchObject([
      { how: "closed", closedBy: maya!.id, game: { gameId: closed.gameId } },
      {
        how: "solved",
        solve: { seconds: 60, others: 1 },
        // Who is in a room that is over is not said.
        game: { gameId: solved.gameId, here: null },
      },
    ]);
    const [, missed] = ended;
    const by = missed!.how === "solved" ? missed!.solve.by : [];
    expect([...by].sort()).toEqual([maya!.id, june!.id].sort());
    for (const row of ended) await mark(theo!, row.invitationId, "told");
    expect(await h.invitations(theo!)).toEqual(EMPTY);
  });

  it("does not name a host who is not one of the crew, or an asker whose account is gone", async () => {
    const [maya, theo] = await h.people("Maya", "Theo");
    const { crewId } = await h.crew(maya!, theo!);
    const { gameId } = await h.start(maya!, crewId);
    await h.ok(maya!, "DELETE", `/crews/${crewId}/me`);
    expect((await waitingFor(theo!)).askedBy).toEqual({
      userId: maya!.id,
      name: "Maya",
      inCrew: false,
    });
    await h.close(gameId);
    expect((await h.invitations(theo!)).ended[0]).toMatchObject({
      how: "closed",
      closedBy: null,
    });

    const [ada, omar] = await h.people("Ada", "Omar");
    await h.asked(ada!, [omar!]);
    await h.ok(ada!, "DELETE", "/account");
    // She was the only one in it, so the crew has gone, and nobody's name is on the question.
    expect((await h.invitations(omar!)).ended).toMatchObject([
      { kind: "crew", how: "crewGone", askedBy: null, crew: { people: [] } },
    ]);
  });

  it("keeps the newest twenty they said not now to", async () => {
    const [maya, theo] = await h.people("Maya", "Theo");
    const { crewId } = await h.crew(maya!, theo!);
    for (let i = 0; i < 22; i += 1) {
      const { gameId } = await h.start(maya!, crewId);
      await mark(theo!, (await waitingFor(theo!)).invitationId, "passed");
      // Twenty a day for a crew, ten an hour for a person, and three in a row before it goes quiet.
      h.wait(DAY);
      await h.rows(
        "update crew_members set quiet_at = null, counting_from = $2 where crew_id = $1",
        [crewId, new Date(h.clock.now)],
      );
      expect(gameId).toBeTruthy();
    }
    const { passed } = await h.invitations(theo!);
    expect(passed).toHaveLength(20);
    const times = passed.map((row) => Date.parse(row.askedAt));
    expect(times).toEqual([...times].sort((a, b) => b - a));
    expect(passed[0]!.keptUntil).toBeNull();
  });
});

describe("one start is one card", () => {
  it("shows the puzzle and not the question, then the question at the finish", async () => {
    const [maya, theo] = await h.people("Maya", "Theo");
    const { crew, gameId: finished } = await h.asked(maya!, [theo!]);
    expect(await waitingFor(theo!)).toMatchObject({
      kind: "crew",
      fromGameId: finished,
    });
    const { gameId } = await h.start(maya!, crew.crewId);
    const card = await waitingFor(theo!);
    expect(card).toMatchObject({ kind: "puzzle", fromGameId: finished });

    const res = await join(theo!, card.invitationId);
    expect(await res.json()).toEqual({ gameId, role: "solver" });
    // Joining the puzzle is not joining the crew, and nothing lights up over the board.
    expect(await isIn(crew.crewId, theo!)).toBe(false);
    expect(await h.invitations(theo!)).toEqual(EMPTY);
    h.wait(MINUTE);
    await h.solve(gameId);
    const question = await waitingFor(theo!);
    // The finish it now belongs to is this one, so the screen he is looking at can show it.
    expect(question).toMatchObject({ kind: "crew", fromGameId: gameId });
    expect(await (await join(theo!, question.invitationId)).json()).toEqual({
      crewId: crew.crewId,
    });
    expect(h.events.at(-1)).toEqual({
      distinctId: theo!.id,
      event: "crew_joined",
      properties: { crewId: crew.crewId, by: "asked" },
    });
    expect(await h.invitations(theo!)).toEqual(EMPTY);
  });

  it("holds the question while they are in a crew's puzzle that nobody asked them to", async () => {
    const [maya, theo] = await h.people("Maya", "Theo");
    const { crew } = await h.asked(maya!, [theo!]);
    const first = await h.start(maya!, crew.crewId);
    await h.solve(first.gameId);
    // One question is one puzzle, so this one asks nobody. They come in with the room's code.
    const second = await h.start(maya!, crew.crewId);
    await mark(
      theo!,
      (await h.invitations(theo!)).ended[0]!.invitationId,
      "told",
    );
    expect((await waitingFor(theo!)).kind).toBe("crew");
    await h.ok(theo!, "POST", "/games/join", { code: second.inviteCode });
    expect(await h.invitations(theo!)).toEqual(EMPTY);
    await h.close(second.gameId);
    expect((await waitingFor(theo!)).kind).toBe("crew");
  });

  it("takes Not now to the puzzle for both, and Undo brings both back", async () => {
    const [maya, theo] = await h.people("Maya", "Theo");
    const { crew } = await h.asked(maya!, [theo!]);
    const { gameId } = await h.start(maya!, crew.crewId);
    const card = await waitingFor(theo!);
    const both = () =>
      h.rows(
        `select count(*) filter (where passed_at is not null)::int as passed
           from crew_invitations where user_id = $1`,
        [theo!.id],
      );
    await mark(theo!, card.invitationId, "passed");
    expect(await both()).toEqual([{ passed: 2 }]);
    const list = await h.invitations(theo!);
    expect(list.waiting).toEqual([]);
    expect(list.passed.map((row) => row.kind)).toEqual(["puzzle"]);
    await mark(theo!, card.invitationId, "waiting");
    expect(await both()).toEqual([{ passed: 0 }]);

    // Join on a puzzle they had said not now to brings the question back at the finish.
    await mark(theo!, card.invitationId, "passed");
    expect((await join(theo!, card.invitationId)).status).toBe(200);
    expect(await both()).toEqual([{ passed: 0 }]);
    await h.solve(gameId);
    expect((await waitingFor(theo!)).kind).toBe("crew");
  });

  it("holds back a second question from the same person for thirty days, from any crew", async () => {
    const [maya, theo] = await h.people("Maya", "Theo");
    const first = await h.asked(maya!, [theo!]);
    const other = await h.person("Other");
    const second = await h.asked(maya!, [theo!, other]);
    expect((await waitingFor(theo!)).crew.crewId).toBe(first.crew.crewId);
    // Whoever asked sees the chair kept, and is not told.
    const { crew } = await h.ok<CrewPage>(
      maya!,
      "GET",
      `/crews/${second.crew.crewId}`,
    );
    expect(crew.people.find((p) => p.userId === theo!.id)!.asked).toBe(true);
    h.wait(30 * DAY);
    const { waiting } = await h.invitations(theo!);
    expect(waiting.map((row) => row.crew.crewId)).toEqual([
      second.crew.crewId,
      first.crew.crewId,
    ]);
  });
});

describe("marks", () => {
  it("puts a toast aside on every device, which is not an answer", async () => {
    const [maya, theo] = await h.people("Maya", "Theo");
    const { crewId } = await h.crew(maya!, theo!);
    await h.start(maya!, crewId);
    const { invitationId } = await waitingFor(theo!);
    await mark(theo!, invitationId, "aside");
    expect(await waitingFor(theo!)).toMatchObject({
      invitationId,
      toast: false,
    });
  });

  it("changes nothing when the mark no longer means anything", async () => {
    const [maya, theo] = await h.people("Maya", "Theo");
    const { crewId } = await h.crew(maya!, theo!);
    const { gameId } = await h.start(maya!, crewId);
    const { invitationId } = await waitingFor(theo!);
    const stored = () =>
      h.rows("select * from crew_invitations where invitation_id = $1", [
        invitationId,
      ]);
    const before = await stored();
    for (const what of ["told", "waiting"])
      await mark(theo!, invitationId, what);
    expect(await stored()).toEqual(before);
    await join(theo!, invitationId);
    const joined = await stored();
    await h.solve(gameId);
    for (const what of ["passed", "waiting", "aside", "told"])
      await mark(theo!, invitationId, what);
    expect(await stored()).toEqual(joined);
  });

  it("keeps a question for thirty days after Not now, and its chair for good", async () => {
    const [maya, theo] = await h.people("Maya", "Theo");
    const { crew } = await h.asked(maya!, [theo!]);
    const { invitationId } = await waitingFor(theo!);
    await mark(theo!, invitationId, "passed");
    const until = new Date(h.clock.now + 30 * DAY).toISOString();
    expect((await h.invitations(theo!)).passed).toMatchObject([
      { invitationId, keptUntil: until },
    ]);
    h.wait(30 * DAY);
    expect(await h.invitations(theo!)).toEqual(EMPTY);
    await tidyCrews(h.db, new Date(h.clock.now));
    // The chair is still theirs, and Join still sits them in it.
    expect((await join(theo!, invitationId)).status).toBe(200);
    expect(await isIn(crew.crewId, theo!)).toBe(true);
  });

  it("lets the hourly job put away what has nothing left to say, and nothing that has", async () => {
    const [maya, theo] = await h.people("Maya", "Theo");
    const { crewId } = await h.crew(maya!, theo!);
    const passed = await h.start(maya!, crewId);
    await mark(theo!, (await waitingFor(theo!)).invitationId, "passed");
    const missed = await h.start(maya!, crewId);
    const on = await h.start(maya!, crewId);
    await mark(
      theo!,
      (await h.invitations(theo!)).waiting[0]!.invitationId,
      "passed",
    );
    for (const { gameId } of [passed, missed]) await h.solve(gameId);
    const before = await h.invitations(theo!);
    await tidyCrews(h.db, new Date(h.clock.now));
    expect(await h.invitations(theo!)).toEqual(before);
    expect(
      await h.rows(
        `select game_id from crew_invitations
          where user_id = $1 and game_id is not null and told_at is null order by asked_at`,
        [theo!.id],
      ),
    ).toEqual([{ game_id: missed.gameId }, { game_id: on.gameId }]);
  });

  it("answers for nobody's invitation but the caller's own", async () => {
    const [maya, theo] = await h.people("Maya", "Theo");
    const { crewId } = await h.crew(maya!, theo!);
    await h.start(maya!, crewId);
    const { invitationId } = await waitingFor(theo!);
    const none = { status: 404, error: "INVITATION_NOT_FOUND" };
    for (const [who, id] of [
      [maya!, invitationId],
      [theo!, randomUUID()],
      [theo!, "nonsense"],
    ] as const) {
      expect(await error(await join(who, id))).toEqual(none);
      expect(
        await error(
          await h.call(who, "PATCH", `/invitations/${id}`, { mark: "passed" }),
        ),
      ).toEqual(none);
    }
    const path = `/invitations/${invitationId}`;
    for (const body of [{}, { mark: "seen" }])
      expect((await h.call(theo!, "PATCH", path, body)).status).toBe(400);
  });
});

describe("what ends an invitation without a word", () => {
  it("is leaving, being removed, and a question being taken back with its puzzle", async () => {
    const [maya, theo, june, omar] = await h.people(
      "Maya",
      "Theo",
      "June",
      "Omar",
    );
    const { crewId } = await h.crew(maya!, theo!, june!);
    await h.start(maya!, crewId);
    const theirs = await waitingFor(theo!);
    await h.ok(theo!, "DELETE", `/crews/${crewId}/me`);
    expect(await h.invitations(theo!)).toEqual(EMPTY);
    expect(await error(await join(theo!, theirs.invitationId))).toEqual({
      status: 409,
      error: "INVITATION_ENDED",
      how: "withdrawn",
    });

    await h.ok(maya!, "DELETE", `/crews/${crewId}/people/${june!.id}`);
    expect(await h.invitations(june!)).toEqual({
      ...EMPTY,
      // Once, by the crew's name and nobody's.
      notices: [{ kind: "removed", crew: { crewId, name: null } }],
    });
    await h.ok(june!, "PATCH", `/crews/${crewId}/me`, { seen: "removed" });
    expect(await h.invitations(june!)).toEqual(EMPTY);

    const { crew } = await h.asked(maya!, [omar!]);
    const { gameId } = await h.start(maya!, crew.crewId);
    const card = await waitingFor(omar!);
    await h.ok(maya!, "DELETE", `/crews/${crew.crewId}/people/${omar!.id}`);
    expect(await h.invitations(omar!)).toEqual(EMPTY);
    expect((await join(omar!, card.invitationId)).status).toBe(409);
    expect(await hasSeat(gameId, omar!)).toBe(false);
  });

  it("says once that a crew has gone, by the question and not by its puzzle", async () => {
    const [maya, theo] = await h.people("Maya", "Theo");
    const { crew } = await h.asked(maya!, [theo!]);
    const question = await waitingFor(theo!);
    await h.start(maya!, crew.crewId);
    const puzzle = await waitingFor(theo!);
    await h.ok(maya!, "DELETE", `/crews/${crew.crewId}/me`);
    const list = await h.invitations(theo!);
    expect(list.waiting).toEqual([]);
    expect(list.ended).toMatchObject([
      { invitationId: question.invitationId, kind: "crew", how: "crewGone" },
    ]);
    for (const { invitationId } of [question, puzzle])
      expect(await error(await join(theo!, invitationId))).toEqual({
        status: 409,
        error: "INVITATION_ENDED",
        how: "crewGone",
      });
    await mark(theo!, question.invitationId, "told");
    expect(await h.invitations(theo!)).toEqual(EMPTY);
    // The crew goes in thirty days, and its invitations with it.
    h.wait(ENDED_KEPT_MS + 1);
    await tidyCrews(h.db, new Date(h.clock.now));
    expect(await error(await join(theo!, question.invitationId))).toEqual({
      status: 404,
      error: "INVITATION_NOT_FOUND",
    });
  });
});

describe("INV-6: what a person asked and never in the room may see (the table in PROTOCOL.md section 12d)", () => {
  const theirs: Record<string, { who: Person; list: string; page: string }> =
    {};
  let maya: Person;
  let stranger: Person;
  let crew: Crew;
  let on: { gameId: string; inviteCode: string };
  let solved: { gameId: string; inviteCode: string };
  const ROOM = ["", "/analysis", "/keystrokes", "/picks"];
  const read = async (who: Person, path: string): Promise<string> => {
    const res = await h.call(who, "GET", path);
    return `${res.status} ${await res.text()}`;
  };

  beforeAll(async () => {
    const [m, asked, joined, missed, s] = await h.people(
      "Maya",
      "Asked",
      "Joined",
      "Missed",
      "Stranger",
    );
    maya = m!;
    stranger = s!;
    crew = await h.crew(maya, asked!, joined!, missed!);
    solved = await h.start(maya, crew.crewId);
    const card = await waitingFor(joined!);
    await h.ok(joined!, "POST", `/invitations/${card.invitationId}/join`);
    await h.seat(solved.gameId, stranger);
    h.wait(MINUTE);
    await h.rows(
      `insert into cell_events (game_id, seq, cell, user_id, value, at)
       values ($1, 1, 0, $2, 'ZQX', $3)`,
      [solved.gameId, joined!.id, new Date(h.clock.now)],
    );
    await h.solve(solved.gameId);
    on = await h.start(maya, crew.crewId);
    h.rooms.set(on.gameId, new Set([maya.id, stranger.id]));
    h.rooms.set(solved.gameId, new Set([maya.id, stranger.id]));
    for (const [column, who] of [
      ["asked, puzzle on", asked!],
      ["joined while it was on", joined!],
      ["asked, never in it, puzzle solved", missed!],
    ] as const)
      theirs[column] = {
        who,
        list: await read(who, "/invitations"),
        page: await read(who, `/crews/${crew.crewId}`),
      };
  });

  const invitation = (column: string, gameId: string) => {
    const list = JSON.parse(theirs[column]!.list.slice(4)) as Invitations;
    return [...list.waiting, ...list.passed, ...list.ended].find(
      (row) => row.game?.gameId === gameId,
    );
  };
  const solvedGame = (column: string) =>
    (JSON.parse(theirs[column]!.page.slice(4)) as CrewGames).games.find(
      (game) => game.gameId === solved.gameId,
    )!;
  const ASKED = "asked, puzzle on";
  const JOINED = "joined while it was on";
  const MISSED = "asked, never in it, puzzle solved";

  it.each([ASKED, JOINED, MISSED])(
    "title, size and pattern of black squares: yes, %s",
    (column) => {
      if (column === JOINED) expect(solvedGame(column)).toMatchObject(FACE);
      else
        expect(
          invitation(column, column === ASKED ? on.gameId : solved.gameId)!
            .game,
        ).toMatchObject(FACE);
    },
  );

  it("who started it, and which of the crew are in the room now: yes, asked, puzzle on", () => {
    const row = invitation(ASKED, on.gameId)!;
    expect(row.askedBy!.userId).toBe(maya.id);
    // One of the crew by id, and nobody else in the room mentioned.
    expect(row.game!.here).toEqual([maya.id]);
    expect(theirs[ASKED]!.list).not.toContain(stranger.id);
  });

  it("who started it, and which of the crew are in the room now: yes, joined while it was on", async () => {
    const view = await h.ok<{ createdBy: string }>(
      theirs[JOINED]!.who,
      "GET",
      `/games/${solved.gameId}`,
    );
    expect(view.createdBy).toBe(maya.id);
  });

  it("who started it, and not who is in the room now: asked, never in it, puzzle solved", () => {
    const row = invitation(MISSED, solved.gameId)!;
    expect(row.askedBy!.userId).toBe(maya.id);
    expect(row.game!.here).toBeNull();
  });

  it("which of the crew solved it, how many others, how long it took: nothing to say yet, asked, puzzle on", () => {
    expect(invitation(ASKED, on.gameId)).not.toHaveProperty("solve");
  });

  it.each([JOINED, MISSED])(
    "which of the crew solved it, how many others, how long it took: yes, %s",
    (column) => {
      const { by, others, seconds } = solvedGame(column);
      expect([...by].sort()).toEqual([maya.id, theirs[JOINED]!.who.id].sort());
      expect({ others, seconds }).toEqual({ others: 1, seconds: 60 });
      if (column === MISSED)
        expect(invitation(column, solved.gameId)).toMatchObject({
          how: "solved",
          solve: { by, others, seconds },
        });
      expect(theirs[column]!.page).not.toContain(stranger.id);
    },
  );

  /** Everything the server will tell somebody about a room they are not in. */
  const everything = async (column: string, gameId: string) => {
    const { who, list, page } = theirs[column]!;
    const rooms = await Promise.all(
      ROOM.map((path) => read(who, `/games/${gameId}${path}`)),
    );
    for (const answer of rooms)
      expect(answer).toMatch(/^403 .*NOT_PARTICIPANT/);
    return [
      ...rooms,
      list,
      page,
      await read(who, "/games"),
      await read(who, `/crews/${crew.crewId}/games`),
    ].join("\n");
  };
  const NOT_THEIRS = [
    [ASKED, () => on],
    [MISSED, () => solved],
  ] as const;

  it.each(NOT_THEIRS)("clues: no, %s", async (column, room) => {
    const text = await everything(column, room().gameId);
    expect(text).not.toContain("secret clue");
    expect(text).not.toContain("clues");
  });

  it.each(NOT_THEIRS)(
    "any letter, on the live board or the finished one: no, %s",
    async (column, room) => {
      const text = await everything(column, room().gameId);
      expect(text).not.toMatch(/ZQX|JKV|solution|cells/);
      // Nor is there a membership, which is what the socket's handshake asks for (INV-8).
      expect(await hasSeat(room().gameId, theirs[column]!.who)).toBe(false);
    },
  );

  it.each(NOT_THEIRS)(
    "the analysis, the play log, the picks: no, %s",
    async (column, room) => {
      const text = await everything(column, room().gameId);
      expect(text).not.toMatch(/owners|momentum|rows":\[\[|pickerVersion/);
      const share = `/games/${room().gameId}/share`;
      expect((await h.call(theirs[column]!.who, "POST", share)).status).toBe(
        403,
      );
    },
  );

  it.each(NOT_THEIRS)(
    "the room's invite code: no, %s",
    async (column, room) => {
      const text = await everything(column, room().gameId);
      expect(text).not.toContain(room().inviteCode);
      expect(text).not.toContain('"inviteCode":"' + on.inviteCode);
    },
  );

  it("clues, letters, the analysis and the invite code: yes, joined while it was on", async () => {
    const { who } = theirs[JOINED]!;
    const view = await read(who, `/games/${solved.gameId}`);
    expect(view).toContain("secret clue");
    expect(view).toContain(solved.inviteCode);
    expect(await read(who, `/games/${solved.gameId}/analysis`)).toMatch(/^200/);
    // The seat the session's handshake asks for, taken before the end, so the play log is theirs too.
    expect(await hasSeat(solved.gameId, who)).toBe(true);
    expect(await read(who, `/games/${solved.gameId}/keystrokes`)).toMatch(
      /^200.*ZQX/,
    );
  });

  it("makes no seat in a room that is over, by either door", async () => {
    const { who } = theirs[MISSED]!;
    const { invitationId } = invitation(MISSED, solved.gameId)!;
    expect(await error(await join(who, invitationId))).toEqual({
      status: 409,
      error: "INVITATION_ENDED",
      how: "solved",
    });
    const path = `/crews/${crew.crewId}/games/${solved.gameId}/join`;
    expect(await error(await h.call(who, "POST", path))).toEqual({
      status: 409,
      error: "GAME_ENDED",
      how: "solved",
    });
    expect(await hasSeat(solved.gameId, who)).toBe(false);
  });
});

describe("the races (design/crews/ARCHITECTURE.md section 3)", () => {
  it("INV-6: join as the puzzle finishes makes a seat or an answer, never both", async () => {
    const [maya, theo] = await h.people("Maya", "Theo");
    const { crewId } = await h.crew(maya!, theo!);
    for (let i = 0; i < 8; i += 1) {
      const { gameId } = await h.start(maya!, crewId);
      const { invitationId } = await waitingFor(theo!);
      const [res] = await Promise.all([
        join(theo!, invitationId),
        h.solve(gameId),
      ]);
      expect([200, 409]).toContain(res.status);
      expect(await hasSeat(gameId, theo!)).toBe(res.status === 200);
      if (res.status === 409) await mark(theo!, invitationId, "told");
    }
  });

  it("join as the person is removed: in the room and out of the crew, or neither", async () => {
    for (let i = 0; i < 5; i += 1) {
      const [maya, theo] = await h.people("Maya", "Theo");
      const { crewId } = await h.crew(maya!, theo!);
      const { gameId } = await h.start(maya!, crewId);
      const { invitationId } = await waitingFor(theo!);
      const [res, removed] = await Promise.all([
        join(theo!, invitationId),
        h.call(maya!, "DELETE", `/crews/${crewId}/people/${theo!.id}`),
      ]);
      expect(removed.status).toBe(204);
      expect(await isIn(crewId, theo!)).toBe(false);
      expect(await hasSeat(gameId, theo!)).toBe(res.status === 200);
      if (res.status !== 200)
        expect(await error(res)).toMatchObject({ how: "withdrawn" });
    }
  });

  it("join pressed twice, or on two devices, answers the same", async () => {
    const [maya, theo, june] = await h.people("Maya", "Theo", "June");
    const { crewId } = await h.crew(maya!, theo!);
    const { gameId } = await h.start(maya!, crewId);
    const { invitationId } = await waitingFor(theo!);
    const both = await Promise.all([
      join(theo!, invitationId),
      join(theo!, invitationId),
    ]);
    for (const res of [...both, await join(theo!, invitationId)])
      expect(await res.json()).toEqual({ gameId, role: "solver" });
    // Even once it is solved: they are in it.
    await h.solve(gameId);
    expect((await join(theo!, invitationId)).status).toBe(200);

    const asking = await h.asked(maya!, [june!]);
    const question = await waitingFor(june!);
    const before = h.events.length;
    const answers = await Promise.all([
      join(june!, question.invitationId),
      join(june!, question.invitationId),
    ]);
    for (const res of answers)
      expect(await res.json()).toEqual({ crewId: asking.crew.crewId });
    expect(h.events.slice(before)).toHaveLength(1);
  });

  it("join as the last person leaves: in a crew that lives, or told that it has gone", async () => {
    for (let i = 0; i < 5; i += 1) {
      const [maya, theo] = await h.people("Maya", "Theo");
      const { crew } = await h.asked(maya!, [theo!]);
      const { invitationId } = await waitingFor(theo!);
      const [res] = await Promise.all([
        join(theo!, invitationId),
        h.call(maya!, "DELETE", `/crews/${crew.crewId}/me`),
      ]);
      expect(await isIn(crew.crewId, theo!)).toBe(res.status === 200);
      if (res.status !== 200)
        expect(await error(res)).toMatchObject({ how: "crewGone" });
    }
  });

  it("the room's host removed them from the room: refused as with a code, and no longer listed", async () => {
    const [maya, theo] = await h.people("Maya", "Theo");
    const { crewId } = await h.crew(maya!, theo!);
    const { gameId } = await h.start(maya!, crewId);
    const { invitationId } = await waitingFor(theo!);
    // The host can remove only somebody with a seat, so this is a removal before any Join of theirs.
    await h.rows(
      "insert into game_denylist (game_id, user_id) values ($1, $2)",
      [gameId, theo!.id],
    );
    expect(await h.invitations(theo!)).toEqual(EMPTY);
    const denied = { status: 403, error: "DENIED" };
    expect(await error(await join(theo!, invitationId))).toEqual(denied);
    expect(
      await error(
        await h.call(theo!, "POST", `/crews/${crewId}/games/${gameId}/join`),
      ),
    ).toEqual(denied);
  });

  it("Not now just after the solve stands, and nothing more is said", async () => {
    const [maya, theo] = await h.people("Maya", "Theo");
    const { crewId } = await h.crew(maya!, theo!);
    const { gameId } = await h.start(maya!, crewId);
    const { invitationId } = await waitingFor(theo!);
    await h.solve(gameId);
    await mark(theo!, invitationId, "passed");
    expect(await h.invitations(theo!)).toEqual(EMPTY);
  });

  it("gives the last chair to the person it was kept for, though others press the link", async () => {
    const [maya, theo, june, late] = await h.people(
      "Maya",
      "Theo",
      "June",
      "Late",
    );
    const { crew, token } = await h.asked(maya!, [theo!, june!]);
    const others = await h.people(
      ...Array.from({ length: 9 }, (_, i) => `Extra ${i}`),
    );
    for (const who of others) await h.ok(who, "POST", "/crews/join", { token });
    const question = await waitingFor(theo!);
    const [link, asked] = await Promise.all([
      h.call(late!, "POST", "/crews/join", { token }),
      join(theo!, question.invitationId),
    ]);
    expect([link.status, asked.status]).toEqual([422, 200]);
    expect(await isIn(crew.crewId, theo!)).toBe(true);
  });
});

describe("coming into the crew's puzzle without an invitation", () => {
  const come = (who: Person, crewId: string, gameId: string) =>
    h.call(who, "POST", `/crews/${crewId}/games/${gameId}/join`);

  it("is for anyone in the crew while it is on, and starts their invitations again", async () => {
    const [maya, theo, june] = await h.people("Maya", "Theo", "June");
    const { crewId, token } = await h.crew(maya!, theo!);
    await h.rows(
      "update crew_members set quiet_at = now() where user_id = $1",
      [theo!.id],
    );
    const { gameId } = await h.start(maya!, crewId);
    expect((await h.invitations(theo!)).waiting).toEqual([]);
    for (let i = 0; i < 2; i += 1)
      expect(await (await come(theo!, crewId, gameId)).json()).toEqual({
        gameId,
        role: "solver",
      });
    const { crew } = await h.ok<CrewPage>(theo!, "GET", `/crews/${crewId}`);
    expect(crew.you.invitations).toBe("on");
    expect(crew.on[0]).toMatchObject({ gameId, inRoom: true });

    // New to the crew since it started.
    await h.ok(june!, "POST", "/crews/join", { token });
    expect((await come(june!, crewId, gameId)).status).toBe(200);
  });

  it("refuses a game that is not this crew's, one that is closed, and somebody not in the crew", async () => {
    const [maya, theo, june] = await h.people("Maya", "Theo", "June");
    const { crew } = await h.asked(maya!, [june!]);
    const { crewId } = crew;
    const { gameId } = await h.start(maya!, crewId);
    const elsewhere = await h.room([theo!], "on");
    for (const id of [elsewhere, randomUUID(), "nonsense"])
      expect(await error(await come(maya!, crewId, id))).toEqual({
        status: 404,
        error: "GAME_NOT_FOUND",
      });
    for (const who of [theo!, june!])
      expect(await error(await come(who, crewId, gameId))).toEqual({
        status: 404,
        error: "CREW_NOT_FOUND",
      });
    const { token } = await h.asked(maya!, [theo!]);
    await h.ok(theo!, "POST", "/crews/join", { token });
    const other = (await h.ok<{ crews: Crew[] }>(theo!, "GET", "/crews"))
      .crews[0]!;
    const closed = await h.start(maya!, other.crewId);
    await h.close(closed.gameId);
    expect(await error(await come(theo!, other.crewId, closed.gameId))).toEqual(
      {
        status: 409,
        error: "GAME_ENDED",
        how: "closed",
      },
    );
  });

  it("shares one budget with the other ways of joining", async () => {
    const [maya] = await h.people("Maya");
    const id = randomUUID();
    const doors = [
      () => h.call(maya!, "POST", "/crews/join", { token: "x" }),
      () => come(maya!, id, id),
      () => join(maya!, id),
    ];
    for (let i = 0; i < 30; i += 1)
      expect((await doors[i % 3]!()).status).toBe(404);
    for (const door of doors) expect((await door()).status).toBe(429);
  });
});

describe("the crew on a room (GET /games, GET /games/{id})", () => {
  it("is there for a member who is in the crew, and says nothing to one who is not", async () => {
    const [maya, theo, june, stranger] = await h.people(
      "Maya",
      "Theo",
      "June",
      "Stranger",
    );
    const { crew: made } = await h.asked(maya!, [theo!, june!]);
    const { crewId } = made;
    await h.ok(maya!, "PATCH", `/crews/${crewId}`, { name: "Sunday crew" });
    const { gameId, inviteCode } = await h.start(maya!, crewId);
    for (const who of [theo!, stranger!])
      await h.ok(who, "POST", "/games/join", { code: inviteCode });
    const crewOn = async (who: Person) => {
      const { games } = await h.ok<{
        games: { gameId: string; crew: unknown }[];
      }>(who, "GET", "/games");
      const view = await h.ok<{ crew: unknown }>(
        who,
        "GET",
        `/games/${gameId}`,
      );
      return [games.find((g) => g.gameId === gameId)!.crew, view.crew];
    };
    const { crew } = await h.ok<CrewPage>(maya!, "GET", `/crews/${crewId}`);
    expect(await crewOn(maya!)).toEqual([
      { crewId, name: "Sunday crew" },
      {
        crewId,
        name: "Sunday crew",
        people: crew.people,
        // Maya started it.
        canRemovePuzzle: true,
      },
    ]);
    // Theo has been asked and has not answered. The stranger is not told that there is a crew.
    for (const who of [theo!, stranger!])
      expect(await crewOn(who)).toEqual([null, null]);
    const plain = await h.room([maya!], "on");
    const view = await h.ok<{ crew: unknown }>(maya!, "GET", `/games/${plain}`);
    expect(view.crew).toBeNull();
  });
});
