// A crew asked when the puzzle is asked for (PROTOCOL.md section 12d, "A puzzle being made"): one
// invitation from the wait to the game, who learns what, and every race around the landing. The rules
// themselves are vectors/crews; here they meet the database, over the routes.
import { randomUUID } from "node:crypto";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import type {
  Crew,
  CrewPage,
  InvitationToSend,
  Invitations,
  SlopWait,
  WaitingInvitation,
} from "@crossy/protocol";
import { createInvitationNotifier } from "../crews/notifying";
import type { InvitationNotifier } from "../crews/push";
import type { GameView } from "../games/routes";
import { landFinished } from "./landing";
import {
  answersOf,
  BOOT_TIMEOUT_MS,
  DAY,
  errorOf,
  finished,
  HOUR,
  MINUTE,
  startHarness,
  TITLE,
  tokenOf,
  WORDS,
} from "./testing";
import type { Harness, Person } from "./testing";
import { tidySlop } from "./upkeep";

let h: Harness;
let notifier: InvitationNotifier;
let sent: InvitationToSend[] = [];
let mara: Person;
let ivo: Person;
let zoe: Person;
let crewId: string;

beforeAll(async () => {
  h = await startHarness(({ db, clock }) => {
    notifier = createInvitationNotifier({
      db,
      push: {
        send(invitation, devices) {
          sent.push(invitation);
          return Promise.resolve({ sent: devices.length, failed: 0, dead: [] });
        },
      },
      now: () => new Date(clock.now),
      questionWaitMs: DAY,
    });
    return { invitationNotifier: notifier };
  });
}, BOOT_TIMEOUT_MS);
afterAll(() => h?.stop(), 60_000);
beforeEach(async () => {
  await h.admin.query("delete from slop_rooms");
  // The money is everybody's together, and so is not carried from one test to the next.
  await h.admin.query("delete from slop_calls");
  h.events.length = 0;
  sent = [];
  await h.maker.beat();
  mara = await maker("Mara");
  ivo = await h.person("Ivo", []);
  zoe = await h.person("Zoe", []);
  crewId = await crewOf(mara, ivo, zoe);
});

const maker = (name: string): Promise<Person> =>
  h.person(name, ["slop", "slopmaking", "slopunlimited", "crews"]);
/** A crew of these people, all of them in it. */
async function crewOf(first: Person, ...others: Person[]): Promise<string> {
  const { crew } = await h.ok<{ crew: Crew }>(first, "POST", "/crews", {
    name: "Sunday crew",
  });
  const { link } = await page(first, crew.crewId);
  const token = link.slice(link.lastIndexOf("/") + 1);
  for (const other of others) {
    h.wait(1_000);
    await h.ok(other, "POST", "/crews/join", { token });
  }
  h.wait(1_000);
  return crew.crewId;
}
/** Somebody asked into the crew who has not answered. Their question, as making a crew writes it. */
async function question(who: Person, by = mara, slot = 9): Promise<string> {
  const [row] = await h.rows<{ invitation_id: string }>(
    `insert into crew_invitations (crew_id, user_id, asked_by, slot, asked_at)
     values ($1, $2, $3, $4, $5) returning invitation_id`,
    [crewId, who.id, by.id, slot, new Date(h.clock.now)],
  );
  h.wait(1_000);
  return row!.invitation_id;
}
const page = (who: Person, id = crewId): Promise<CrewPage> =>
  h.ok(who, "GET", `/crews/${id}`);
const list = (who: Person): Promise<Invitations> =>
  h.ok(who, "GET", "/invitations");
const first = async (who: Person): Promise<WaitingInvitation> =>
  (await list(who)).waiting[0]!;
const askCrew = async (more: object = {}, who = mara): Promise<SlopWait> => {
  const wait = await h.ask(who, { crewId, ...more });
  h.wait(1_000);
  return wait;
};
const joinInvitation = (who: Person, id: string): Promise<Response> =>
  h.call(who, "POST", `/invitations/${id}/join`);
const joinOnPage = (who: Person, roomId: string): Promise<Response> =>
  h.call(who, "POST", `/crews/${crewId}/slop/${roomId}/join`);
const mark = (who: Person, id: string, what: string): Promise<null> =>
  h.ok(who, "PATCH", `/invitations/${id}`, { mark: what }, 204);
const land = (): Promise<number> => landFinished(h.deps, new Date(h.clock.now));
const stop = (wait: SlopWait) => () =>
  h.ok<SlopWait>(mara, "DELETE", `/slop/rooms/${wait.waitingRoomId}/ask`);
const look = (who: Person, wait: SlopWait) => () =>
  h.look(who, wait.waitingRoomId);
const again = (wait: SlopWait, more: object = {}): Promise<SlopWait> =>
  h.ok(mara, "POST", `/slop/rooms/${wait.waitingRoomId}/asks`, {
    words: "shrimp law",
    size: 9,
    level: "hard",
    ...more,
  });
const waits = () =>
  h.rows<{ user_id: string }>(
    "select * from crew_waits where crew_id = $1 order by user_id",
    [crewId],
  );
const landed = async (wait: SlopWait): Promise<string> => {
  await h.maker.finish(wait.ask.askId);
  const { gameId } = await h.look(mara, wait.waitingRoomId);
  h.wait(1_000);
  return gameId!;
};
const seated = async (gameId: string): Promise<string[]> =>
  (
    await h.rows<{ user_id: string }>(
      "select user_id from memberships where game_id = $1 order by joined_at",
      [gameId],
    )
  ).map((row) => row.user_id);
const switchOf = async (who: Person): Promise<Record<string, unknown>> =>
  (
    await h.rows(
      "select muted_at, quiet_at, counting_from from crew_members where crew_id = $1 and user_id = $2",
      [crewId, who.id],
    )
  )[0]!;

describe("asking with a crew", () => {
  it("asks everyone else at once, with who is making a puzzle and not what about", async () => {
    const wait = await askCrew();
    expect(wait.crew).toMatchObject({ crewId, name: "Sunday crew" });
    expect(wait.crew!.people).toHaveLength(3);
    expect((await list(mara)).waiting).toEqual([]);
    for (const who of [ivo, zoe]) {
      const { waiting, passed, ended } = await list(who);
      expect([passed, ended]).toEqual([[], []]);
      expect(waiting).toEqual([
        {
          invitationId: expect.any(String),
          kind: "wait",
          askedAt: expect.any(String),
          toast: true,
          fromGameId: null,
          askedBy: { userId: mara.id, name: "Mara", inCrew: true },
          crew: expect.objectContaining({ crewId, name: "Sunday crew" }),
          game: null,
          wait: {
            waitingRoomId: wait.waitingRoomId,
            size: 9,
            level: "easy",
            words: null,
            here: [mara.id],
          },
        },
      ]);
    }
  });

  it("says the words once they are read and passed, and nothing else the maker knows (INV-6)", async () => {
    const wait = await askCrew();
    const words = async () => {
      const one = await first(ivo);
      return [one.wait!.words, (await page(ivo)).crew.making[0]!.words];
    };
    const { askId } = wait.ask;
    await h.maker.save(askId, { state: "words", checked: false });
    expect(await words()).toEqual([null, null]);
    const document = finished();
    await h.maker.settled(askId, { document });
    expect(await words()).toEqual([WORDS, WORDS]);
    const everything = JSON.stringify([await list(ivo), await page(ivo)]);
    for (const secret of [TITLE, "Goals, for a bird", ...answersOf(document)])
      expect(everything).not.toContain(secret);
    await h.maker.settled(askId, { names_someone: true });
    expect(await words()).toEqual([null, null]);
  });

  it("kept words are the asker's alone, before and after the game, and an ETag moves with them", async () => {
    const wait = await askCrew({ wordsPrivate: true });
    await h.maker.settled(wait.ask.askId);
    const making = async (who: Person) => (await page(who)).crew.making[0];
    expect((await first(ivo)).wait!.words).toBeNull();
    expect((await making(ivo))!.words).toBeNull();
    expect((await making(mara))!.words).toBe(WORDS);

    const tag = async () =>
      (await h.call(ivo, "GET", "/invitations")).headers.get("etag");
    const keep = (wordsPrivate: boolean) =>
      h.ok(mara, "PATCH", `/slop/asks/${wait.ask.askId}`, { wordsPrivate });
    const kept = await tag();
    expect(await tag()).toBe(kept);
    await keep(false);
    expect(await tag()).not.toBe(kept);
    expect((await first(ivo)).wait!.words).toBe(WORDS);
    await keep(true);
    expect(await tag()).toBe(kept);

    const gameId = await landed(wait);
    const on = async (who: Person) => (await page(who)).crew.on[0]!.slop;
    const slop = {
      askId: wait.ask.askId,
      level: "easy",
      askedBy: { userId: mara.id, name: "Mara" },
      wordsPrivate: true,
    };
    expect(await on(ivo)).toEqual({ ...slop, words: null });
    expect(await on(mara)).toEqual({ ...slop, words: WORDS });
    await h.solve(gameId);
    expect((await page(ivo)).games[0]!.slop).toEqual({ ...slop, words: null });
    await keep(false);
    expect((await page(ivo)).games[0]!.slop).toMatchObject({ words: WORDS });
  });

  it("is for someone in the crew, said before anything about their allowance", async () => {
    const sam = await h.person("Sam", ["slop", "slopmaking"]);
    await h.maker.beat(0);
    for (const id of [crewId, randomUUID(), "no id"])
      expect(
        await errorOf(
          await h.call(sam, "POST", "/slop/rooms", {
            words: WORDS,
            size: 9,
            level: "easy",
            crewId: id,
          }),
        ),
      ).toEqual({ status: 404, error: "CREW_NOT_FOUND" });
    expect(await h.rows("select 1 from slop_rooms")).toEqual([]);
  });

  it("refused, it writes nobody an invitation, sends nobody quiet and does not spend the hour", async () => {
    // Three have gone by, so the next one sends Ivo quiet.
    for (let i = 0; i < 3; i += 1) {
      const wait = await askCrew();
      const gameId = await landed(wait);
      await h.solve(gameId);
      h.wait(2 * DAY);
      await h.maker.beat();
    }
    const body = { words: WORDS, size: 9, level: "easy", crewId };
    const refused = async (error: string) => {
      for (let i = 0; i < 4; i += 1)
        expect(
          await errorOf(await h.call(mara, "POST", "/slop/rooms", body)),
        ).toMatchObject({ error });
      expect((await switchOf(ivo))["quiet_at"]).toBeNull();
      expect(await waits()).toEqual([]);
      // The route's own limit, ten in ten minutes, is not what is looked at here.
      h.wait(11 * MINUTE);
      await h.maker.beat();
    };
    await h.maker.beat(0);
    await refused("SLOP_CLOSED");
    const other = await h.ask(await maker("Rich"));
    await h.maker.call(other.ask.askId, 9.9);
    await refused("SLOP_CLOSED");
    await h.admin.query("delete from slop_calls");
    await h.admin.query(
      `insert into plan_uses (user_id, name, used_at)
       select $1, 'slopPuzzles', $2 from generate_series(1, 50)`,
      [mara.id, new Date(h.clock.now)],
    );
    h.flags.turnOff("slopunlimited", mara.id);
    await refused("SLOP_DAY_FULL");
    h.flags.turnOn("slopunlimited", mara.id);

    // Twelve were refused within the hour, and there is still room in it for one.
    await askCrew();
    expect((await switchOf(ivo))["quiet_at"]).not.toBeNull();
    expect((await list(ivo)).waiting).toEqual([]);
  });

  it("pressed twice, or at once from two devices, is one waiting room and one invitation each", async () => {
    const body = { words: WORDS, size: 9, level: "easy", crewId };
    const both = await Promise.all(
      [0, 1].map(() => h.call(mara, "POST", "/slop/rooms", body)),
    );
    expect(both.map((res) => res.status).sort()).toEqual([200, 201]);
    const [one, two] = (await Promise.all(
      both.map((res) => res.json()),
    )) as SlopWait[];
    expect(two!.waitingRoomId).toBe(one!.waitingRoomId);
    expect(await waits()).toHaveLength(2);

    // The same words for another crew, or for none, are another ask.
    const other = await crewOf(mara);
    for (const more of [{ crewId: other }, { crewId: undefined }])
      expect(
        await errorOf(
          await h.call(mara, "POST", "/slop/rooms", { ...body, ...more }),
        ),
      ).toMatchObject({
        error: "SLOP_RUNNING",
        waitingRoomId: one!.waitingRoomId,
      });
  });

  it("a crew named with another try is ignored, and the waiting room's stays", async () => {
    const other = await crewOf(mara, ivo);
    const wait = await askCrew();
    await stop(wait)();
    const next = await again(wait, { crewId: other });
    expect(next.crew!.crewId).toBe(crewId);
    expect((await page(mara, other)).crew.making).toEqual([]);

    await stop(wait)();
    const alone = await h.ask(mara);
    await stop(alone)();
    expect((await again(alone, { crewId })).crew).toBeNull();
    expect(await waits()).toHaveLength(2);
  });
});

describe("the limits, with starting a puzzle", () => {
  it("ten an hour for a person, whichever way they start", async () => {
    const gameId = await landed(await askCrew());
    const [row] = await h.rows<{ puzzle_id: string }>(
      "select puzzle_id from games where game_id = $1",
      [gameId],
    );
    const start = () =>
      h.call(mara, "POST", "/games", { puzzleId: row!.puzzle_id, crewId });
    for (let i = 0; i < 8; i += 1) {
      h.wait(MINUTE + 1);
      expect((await start()).status).toBe(201);
    }
    await h.maker.beat();
    const last = await askCrew();
    await stop(last)();
    h.wait(MINUTE);
    await h.maker.beat();
    const body = { words: WORDS, size: 9, level: "easy", crewId };
    for (const res of [
      await h.call(mara, "POST", "/slop/rooms", body),
      await start(),
    ]) {
      expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(0);
      expect(await errorOf(res)).toEqual({
        status: 429,
        error: "RATE_LIMITED",
      });
    }
    expect((await waits()).length).toBe(2);
    h.wait(HOUR);
    await h.maker.beat();
    await askCrew();
  });

  it("twenty a day for a crew, and a waiting room and its game are one of them", async () => {
    const wait = await askCrew();
    await h.admin.query(
      `insert into slop_rooms (token, host_id, created_at, crew_id)
       select lpad(n::text, 22, 'x'), $1, $2, $3 from generate_series(1, 18) n`,
      [mara.id, new Date(h.clock.now), crewId],
    );
    await landed(wait);
    await stop(await askCrew())();
    const res = await h.call(mara, "POST", "/slop/rooms", {
      words: "goose hotel",
      size: 9,
      level: "easy",
      crewId,
    });
    expect(await errorOf(res)).toEqual({ status: 429, error: "RATE_LIMITED" });
    h.wait(DAY);
    await h.maker.beat();
    await askCrew();
  });
});

describe("one invitation, from the wait to the game", () => {
  it("keeps its id and what its person did, and the game is the crew's with its colours", async () => {
    const wait = await askCrew();
    const [ivos, zoes] = [await first(ivo), await first(zoe)];
    await mark(ivo, ivos.invitationId, "aside");
    await mark(zoe, zoes.invitationId, "passed");
    const gameId = await landed(wait);

    const after = await first(ivo);
    expect(after).toMatchObject({
      invitationId: ivos.invitationId,
      askedAt: ivos.askedAt,
      kind: "puzzle",
      toast: false,
      wait: null,
      game: { gameId, title: TITLE },
    });
    expect((await list(zoe)).passed).toMatchObject([
      { invitationId: zoes.invitationId, kind: "puzzle", keptUntil: null },
    ]);
    expect(await waits()).toEqual([]);

    const { crew } = await page(mara);
    const [game] = await h.rows(
      "select crew_id, crew_slots from games where game_id = $1",
      [gameId],
    );
    expect(game).toEqual({
      crew_id: crewId,
      crew_slots: Object.fromEntries(
        crew.people.map((p) => [p.userId, p.slot]),
      ),
    });
    expect(crew.making).toEqual([]);
    expect(crew.on.map((one) => one.gameId)).toEqual([gameId]);
    expect(
      (await h.ok<GameView>(mara, "GET", `/games/${gameId}`)).crew?.crewId,
    ).toBe(crewId);

    const joined = await joinInvitation(ivo, ivos.invitationId);
    expect(await joined.json()).toEqual({ gameId, role: "solver" });
    expect(h.events.map((e) => e.event)).toContain("crew_game_started");
  });

  it("the puzzle solved, it seats nobody who was not there (INV-6)", async () => {
    const wait = await askCrew();
    const { invitationId } = await first(ivo);
    const gameId = await landed(wait);
    await h.solve(gameId);
    expect(await errorOf(await joinInvitation(ivo, invitationId))).toEqual({
      status: 409,
      error: "INVITATION_ENDED",
      how: "solved",
    });
    expect(await errorOf(await joinOnPage(ivo, wait.waitingRoomId))).toEqual({
      status: 409,
      error: "GAME_ENDED",
      how: "solved",
    });
    expect(await errorOf(await h.join(ivo, wait))).toMatchObject({
      error: "SLOP_OVER",
      how: "solved",
    });
    expect(await seated(gameId)).toEqual([mara.id]);
    expect((await list(ivo)).ended).toMatchObject([
      { invitationId, kind: "puzzle", how: "solved" },
    ]);
  });

  it("a landing that fails leaves the invitation a wait, no game, and nothing moved", async () => {
    const wait = await askCrew();
    const { invitationId } = await first(ivo);
    await h.maker.finish(wait.ask.askId);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    // The last thing written of the invitations.
    await h.admin.query(
      `alter table crew_invitations add constraint no_landing check (user_id <> '${zoe.id}') not valid`,
    );
    try {
      expect(await land()).toBe(0);
      expect(await waits()).toHaveLength(2);
      expect(await first(ivo)).toMatchObject({ invitationId, kind: "wait" });
      expect(
        await h.rows("select 1 from games where crew_id = $1", [crewId]),
      ).toEqual([]);
    } finally {
      await h.admin.query(
        "alter table crew_invitations drop constraint no_landing",
      );
      vi.restoreAllMocks();
    }
    expect(await land()).toBe(1);
    expect(await first(ivo)).toMatchObject({ invitationId, kind: "puzzle" });
  });
});

describe("no puzzle, no word", () => {
  it("goes when the try ends, also before the API has copied it, and another try brings the same one back", async () => {
    const wait = await askCrew();
    const { invitationId } = await first(ivo);
    const isGone = async () => {
      expect(await list(ivo)).toMatchObject({
        waiting: [],
        passed: [],
        ended: [],
      });
      expect((await page(ivo)).crew.making).toEqual([]);
      expect(await errorOf(await joinInvitation(ivo, invitationId))).toEqual({
        status: 409,
        error: "INVITATION_ENDED",
        how: "neverMade",
      });
      expect(await errorOf(await joinOnPage(ivo, wait.waitingRoomId))).toEqual({
        status: 409,
        error: "SLOP_OVER",
        how: "neverMade",
      });
    };
    await h.maker.fail(wait.ask.askId, "refused");
    await isGone();
    await land();
    await isGone();

    const next = await again(wait);
    expect(await first(ivo)).toMatchObject({
      invitationId,
      kind: "wait",
      toast: true,
      wait: { waitingRoomId: wait.waitingRoomId, level: "hard" },
    });
    expect((await page(ivo)).crew.making).toHaveLength(1);
    await stop(wait)();
    await isGone();
    expect(next.waitingRoomId).toBe(wait.waitingRoomId);

    const third = await again(wait);
    // Finished and not landed yet is still being made.
    await h.maker.finish(third.ask.askId);
    expect(await first(ivo)).toMatchObject({ invitationId, kind: "wait" });
    await land();
    expect(await first(ivo)).toMatchObject({ invitationId, kind: "puzzle" });
  });

  it("has not gone by, so it is not one of the three that make a crew quiet", async () => {
    for (let i = 0; i < 4; i += 1) {
      const wait = await askCrew();
      await mark(ivo, (await first(ivo)).invitationId, "passed");
      await stop(wait)();
      h.wait(2 * DAY);
      await h.maker.beat();
    }
    expect((await switchOf(ivo))["quiet_at"]).toBeNull();
    // Three that were made have, and what was never made between them is passed over.
    for (let i = 0; i < 3; i += 1) {
      const gameId = await landed(await askCrew());
      await h.solve(gameId);
      await stop(await askCrew())();
      h.wait(2 * DAY);
      await h.maker.beat();
    }
    await askCrew();
    expect((await list(ivo)).waiting).toEqual([]);
    expect((await page(ivo)).crew.you.invitations).toBe("quiet");
  });

  it("a week on its waiting room is deleted, and it never comes back", async () => {
    const theo = await h.person("Theo", []);
    await question(theo);
    const wait = await askCrew();
    const { invitationId } = await first(theo);
    await stop(wait)();
    h.wait(8 * DAY);
    await tidySlop(h.db, new Date(h.clock.now));
    expect(await waits()).toHaveLength(3);
    expect(await errorOf(await joinInvitation(theo, invitationId))).toEqual({
      status: 409,
      error: "INVITATION_ENDED",
      how: "neverMade",
    });
    // Asked once, for one puzzle, and that was it.
    await h.maker.beat();
    await askCrew();
    expect((await list(theo)).waiting.map((one) => one.kind)).toEqual(["crew"]);
  });
});

describe("coming in", () => {
  it("by the invitation, by the crew's page and by the link: joined, and seated when it lands", async () => {
    const wait = await askCrew();
    const theo = await h.person("Theo", []);
    const theosQuestion = await question(theo);
    // Asked after, so the page and the link are the only doors.
    const ids = {
      ivo: (await first(ivo)).invitationId,
      zoe: (await first(zoe)).invitationId,
    };
    for (const id of [ids.zoe]) await mark(zoe, id, "passed");
    const before = (await switchOf(zoe))["counting_from"] as Date;

    const { waitingRoomId } = wait;
    const byInvitation = await joinInvitation(ivo, ids.ivo);
    expect(byInvitation.status).toBe(200);
    expect(await byInvitation.json()).toEqual({ waitingRoomId });
    expect(await (await joinInvitation(ivo, ids.ivo)).json()).toEqual({
      waitingRoomId,
    });
    h.wait(1_000);
    expect(await (await joinOnPage(zoe, waitingRoomId)).json()).toEqual({
      waitingRoomId,
    });
    expect(
      ((await switchOf(zoe))["counting_from"] as Date).getTime(),
    ).toBeGreaterThan(before.getTime());
    h.wait(1_000);
    expect(await (await h.join(theo, wait)).json()).toEqual({ waitingRoomId });

    const rows = await h.rows(
      "select joined_at is not null as joined, passed_at from crew_waits where crew_id = $1",
      [crewId],
    );
    expect(rows).toEqual(
      Array.from({ length: 2 }, () => ({ joined: true, passed_at: null })),
    );
    for (const who of [ivo, zoe, theo])
      expect(await list(who)).toMatchObject({ waiting: [], passed: [] });
    expect((await page(zoe)).crew.making).toMatchObject([
      { inRoom: true, askedBy: mara.id },
    ]);

    const gameId = await landed(wait);
    expect(await seated(gameId)).toEqual([mara.id, ivo.id, zoe.id, theo.id]);
    // The question comes at the finish and not over the board.
    expect((await list(theo)).waiting).toEqual([]);
    await h.solve(gameId);
    expect((await list(theo)).waiting).toMatchObject([
      { invitationId: theosQuestion, fromGameId: gameId },
    ]);
  });

  it("someone from outside by the link gets a seat, before and after, and no word of the crew", async () => {
    const wait = await askCrew();
    const [sam, guest] = [
      await h.person("Sam", []),
      await h.person("Guest", "guest"),
    ];
    for (const who of [sam, guest]) {
      expect((await h.join(who, wait)).status).toBe(200);
      const seen = await h.look(who, wait.waitingRoomId);
      expect(seen.crew).toBeNull();
      expect(JSON.stringify(seen)).not.toContain(crewId);
      expect(JSON.stringify(seen)).not.toContain("Sunday");
      h.wait(1_000);
    }
    const link = await h.ok(null, "GET", `/slop/link/${tokenOf(wait)}`);
    expect(JSON.stringify(link)).not.toContain("Sunday");
    // Whoever is not of the crew is not mentioned to it, either.
    expect((await first(ivo)).wait!.here).toEqual([mara.id]);

    const gameId = await landed(wait);
    const late = await h.person("Late", []);
    expect(await (await h.join(late, wait)).json()).toEqual({ gameId });
    for (const who of [sam, late])
      expect(
        (await h.ok<GameView>(who, "GET", `/games/${gameId}`)).crew,
      ).toBeNull();
    expect(await errorOf(await joinOnPage(sam, wait.waitingRoomId))).toEqual({
      status: 404,
      error: "CREW_NOT_FOUND",
    });
  });

  it("by the link once it is a game marks the invitation too", async () => {
    const wait = await askCrew();
    const { invitationId } = await first(ivo);
    await mark(ivo, invitationId, "passed");
    await landed(wait);
    expect((await h.join(ivo, wait)).status).toBe(200);
    expect(
      await h.rows(
        "select joined_at is not null as joined, passed_at from crew_invitations where invitation_id = $1",
        [invitationId],
      ),
    ).toEqual([{ joined: true, passed_at: null }]);
  });

  it("the crew's page opens only the crew's own, and after the landing leads into the game", async () => {
    const alone = await h.ask(await maker("Sam"));
    for (const id of [alone.waitingRoomId, randomUUID(), "no id"])
      expect(await errorOf(await joinOnPage(ivo, id))).toEqual({
        status: 404,
        error: "SLOP_NOT_FOUND",
      });
    const wait = await askCrew();
    const gameId = await landed(wait);
    expect(await (await joinOnPage(ivo, wait.waitingRoomId)).json()).toEqual({
      gameId,
      role: "solver",
    });
  });

  it("someone else's invitation is none", async () => {
    await askCrew();
    const { invitationId } = await first(ivo);
    expect(await errorOf(await joinInvitation(zoe, invitationId))).toEqual({
      status: 404,
      error: "INVITATION_NOT_FOUND",
    });
  });
});

describe("a question and a puzzle being made at once", () => {
  it("is one card, one answer, and one puzzle for that person", async () => {
    const theo = await h.person("Theo", []);
    const asked = await question(theo);
    const wait = await askCrew();
    const [only, ...rest] = (await list(theo)).waiting;
    expect(rest).toEqual([]);
    expect(only!.kind).toBe("wait");

    await mark(theo, only!.invitationId, "passed");
    expect(await list(theo)).toMatchObject({
      waiting: [],
      passed: [{ invitationId: only!.invitationId }],
    });
    await mark(theo, only!.invitationId, "waiting");
    expect((await list(theo)).waiting).toHaveLength(1);

    // Never made: the question stands on its own, and the next puzzle is not theirs.
    await stop(wait)();
    expect((await list(theo)).waiting).toMatchObject([
      { invitationId: asked, kind: "crew" },
    ]);
    await askCrew();
    expect((await list(theo)).waiting).toMatchObject([
      { invitationId: asked, kind: "crew" },
    ]);
  });

  it("Not now to both, and then the link: both are taken back", async () => {
    const theo = await h.person("Theo", []);
    const asked = await question(theo);
    const wait = await askCrew();
    await mark(theo, (await first(theo)).invitationId, "passed");
    await h.join(theo, wait);
    expect(
      await h.rows(
        "select passed_at from crew_invitations where invitation_id = $1",
        [asked],
      ),
    ).toEqual([{ passed_at: null }]);
    // In the waiting room, so the question waits. Once the try has ended there is no finish to wait for.
    expect((await list(theo)).waiting).toEqual([]);
    await stop(wait)();
    expect((await list(theo)).waiting).toMatchObject([{ kind: "crew" }]);
  });

  it("the question taken back takes the wait with it, and leaves whoever is in the waiting room there", async () => {
    const theo = await h.person("Theo", []);
    await question(theo);
    const wait = await askCrew();
    const { invitationId } = await first(theo);
    await h.ok(mara, "DELETE", `/crews/${crewId}/people/${theo.id}`);
    expect((await list(theo)).waiting).toEqual([]);
    expect(await errorOf(await joinInvitation(theo, invitationId))).toEqual({
      status: 409,
      error: "INVITATION_ENDED",
      how: "withdrawn",
    });

    await joinInvitation(ivo, (await first(ivo)).invitationId);
    await h.ok(ivo, "DELETE", `/crews/${crewId}/me`);
    const seen = await h.look(ivo, wait.waitingRoomId);
    expect(seen.crew).toBeNull();
    expect(await seated(await landed(wait))).toEqual([mara.id, ivo.id]);
  });
});

describe("nobody else is told", () => {
  /** Everything of the crew and the wait that Mara and Zoe can read. */
  const read = async (wait: SlopWait): Promise<string> =>
    JSON.stringify([
      await page(mara),
      await page(zoe),
      await h.ok(mara, "GET", "/crews"),
      await h.look(mara, wait.waitingRoomId),
      await list(zoe),
      await h.ok(null, "GET", `/slop/link/${tokenOf(wait)}`),
    ]);

  it("of Not now, of a card seen, or of mute: every answer the others can read is the same", async () => {
    const wait = await askCrew();
    const { invitationId } = await first(ivo);
    const before = await read(wait);
    await mark(ivo, invitationId, "aside");
    expect(await read(wait)).toBe(before);
    await mark(ivo, invitationId, "passed");
    expect(await read(wait)).toBe(before);
    await h.ok(ivo, "PATCH", `/crews/${crewId}/me`, { invitations: "muted" });
    expect(await read(wait)).toBe(before);
    await landed(wait);
    const after = await read(wait);
    await mark(ivo, invitationId, "waiting");
    expect(await read(wait)).toBe(after);
  });

  it("of who was asked: the answer to asking is the same shape with everyone muted", async () => {
    const shape = (wait: SlopWait): unknown => ({
      ...wait,
      waitingRoomId: "",
      link: "",
      people: wait.people.map((p) => p.userId),
      ask: { ...wait.ask, askId: "", askedAt: "" },
    });
    const one = await askCrew();
    await stop(one)();
    for (const who of [ivo, zoe])
      await h.ok(who, "PATCH", `/crews/${crewId}/me`, { invitations: "muted" });
    const two = await askCrew();
    expect(shape(two)).toEqual(shape(one));
    expect(await waits()).toHaveLength(2);
    for (const who of [ivo, zoe]) {
      expect((await list(who)).waiting).toEqual([]);
      // What they chose is not in the way of the page, or of coming in.
      expect((await page(who)).crew.making).toHaveLength(1);
      expect((await joinOnPage(who, two.waitingRoomId)).status).toBe(200);
      expect((await page(who)).crew.you.invitations).toBe("muted");
    }
  });
});

describe("the crew's page", () => {
  it("lists what is being made, newest first, with which of the crew are there now", async () => {
    h.flags.turnOn("slop", ivo.id);
    for (const feature of ["slopmaking", "slopunlimited"] as const)
      h.flags.turnOn(feature, ivo.id);
    const older = await askCrew();
    const newer = await askCrew({ size: 15, level: "hard" }, ivo);
    const { making } = (await page(zoe)).crew;
    expect(making).toEqual([
      {
        waitingRoomId: newer.waitingRoomId,
        askedBy: ivo.id,
        askedAt: newer.ask.askedAt,
        size: 15,
        level: "hard",
        words: null,
        here: [ivo.id],
        inRoom: false,
      },
      {
        waitingRoomId: older.waitingRoomId,
        askedBy: mara.id,
        askedAt: older.ask.askedAt,
        size: 9,
        level: "easy",
        words: null,
        here: [mara.id],
        inRoom: false,
      },
    ]);
    h.wait(MINUTE);
    expect((await page(zoe)).crew.making.map((one) => one.here)).toEqual([
      [],
      [],
    ]);
    // `GET /crews` reads the same for every crew at once.
    h.flags.turnOn("crews", zoe.id);
    const other = await crewOf(zoe);
    const { crews } = await h.ok<{ crews: Crew[] }>(zoe, "GET", "/crews");
    expect(
      Object.fromEntries(crews.map((c) => [c.crewId, c.making.length])),
    ).toEqual({ [crewId]: 2, [other]: 0 });
  });
});

describe("races", () => {
  it("a join as it lands, the join first: among the people seated, in order", async () => {
    const wait = await askCrew();
    const { invitationId } = await first(ivo);
    await h.maker.finish(wait.ask.askId);
    const [joined, seen] = await h.inOrder<[Response, SlopWait]>(
      wait.waitingRoomId,
      [() => joinInvitation(ivo, invitationId), look(mara, wait)],
    );
    expect(await joined.json()).toEqual({ waitingRoomId: wait.waitingRoomId });
    expect(await seated(seen.gameId!)).toEqual([mara.id, ivo.id]);
  });

  it("a join as it lands, the landing first: a seat in the game, by each door", async () => {
    const wait = await askCrew();
    const { invitationId } = await first(ivo);
    await h.maker.finish(wait.ask.askId);
    const theo = await h.person("Theo", []);
    const [seen, one, two, three] = await h.inOrder<
      [SlopWait, Response, Response, Response]
    >(wait.waitingRoomId, [
      look(mara, wait),
      () => joinInvitation(ivo, invitationId),
      () => joinOnPage(zoe, wait.waitingRoomId),
      () => h.join(theo, wait),
    ]);
    const { gameId } = seen;
    expect(await one.json()).toEqual({ gameId, role: "solver" });
    expect(await two.json()).toEqual({ gameId, role: "solver" });
    expect(await three.json()).toEqual({ gameId });
    expect((await seated(gameId!)).sort()).toEqual(
      [mara.id, ivo.id, zoe.id, theo.id].sort(),
    );
  });

  it("a stop as it lands: whichever is first, and the invitation says the same", async () => {
    const wait = await askCrew();
    await h.maker.finish(wait.ask.askId);
    await h.inOrder(wait.waitingRoomId, [stop(wait), look(mara, wait)]);
    expect((await list(ivo)).waiting).toEqual([]);

    const next = await again(wait);
    await h.maker.finish(next.ask.askId);
    const [seen, stopped] = await h.inOrder<[SlopWait, SlopWait]>(
      wait.waitingRoomId,
      [look(mara, wait), stop(wait)],
    );
    expect(stopped.gameId).toBe(seen.gameId);
    expect((await first(ivo)).game!.gameId).toBe(seen.gameId);
  });

  it("a removal as it lands: either way there is nothing left to join", async () => {
    const remove = (who: Person) => () =>
      h.ok(mara, "DELETE", `/crews/${crewId}/people/${who.id}`);
    const wait = await askCrew();
    const ids = [await first(ivo), await first(zoe)].map((i) => i.invitationId);
    await h.maker.finish(wait.ask.askId);
    const [, seen] = await h.inOrder<[unknown, SlopWait, unknown]>(
      crewId,
      [remove(ivo), look(mara, wait), remove(zoe)],
      "crew",
    );
    for (const [i, who] of [ivo, zoe].entries()) {
      expect(await errorOf(await joinInvitation(who, ids[i]!))).toEqual({
        status: 409,
        error: "INVITATION_ENDED",
        how: "withdrawn",
      });
      expect((await list(who)).waiting).toEqual([]);
    }
    expect(await seated(seen.gameId!)).toEqual([mara.id]);
  });

  it("the asker deletes their account as it lands, the deletion first: never made", async () => {
    const wait = await askCrew();
    const { invitationId } = await first(ivo);
    await h.maker.finish(wait.ask.askId);
    await h.inOrder<[unknown, number]>(
      crewId,
      [() => h.ok(mara, "DELETE", "/account"), land],
      "crew",
    );
    expect(await list(ivo)).toMatchObject({ waiting: [], ended: [] });
    expect(await errorOf(await joinInvitation(ivo, invitationId))).toEqual({
      status: 409,
      error: "INVITATION_ENDED",
      how: "neverMade",
    });
    expect((await page(ivo)).crew.making).toEqual([]);
    expect(
      await h.rows("select 1 from games where crew_id = $1", [crewId]),
    ).toEqual([]);
  });

  it("the asker deletes their account as it lands, the landing first: a game, handed on", async () => {
    const wait = await askCrew();
    const { invitationId } = await first(zoe);
    await joinInvitation(ivo, (await first(ivo)).invitationId);
    await h.maker.finish(wait.ask.askId);
    await h.inOrder<[number, unknown]>(
      crewId,
      [land, () => h.ok(mara, "DELETE", "/account")],
      "crew",
    );
    const { game, askedBy, kind } = await first(zoe);
    expect([kind, askedBy]).toEqual(["puzzle", null]);
    expect(await seated(game!.gameId)).toEqual([ivo.id]);
    expect((await joinInvitation(zoe, invitationId)).status).toBe(200);
    expect((await page(ivo)).crew.on[0]!.slop).toMatchObject({
      askedBy: null,
      words: null,
    });
  });

  it("somebody who was asked deletes their account as it lands: both go through", async () => {
    const wait = await askCrew();
    await joinInvitation(ivo, (await first(ivo)).invitationId);
    await h.maker.finish(wait.ask.askId);
    const [, seen] = await h.inOrder<[unknown, SlopWait]>(
      crewId,
      [() => h.ok(ivo, "DELETE", "/account"), look(mara, wait)],
      "crew",
    );
    expect(await seated(seen.gameId!)).toEqual([mara.id]);
  });

  it("everything at once, many times over, waits for nothing twice and seats everyone once", async () => {
    for (let i = 0; i < 5; i += 1) {
      const wait = await askCrew();
      const [ivos, zoes] = [await first(ivo), await first(zoe)];
      await h.maker.finish(wait.ask.askId);
      const all = await Promise.all([
        land(),
        look(mara, wait)(),
        joinInvitation(ivo, ivos.invitationId),
        joinOnPage(ivo, wait.waitingRoomId),
        h.join(zoe, wait),
        mark(zoe, zoes.invitationId, "aside"),
        page(mara),
      ]);
      for (const one of all)
        if (one instanceof Response) expect(one.status).toBe(200);
      const { gameId } = await h.look(mara, wait.waitingRoomId);
      expect((await seated(gameId!)).sort()).toEqual(
        [mara.id, ivo.id, zoe.id].sort(),
      );
      h.wait(HOUR);
      await h.maker.beat();
    }
  });
});

describe("a puzzle taken out of the crew once it is made (section 12d)", () => {
  it("stays out, and the waiting room's own link is a seat and nothing more", async () => {
    const wait = await askCrew();
    const [ivos, zoes] = [await first(ivo), await first(zoe)];
    const gameId = await landed(wait);
    // Whoever asked is whoever started it.
    const remove = (who: Person) =>
      h.call(who, "DELETE", `/crews/${crewId}/games/${gameId}`);
    await joinInvitation(ivo, ivos.invitationId);
    expect((await remove(ivo)).status).toBe(403);
    expect((await remove(mara)).status).toBe(204);
    const crewOfGame = () =>
      h.rows("select crew_id from games where game_id = $1", [gameId]);
    await land();
    expect(await crewOfGame()).toEqual([{ crew_id: null }]);

    expect(
      await errorOf(await joinInvitation(zoe, zoes.invitationId)),
    ).toMatchObject({ status: 409, how: "withdrawn" });
    expect((await joinOnPage(zoe, wait.waitingRoomId)).status).toBe(404);
    const counting = await switchOf(zoe);
    h.wait(MINUTE);
    await h.ok(zoe, "POST", `/slop/link/${tokenOf(wait)}/join`);
    expect(await switchOf(zoe)).toEqual(counting);
    expect(await seated(gameId)).toEqual([mara.id, ivo.id, zoe.id]);
    expect(await crewOfGame()).toEqual([{ crew_id: null }]);
  });
});

describe("rows that code from before wrote", () => {
  it("a waiting room of no crew lands as it did, and says no crew", async () => {
    const wait = await h.ask(mara);
    expect(wait.crew).toBeNull();
    const gameId = await landed(wait);
    expect(
      await h.rows("select crew_id, crew_slots from games where game_id = $1", [
        gameId,
      ]),
    ).toEqual([{ crew_id: null, crew_slots: null }]);
  });

  it("a crew's waiting room that it landed, as nobody's game, is given to the crew within a sweep", async () => {
    const wait = await askCrew();
    const { invitationId } = await first(ivo);
    // Somebody it let in by the link, who has no word of it on their invitation.
    await h.admin.query(
      "insert into slop_people (room_id, user_id, joined_at, seen_at) values ($1, $2, now(), now())",
      [wait.waitingRoomId, zoe.id],
    );
    expect((await list(zoe)).waiting).toEqual([]);
    const crews = await h.rows<{ crew_id: string }>(
      "update slop_rooms set crew_id = null where room_id = $1 returning crew_id",
      [wait.waitingRoomId],
    );
    expect(crews).toHaveLength(1);
    const gameId = await landed(wait);
    await h.admin.query(
      "update slop_rooms set crew_id = $2 where room_id = $1",
      [wait.waitingRoomId, crewId],
    );

    expect((await list(ivo)).waiting).toEqual([]);
    await land();
    expect(await first(ivo)).toMatchObject({
      invitationId,
      kind: "puzzle",
      game: { gameId },
    });
    const { crew } = await page(ivo);
    expect(crew.on.map((one) => one.gameId)).toEqual([gameId]);
    expect(await waits()).toEqual([]);
    expect((await list(zoe)).waiting).toEqual([]);
    const before = await h.rows("select * from games where game_id = $1", [
      gameId,
    ]);
    await land();
    expect(
      await h.rows("select * from games where game_id = $1", [gameId]),
    ).toEqual(before);
  });
});

describe("the notification", () => {
  const withPhone = async (who: Person): Promise<void> => {
    const token = who.id.replaceAll("-", "").repeat(2);
    await h.ok(who, "POST", "/devices", { token, environment: "sandbox" });
  };

  it("goes at once, says who and never what about, and is not sent again when it lands or is tried again", async () => {
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    for (const who of [mara, ivo, zoe]) await withPhone(who);
    await h.ok(zoe, "PATCH", `/crews/${crewId}/me`, { invitations: "muted" });
    const wait = await askCrew();
    await notifier.settled();
    const { invitationId, askedAt } = await first(ivo);
    expect(sent).toEqual([
      {
        invitationId,
        kind: "wait",
        crewId,
        gameId: null,
        waitingRoomId: wait.waitingRoomId,
        askedAt,
        title: "Mara is making a puzzle",
        body: "Sunday crew",
      },
    ]);
    await stop(wait)();
    const next = await again(wait);
    await h.maker.finish(next.ask.askId);
    await land();
    await notifier.settled();
    expect(sent).toHaveLength(1);
    vi.restoreAllMocks();
  });

  it("that landed before it was sent is the puzzle's, and one never made is not sent", async () => {
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    await withPhone(ivo);
    const wait = await askCrew();
    await notifier.settled();
    const { invitationId } = await first(ivo);
    const written = [
      { id: invitationId, userId: ivo.id, kind: "wait" },
    ] as const;
    sent = [];
    await h.maker.fail(wait.ask.askId, "unfinished");
    notifier.written(written);
    await notifier.settled();
    expect(sent).toEqual([]);
    const gameId = await landed(await again(wait));
    notifier.written(written);
    await notifier.settled();
    expect(sent).toMatchObject([
      { invitationId, kind: "puzzle", gameId, title: `Mara started ${TITLE}` },
    ]);
    vi.restoreAllMocks();
  });
});
