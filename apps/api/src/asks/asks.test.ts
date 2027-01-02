// Asking one person about one clue (PROTOCOL.md section 12h; DESIGN.md D45), through the routes over a real
// Postgres: who can ask whom, what waits for a person and until when, coming in by an ask, and what the
// session is asked to tell. The rules are vectors/asks's; here is that the rows and the routes keep them. A
// fake session takes what the API asks it to tell.
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { waitFor } from "@crossy/waits";
import { readAsks, readRoomAsks } from "@crossy/protocol";
import type { Asks, Device, RoomAsks } from "@crossy/protocol";
import type { Pushed } from "../crews/push";
import { BOOT_TIMEOUT_MS, FACE, MINUTE, startHarness } from "../crews/testing";
import type { Harness, Person } from "../crews/testing";
import { createAskTeller } from "./telling";
import type { AskCarrier, AskTeller } from "./port";
import { tidyAsks } from "./upkeep";

type Told = Parameters<AskCarrier["tell"]>[0] & {
  readonly devices: readonly Device[];
};
let told: Told[] = [];
/** The session, sending to every phone. */
const phones = (to: Told): Promise<Pushed> =>
  Promise.resolve({ sent: to.devices.length, failed: 0, dead: [] });
/** The session, with the person in the room. */
const inTheRoom = (): Promise<Pushed> =>
  Promise.resolve({ sent: 0, failed: 0, dead: [] });
let session: (to: Told) => Promise<Pushed> = phones;

let h: Harness;
let teller: AskTeller;
beforeAll(async () => {
  h = await startHarness(({ db, clock }) => {
    teller = createAskTeller({
      db,
      carrier: {
        tell(ask, devices) {
          const one = { ...ask, devices };
          told.push(one);
          return session(one);
        },
      },
      now: () => new Date(clock.now),
    });
    return { askTeller: teller, webPushEnabled: true };
  });
}, BOOT_TIMEOUT_MS);
afterAll(async () => {
  await h?.stop();
});

let said: string[];
beforeEach(() => {
  told = [];
  session = phones;
  said = [];
  for (const how of ["log", "warn", "error"] as const)
    vi.spyOn(console, how).mockImplementation((...all: unknown[]) => {
      said.push(all.map(String).join(" "));
    });
});
afterEach(async () => {
  await teller.settled();
  vi.restoreAllMocks();
});

/** 1 Across is squares 0 and 1, 36 Down is 1, 4 and 7. Their letters are ZQX, JKV, J and V. */
const ACROSS = { number: 1, direction: "across" };
const DOWN = { number: 36, direction: "down" };
const DOWN_TEXT = "Sharp turn";
const LETTERS = /ZQX|JKV/;

/** A room being solved, the first its host, with two clues. */
async function room(...people: Person[]): Promise<string> {
  const gameId = await h.room(people, "on");
  await twoClues(gameId);
  return gameId;
}
async function twoClues(gameId: string): Promise<void> {
  const clue = { number: 36, text: DOWN_TEXT, cellIndices: [1, 4, 7] };
  await h.rows(
    `update games set puzzle_snapshot = jsonb_set(puzzle_snapshot, '{clues,down}', $2) where game_id = $1`,
    [gameId, JSON.stringify([clue])],
  );
}
/** The board as the session writes it, these squares holding a letter. */
async function fill(
  gameId: string,
  held: readonly number[],
  as: "now" | "before checks were kept" = "now",
): Promise<void> {
  const cells = Array.from({ length: 9 }, (_, cell) =>
    held.includes(cell) ? { v: "Q", by: "u" } : { v: null, by: null },
  );
  await h.rows(
    `insert into game_state (game_id, board) values ($1, $2)
     on conflict (game_id) do update set board = excluded.board`,
    [gameId, JSON.stringify(as === "now" ? { cells } : cells)],
  );
}
const ask = (
  who: Person | null,
  gameId: string,
  userId: string,
  clue: object = DOWN,
  filled?: boolean,
): Promise<Response> =>
  h.call(who, "POST", `/games/${gameId}/asks`, { userId, clue, filled });
/** The person asked has been on a clue, the latest ask about it being from now unless another time is said. */
const visit = (
  who: Person,
  gameId: string,
  askedAt = new Date(h.clock.now).toISOString(),
  clue: object = DOWN,
): Promise<Response> =>
  h.call(who, "POST", `/games/${gameId}/asks/visited`, { clue, askedAt });
/** The person asked dismisses a clue, as of the same. */
const dismiss = (
  who: Person,
  gameId: string,
  askedAt = new Date(h.clock.now).toISOString(),
  clue: object = DOWN,
): Promise<Response> =>
  h.call(who, "POST", `/games/${gameId}/asks/dismissed`, { clue, askedAt });
/** Ask, a minute after the last time, and see everybody told. */
async function asks(
  who: Person,
  gameId: string,
  userId: Person,
  clue: object = DOWN,
): Promise<void> {
  h.wait(MINUTE);
  expect((await ask(who, gameId, userId.id, clue)).status).toBe(204);
  await teller.settled();
}
const home = (who: Person): Promise<Asks> => h.ok(who, "GET", "/asks");
const inRoom = (who: Person, gameId: string): Promise<RoomAsks> =>
  h.ok(who, "GET", `/games/${gameId}/asks`);
const join = (who: Person, gameId: string): Promise<Response> =>
  h.call(who, "POST", `/games/${gameId}/asks/join`);
const errorOf = async (res: Response): Promise<[number, string]> => [
  res.status,
  ((await res.json()) as { error: string }).error,
];
const mute = (who: Person, gameId: string, notifications = "muted") =>
  h.ok(who, "PATCH", `/games/${gameId}/asks`, { notifications }, 204);

let tokens = 0;
async function addPhone(who: Person): Promise<string> {
  const token = (tokens += 1).toString(16).padStart(64, "a");
  const body = { token, environment: "production" };
  await h.ok(who, "POST", "/devices", body, 204);
  return token;
}
const rowsIn = (gameId: string) =>
  h.rows(
    "select user_id, asked_by, clue_number, asked_at from clue_asks where game_id = $1",
    [gameId],
  );

describe("who can ask whom", () => {
  it("anyone in the room is reached, in no crew with whoever asks", async () => {
    const [greg, leon] = await h.people("Greg Olsen", "Leon");
    const gameId = await room(greg!, leon!);
    const res = await ask(greg!, gameId, leon!.id);
    expect(res.status).toBe(204);
    expect(await res.text()).toBe("");
    const askedAt = new Date(h.clock.now).toISOString();
    expect(await inRoom(leon!, gameId)).toEqual({
      muted: false,
      asks: [
        {
          clue: { ...DOWN, text: DOWN_TEXT },
          by: {
            userId: greg!.id,
            name: "Greg Olsen",
            avatarUrl: `https://pictures.test/${greg!.id}.png`,
            slot: null,
          },
          askedAt,
          wasFilled: false,
        },
      ],
    });
    // Nobody else has it, whoever asked included.
    expect((await inRoom(greg!, gameId)).asks).toEqual([]);
    expect((await home(greg!)).rooms).toEqual([]);
  });

  it("INV-6: somebody outside is reached in a crew with whoever asks, and sees the one clue and no code", async () => {
    const [greg, leon] = await h.people("Greg", "Leon");
    await h.crew(greg!, leon!);
    const gameId = await room(greg!);
    await fill(gameId, [0, 1]);
    await asks(greg!, gameId, leon!);
    const res = await h.call(leon!, "GET", "/asks");
    const text = await res.text();
    const [{ code }] = (await h.rows(
      "select invite_code as code from games where game_id = $1",
      [gameId],
    )) as [{ code: string }];
    expect(text).not.toMatch(LETTERS);
    expect(text).not.toContain(code);
    expect(text).not.toContain("secret clue");
    const answer = JSON.parse(text) as Asks;
    expect(readAsks(answer)).toEqual(answer);
    expect(answer.rooms).toHaveLength(1);
    expect(answer.rooms[0]).toMatchObject({
      ...FACE,
      gameId,
      name: null,
      inRoom: false,
      muted: false,
      asks: [{ clue: { ...DOWN, text: DOWN_TEXT } }],
    });
    // The room's own read is for people in it.
    expect(
      await errorOf(await h.call(leon!, "GET", `/games/${gameId}/asks`)),
    ).toEqual([403, "NOT_PARTICIPANT"]);
  });

  it("a stranger outside the room is not, nor somebody only asked into the crew, nor nobody", async () => {
    const [greg, stranger, theo] = await h.people("Greg", "Stranger", "Theo");
    await h.asked(greg!, [theo!]);
    const gameId = await room(greg!);
    for (const id of [
      stranger!.id,
      theo!.id,
      "6a2f41a3-c54c-4d2e-9f0e-0a7d1c1f0000",
      "nobody",
    ])
      expect(await errorOf(await ask(greg!, gameId, id)), id).toEqual([
        422,
        "CANNOT_ASK",
      ]);
    expect(await rowsIn(gameId)).toEqual([]);
    await teller.settled();
    expect(told).toEqual([]);
  });

  it("a guest watching is asked, and asks nobody", async () => {
    const greg = await h.person("Greg");
    const guest = await h.person("Guest", "guest");
    const gameId = await room(greg);
    await h.rows(
      "insert into memberships (game_id, user_id, role) values ($1, $2, 'spectator')",
      [gameId, guest.id],
    );
    await asks(greg, gameId, guest);
    expect((await inRoom(guest, gameId)).asks).toHaveLength(1);
    expect((await home(guest)).rooms[0]!.inRoom).toBe(true);
    expect(await errorOf(await ask(guest, gameId, greg.id))).toEqual([
      403,
      "FORBIDDEN",
    ]);
  });

  it("each refusal has its own answer, and nothing is written", async () => {
    const [greg, leon, other] = await h.people("Greg", "Leon", "Other");
    const gameId = await room(greg!, leon!);
    const none = "6a2f41a3-c54c-4d2e-9f0e-0a7d1c1f0000";
    const refused: [Promise<Response>, [number, string]][] = [
      [ask(other!, gameId, leon!.id), [403, "NOT_PARTICIPANT"]],
      [ask(greg!, none, leon!.id), [404, "GAME_NOT_FOUND"]],
      [ask(greg!, "x", leon!.id), [404, "GAME_NOT_FOUND"]],
      [ask(greg!, gameId, greg!.id), [403, "FORBIDDEN"]],
      [
        ask(greg!, gameId, leon!.id, { number: 2, direction: "down" }),
        [404, "CLUE_NOT_FOUND"],
      ],
      [
        ask(greg!, gameId, leon!.id, { number: 1e15, direction: "across" }),
        [404, "CLUE_NOT_FOUND"],
      ],
      [ask(greg!, gameId, leon!.id, { number: 36 }), [400, "VALIDATION"]],
      [ask(null, gameId, leon!.id), [401, "UNAUTHORIZED"]],
    ];
    for (const [res, error] of refused)
      expect(await errorOf(await res)).toEqual(error);

    await h.solve(gameId);
    const over = await ask(greg!, gameId, leon!.id, ACROSS);
    expect([over.status, await over.json()]).toEqual([
      409,
      {
        error: "GAME_ENDED",
        message: expect.any(String) as string,
        how: "solved",
      },
    ]);
    expect(await rowsIn(gameId)).toEqual([]);
  });
});

describe("what whoever asked is told", () => {
  it("is byte for byte the same for a muted room, a muted crew, no phone, an open room and somebody removed", async () => {
    const [greg, room1, crew1, bare, open, gone] = await h.people(
      "Greg",
      "Muted room",
      "Muted crew",
      "No phone",
      "Room open",
      "Removed",
    );
    const people = [room1!, crew1!, bare!, open!, gone!];
    const crew = await h.crew(greg!, ...people);
    const { gameId } = await h.start(greg!, crew.crewId);
    await twoClues(gameId);
    for (const who of people) await h.seat(gameId, who);
    for (const who of [room1!, crew1!, open!, gone!]) await addPhone(who);
    await mute(room1!, gameId);
    await h.ok(crew1!, "PATCH", `/crews/${crew.crewId}/me`, {
      invitations: "muted",
    });
    await h.ok(greg!, "DELETE", `/games/${gameId}/members/${gone!.id}`);
    session = (to) => (to.userId === open!.id ? inTheRoom() : phones(to));

    const answers = [];
    for (const who of people) {
      const res = await ask(greg!, gameId, who.id);
      answers.push([
        res.status,
        await res.text(),
        [...res.headers].filter(([name]) => name !== "date"),
      ]);
      // And the same again when it is too soon, whoever it is.
      const soon = await ask(greg!, gameId, who.id);
      answers.push([
        soon.status,
        await soon.text(),
        soon.headers.get("retry-after"),
      ]);
    }
    const [first, second] = answers;
    expect(first![0]).toBe(204);
    expect(second![0]).toBe(429);
    expect(answers).toEqual(people.flatMap(() => [first, second]));

    await teller.settled();
    // Each was told what is theirs, but for the one who was removed.
    expect(
      told.map(({ userId, devices }) => [userId, devices.length]).sort(),
    ).toEqual(
      [
        [room1!.id, 0],
        [crew1!.id, 0],
        [bare!.id, 0],
        [open!.id, 1],
      ].sort(),
    );
    expect(await rowsIn(gameId)).toHaveLength(4);
  });

  it("does not wait for the session, and a session that fails is nothing to them", async () => {
    const [greg, leon] = await h.people("Greg", "Leon");
    const gameId = await room(greg!, leon!);
    let answer: (pushed: Pushed) => void;
    session = () => new Promise((resolve) => (answer = resolve));
    expect((await ask(greg!, gameId, leon!.id)).status).toBe(204);
    await waitFor(() => expect(told).toHaveLength(1));
    answer!({ sent: 0, failed: 0, dead: [] });
    h.wait(MINUTE);
    session = () => Promise.reject(new Error("SECRET"));
    expect((await ask(greg!, gameId, leon!.id)).status).toBe(204);
    await teller.settled();
    expect(said.join()).not.toMatch(/SECRET|Greg|Sharp/);
  });
});

describe("asking again", () => {
  it("renews the one ask, a minute later and no sooner", async () => {
    const [greg, leon, maya] = await h.people("Greg", "Leon", "Maya");
    const gameId = await room(greg!, leon!, maya!);
    await asks(greg!, gameId, leon!);
    const [before] = await rowsIn(gameId);

    h.wait(MINUTE - 1_000);
    const soon = await ask(greg!, gameId, leon!.id, ACROSS);
    expect(soon.headers.get("retry-after")).toBe("1");
    expect(await errorOf(soon)).toEqual([429, "RATE_LIMITED"]);
    // Somebody else, and somebody else's asks, are not in the way.
    expect((await ask(greg!, gameId, maya!.id)).status).toBe(204);
    expect((await ask(maya!, gameId, leon!.id)).status).toBe(204);

    h.wait(1_000);
    expect((await ask(greg!, gameId, leon!.id)).status).toBe(204);
    const rows = await rowsIn(gameId);
    const mine = rows.filter(
      (row) => row.asked_by === greg!.id && row.user_id === leon!.id,
    );
    expect(mine).toHaveLength(1);
    expect((mine[0]!.asked_at as Date).getTime()).toBe(
      (before!.asked_at as Date).getTime() + MINUTE,
    );
    // Two people about one clue are two, the latest first.
    expect((await inRoom(leon!, gameId)).asks.map(({ by }) => by.name)).toEqual(
      ["Greg", "Maya"],
    );
  });

  it("an ask that was refused for another reason does not use up the minute", async () => {
    const [greg, leon] = await h.people("Greg", "Leon");
    const gameId = await room(greg!, leon!);
    const nowhere = { number: 2, direction: "down" };
    expect((await ask(greg!, gameId, leon!.id, nowhere)).status).toBe(404);
    expect((await ask(greg!, gameId, leon!.id, ACROSS)).status).toBe(204);
  });

  it("one person asks ten times in a minute, whoever they ask", async () => {
    const greg = await h.person("Greg");
    const others = await h.people(
      ...Array.from({ length: 11 }, (_, i) => `P${i}`),
    );
    const gameId = await room(greg, ...others);
    for (const one of others.slice(0, 10))
      expect((await ask(greg, gameId, one.id)).status).toBe(204);
    const last = await ask(greg, gameId, others[10]!.id);
    expect(last.headers.get("retry-after")).toBe("60");
    expect(await errorOf(last)).toEqual([429, "RATE_LIMITED"]);
  });
});

describe("filled in", () => {
  it("hides an ask, and a cleared square brings it back", async () => {
    const [greg, leon] = await h.people("Greg", "Leon");
    const gameId = await room(greg!, leon!);
    await asks(greg!, gameId, leon!);
    const waiting = async (): Promise<number[]> => [
      (await inRoom(leon!, gameId)).asks.length,
      (await home(leon!)).rooms.length,
    ];
    expect(await waiting()).toEqual([1, 1]);
    for (const as of ["now", "before checks were kept"] as const) {
      await fill(gameId, [1, 4], as);
      expect(await waiting(), as).toEqual([1, 1]);
      await fill(gameId, [1, 4, 7], as);
      expect(await waiting(), as).toEqual([0, 0]);
      await fill(gameId, [4, 7], as);
      expect(await waiting(), as).toEqual([1, 1]);
    }
    // It is one clue's own squares that count.
    await fill(gameId, [0, 1]);
    expect(await waiting()).toEqual([1, 1]);
    // Having been on a clue that was open ends nothing.
    expect((await visit(leon!, gameId)).status).toBe(204);
    expect(await waiting()).toEqual([1, 1]);
  });
});

describe("a clue that was filled in when it was asked about", () => {
  /** A room of two with 36 Down filled in, and Greg's ask to Leon about it. */
  async function asked(): Promise<[Person, Person, string]> {
    const [greg, leon] = await h.people("Greg", "Leon");
    const gameId = await room(greg!, leon!);
    await fill(gameId, [1, 4, 7]);
    await asks(greg!, gameId, leon!);
    return [greg!, leon!, gameId];
  }
  const waiting = async (who: Person, gameId: string) => [
    (await inRoom(who, gameId)).asks.map(({ wasFilled }) => wasFilled),
    (await home(who)).rooms.length,
  ];

  it("waits, filled in or not, and is told in the room and on phones as any other", async () => {
    const [greg, leon] = await h.people("Greg", "Leon");
    await addPhone(leon!);
    const gameId = await room(greg!, leon!);
    await fill(gameId, [1, 4, 7]);
    await asks(greg!, gameId, leon!);
    expect(told).toHaveLength(1);
    expect(told[0]).toMatchObject({
      wasFilled: true,
      title: "Greg asked you about 36 Down",
    });
    expect(told[0]!.devices).toHaveLength(1);
    expect(await waiting(leon!, gameId)).toEqual([[true], 1]);
    await fill(gameId, [1]);
    expect(await waiting(leon!, gameId)).toEqual([[true], 1]);
    expect((await join(leon!, gameId)).status).toBe(200);
  });

  it("goes once the person asked has been on the clue, and whoever asked is answered as before", async () => {
    const [greg, leon, gameId] = await asked();
    const res = await visit(leon, gameId);
    expect([res.status, await res.text()]).toEqual([204, ""]);
    expect(await waiting(leon, gameId)).toEqual([[], 0]);
    expect(await rowsIn(gameId)).toEqual([]);
    // Again, and with nothing there, is the same.
    expect((await visit(leon, gameId)).status).toBe(204);
    // Too soon is still too soon, and a minute on it is written again.
    expect((await ask(greg, gameId, leon.id)).status).toBe(429);
    await asks(greg, gameId, leon);
    expect(await waiting(leon, gameId)).toEqual([[true], 1]);
  });

  it("one that comes as they leave the clue waits, and so do other clues and other people's", async () => {
    const [greg, leon] = await h.people("Greg", "Leon");
    const maya = await h.person("Maya");
    const gameId = await room(greg!, leon!, maya);
    await fill(gameId, [0, 1, 4, 7]);
    await asks(greg!, gameId, leon!);
    const had = new Date(h.clock.now).toISOString();
    await asks(greg!, gameId, leon!, ACROSS);
    await asks(greg!, gameId, maya);
    await asks(maya, gameId, leon!);
    expect((await visit(leon!, gameId, had)).status).toBe(204);
    const left = (await rowsIn(gameId)).map((row) => [
      row.asked_by,
      row.user_id,
      row.clue_number,
    ]);
    expect(left).toHaveLength(3);
    expect(left).toEqual(
      expect.arrayContaining([
        [greg!.id, leon!.id, 1],
        [greg!.id, maya.id, 36],
        [maya.id, leon!.id, 36],
      ]),
    );
  });

  it("the asker's own live board decides, since the server's is behind", async () => {
    const [greg, leon] = await h.people("Greg", "Leon");
    const gameId = await room(greg!, leon!);
    // The last letter has not been written down yet.
    await fill(gameId, [1, 4]);
    h.wait(MINUTE);
    await ask(greg!, gameId, leon!.id, DOWN, true);
    await fill(gameId, [1, 4, 7]);
    expect(await waiting(leon!, gameId)).toEqual([[true], 1]);
    h.wait(MINUTE);
    // Asked again with a square cleared: an open clue's ask, which a full clue hides.
    await ask(greg!, gameId, leon!.id, DOWN, false);
    expect(await waiting(leon!, gameId)).toEqual([[], 0]);
    expect(await rowsIn(gameId)).toHaveLength(1);
  });

  it("an app that never says so: the ask ends with the puzzle", async () => {
    const [, leon, gameId] = await asked();
    await h.solve(gameId);
    expect(await home(leon)).toEqual({ rooms: [] });
    await tidyAsks(h.db);
    expect(await rowsIn(gameId)).toEqual([]);
  });

  it("is for somebody in the room, about a clue and a time", async () => {
    const [, leon, gameId] = await asked();
    const other = await h.person("Other");
    expect(await errorOf(await visit(other, gameId))).toEqual([
      403,
      "NOT_PARTICIPANT",
    ]);
    expect(await errorOf(await visit(leon, "x"))).toEqual([
      404,
      "GAME_NOT_FOUND",
    ]);
    expect(await errorOf(await visit(leon, gameId, "yesterday"))).toEqual([
      400,
      "VALIDATION",
    ]);
    const none = { number: 1e15, direction: "down" };
    expect((await visit(leon, gameId, undefined, none)).status).toBe(204);
    expect(await rowsIn(gameId)).toHaveLength(1);
  });
});

describe("dismissing a clue", () => {
  const waits = async (who: Person): Promise<number[]> =>
    (await home(who)).rooms.flatMap(({ asks: all }) =>
      all.map(({ clue }) => clue.number),
    );

  it("ends what was asked about it, its clue open or filled in, and a cleared square brings nothing back", async () => {
    const [greg, leon] = await h.people("Greg", "Leon");
    const gameId = await room(greg!, leon!);
    for (const held of [[], [1, 4, 7]]) {
      await fill(gameId, held);
      await asks(greg!, gameId, leon!);
      expect(await waits(leon!)).toEqual([36]);
      const res = await dismiss(leon!, gameId);
      expect([res.status, await res.text()]).toEqual([204, ""]);
      // Nothing is kept, so nothing says that it was dismissed.
      expect(await rowsIn(gameId)).toEqual([]);
      await fill(gameId, []);
      expect(await waits(leon!)).toEqual([]);
      expect((await inRoom(leon!, gameId)).asks).toEqual([]);
      // Again, and with nothing there, is the same.
      expect((await dismiss(leon!, gameId)).status).toBe(204);
    }
  });

  it("leaves one that came since, other clues, and what other people were asked", async () => {
    const [greg, leon, maya] = await h.people("Greg", "Leon", "Maya");
    const gameId = await room(greg!, leon!, maya!);
    await asks(greg!, gameId, leon!, ACROSS);
    await asks(greg!, gameId, maya!);
    await asks(greg!, gameId, leon!);
    const had = new Date(h.clock.now).toISOString();
    await asks(maya!, gameId, leon!);
    expect((await dismiss(leon!, gameId, had)).status).toBe(204);
    const left = (await rowsIn(gameId)).map((row) => [
      row.asked_by,
      row.user_id,
      row.clue_number,
    ]);
    expect(left).toHaveLength(3);
    expect(left).toEqual(
      expect.arrayContaining([
        [greg!.id, leon!.id, 1],
        [greg!.id, maya!.id, 36],
        [maya!.id, leon!.id, 36],
      ]),
    );
  });

  it("asking again is a new ask, on phones too", async () => {
    const [greg, leon] = await h.people("Greg", "Leon");
    await addPhone(leon!);
    const gameId = await room(greg!, leon!);
    await asks(greg!, gameId, leon!);
    expect((await dismiss(leon!, gameId)).status).toBe(204);
    await asks(greg!, gameId, leon!);
    expect(told).toHaveLength(2);
    expect(told[1]!.devices).toHaveLength(1);
    expect(await waits(leon!)).toEqual([36]);
  });

  it("is for somebody asked from outside the room too, who then has no way in by it", async () => {
    const [greg, leon] = await h.people("Greg", "Leon");
    await h.crew(greg!, leon!);
    const gameId = await room(greg!);
    await asks(greg!, gameId, leon!);
    // Twice, as from two of their devices.
    for (let i = 0; i < 2; i += 1)
      expect((await dismiss(leon!, gameId)).status).toBe(204);
    expect(await waits(leon!)).toEqual([]);
    expect(await errorOf(await join(leon!, gameId))).toEqual([
      409,
      "ASK_ENDED",
    ]);
  });

  it("is about a room, a clue and a time, and touches nobody else's", async () => {
    const [greg, leon, other] = await h.people("Greg", "Leon", "Other");
    const gameId = await room(greg!, leon!);
    await asks(greg!, gameId, leon!);
    for (const who of [greg!, other!])
      expect((await dismiss(who, gameId)).status).toBe(204);
    const none = { number: 1e15, direction: "down" };
    expect((await dismiss(leon!, gameId, undefined, none)).status).toBe(204);
    expect(await waits(leon!)).toEqual([36]);
    // One answer for a room that is there and one that is not, so it says nothing of a room to anyone.
    const unknown = "6a2f41a3-c54c-4d2e-9f0e-0a7d1c1f0000";
    const answers = await Promise.all(
      [gameId, unknown, "x"].map(async (id) => {
        const res = await dismiss(other!, id);
        return [res.status, await res.text()];
      }),
    );
    expect(answers).toEqual([
      [204, ""],
      [204, ""],
      [204, ""],
    ]);
    expect(await errorOf(await dismiss(leon!, gameId, "yesterday"))).toEqual([
      400,
      "VALIDATION",
    ]);
  });

  it("A22: whoever asked is answered the same, byte for byte, dismissed or not", async () => {
    /** All that Greg can read or be told, once Leon has or has not dismissed the clue. */
    const asker = async (dismisses: boolean): Promise<unknown[]> => {
      const [greg, leon] = await h.people("Greg", "Leon");
      const gameId = await room(greg!, leon!);
      await asks(greg!, gameId, leon!);
      if (dismisses) expect((await dismiss(leon!, gameId)).status).toBe(204);
      const answers = [
        await ask(greg!, gameId, leon!.id),
        await h.call(greg!, "GET", `/games/${gameId}/asks`),
        await h.call(greg!, "GET", "/asks"),
        await h.call(greg!, "GET", `/games/${gameId}`),
        await h.call(greg!, "GET", "/games"),
      ];
      h.wait(MINUTE);
      answers.push(await ask(greg!, gameId, leon!.id));
      const same = (text: string): string =>
        [gameId, greg!.id, leon!.id].reduce(
          (all, id, i) => all.replaceAll(id, `<${i}>`),
          text,
        );
      return Promise.all(
        answers.map(async (res) => [
          res.status,
          res.headers.get("retry-after"),
          same(await res.text()).replace(
            /"(\w+(?:At|Code|Id))":"[^"]*"/g,
            '"$1":"-"',
          ),
        ]),
      );
    };
    const [kept, dismissed] = [await asker(false), await asker(true)];
    expect(dismissed).toEqual(kept);
    expect(kept.map((one) => (one as unknown[])[0])).toEqual([
      429, 200, 200, 200, 200, 204,
    ]);
  });
});

describe("coming in by an ask", () => {
  it("seats somebody outside as a solver, once, and answers the crew's invitation", async () => {
    const [greg, leon] = await h.people("Greg", "Leon");
    const crew = await h.crew(greg!, leon!);
    const { gameId } = await h.start(greg!, crew.crewId);
    await twoClues(gameId);
    expect((await h.invitations(leon!)).waiting).toHaveLength(1);
    await asks(greg!, gameId, leon!);
    // Filled in meanwhile is not in the way.
    await fill(gameId, [1, 4, 7]);
    for (let i = 0; i < 2; i += 1) {
      const res = await join(leon!, gameId);
      expect([res.status, await res.json()]).toEqual([
        200,
        { gameId, role: "solver" },
      ]);
    }
    expect((await h.invitations(leon!)).waiting).toEqual([]);
    await fill(gameId, []);
    expect((await home(leon!)).rooms[0]!.inRoom).toBe(true);
  });

  it("is only for somebody asked, and says nothing of the room to anyone else", async () => {
    const [greg, leon] = await h.people("Greg", "Leon");
    await h.crew(greg!, leon!);
    const gameId = await room(greg!);
    const unknown = "6a2f41a3-c54c-4d2e-9f0e-0a7d1c1f0000";
    for (const id of [gameId, unknown, "x"])
      expect(await errorOf(await join(leon!, id)), id).toEqual([
        409,
        "ASK_ENDED",
      ]);
    expect(await (await join(greg!, gameId)).json()).toEqual({
      gameId,
      role: "host",
    });
  });

  it("INV-6: does not open a puzzle that is over, solved or closed, and the ask is in no read", async () => {
    for (const end of ["solve", "close"] as const) {
      const [greg, leon] = await h.people("Greg", "Leon");
      await h.crew(greg!, leon!);
      const gameId = await room(greg!);
      await asks(greg!, gameId, leon!);
      expect((await home(leon!)).rooms).toHaveLength(1);
      await h[end](gameId);
      expect((await home(leon!)).rooms).toEqual([]);
      expect(await errorOf(await join(leon!, gameId))).toEqual([
        409,
        "ASK_ENDED",
      ]);
      const seats = await h.rows(
        "select user_id from memberships where game_id = $1",
        [gameId],
      );
      expect(seats).toEqual([{ user_id: greg!.id }]);
    }
  });

  it("INV-8: refuses somebody the host removed as every other door does, asked before or since", async () => {
    const [greg, leon] = await h.people("Greg", "Leon");
    await h.crew(greg!, leon!);
    const gameId = await room(greg!, leon!);
    await asks(greg!, gameId, leon!);
    await asks(leon!, gameId, greg!);
    await mute(leon!, gameId);
    await h.ok(greg!, "DELETE", `/games/${gameId}/members/${leon!.id}`);
    // What they asked and were asked went with them.
    expect(await rowsIn(gameId)).toEqual([]);
    expect(
      await h.rows("select 1 from clue_ask_mutes where game_id = $1", [gameId]),
    ).toEqual([]);
    expect(await errorOf(await join(leon!, gameId))).toEqual([403, "DENIED"]);
    await asks(greg!, gameId, leon!);
    expect(await rowsIn(gameId)).toEqual([]);
    expect(await errorOf(await join(leon!, gameId))).toEqual([403, "DENIED"]);
    expect((await home(leon!)).rooms).toEqual([]);
  });

  it("does not open once they share no crew with whoever asked", async () => {
    const [greg, leon] = await h.people("Greg", "Leon");
    const crew = await h.crew(greg!, leon!);
    const gameId = await room(greg!);
    await asks(greg!, gameId, leon!);
    await h.ok(leon!, "DELETE", `/crews/${crew.crewId}/me`);
    expect((await home(leon!)).rooms).toEqual([]);
    expect(await errorOf(await join(leon!, gameId))).toEqual([
      409,
      "ASK_ENDED",
    ]);
  });
});

describe("the reads", () => {
  it("home has every room, the one asked in last first, with a tag that says when nothing changed", async () => {
    const [greg, maya, leon] = await h.people("Greg", "Maya", "Leon");
    const one = await room(greg!, leon!);
    const two = await room(maya!, leon!);
    await h.rows("update games set name = 'Sunday' where game_id = $1", [two]);
    await asks(greg!, one, leon!, ACROSS);
    await asks(maya!, two, leon!);
    await asks(greg!, one, leon!);
    const res = await h.call(leon!, "GET", "/asks");
    const { rooms } = (await res.json()) as Asks;
    expect(
      rooms.map(({ gameId, name, asks }) => [
        gameId,
        name,
        asks.map(({ clue }) => clue.number),
      ]),
    ).toEqual([
      [one, null, [36, 1]],
      [two, "Sunday", [36]],
    ]);
    expect(res.headers.get("cache-control")).toBe("private, no-cache");
    const tag = { "if-none-match": res.headers.get("etag")! };
    expect((await h.call(leon!, "GET", "/asks", undefined, tag)).status).toBe(
      304,
    );
    const inOne = await inRoom(leon!, one);
    expect(readRoomAsks(inOne)).toEqual(inOne);
    expect(inOne.asks).toEqual(rooms[0]!.asks);
  });

  it("take a full account's bearer or a guest's, and never a screen seat's", async () => {
    const gameId = await room(await h.person("Greg"));
    for (const [method, path] of [
      ["GET", "/asks"],
      ["GET", `/games/${gameId}/asks`],
      ["PATCH", `/games/${gameId}/asks`],
      ["POST", `/games/${gameId}/asks`],
      ["POST", `/games/${gameId}/asks/visited`],
      ["POST", `/games/${gameId}/asks/dismissed`],
      ["POST", `/games/${gameId}/asks/join`],
    ] as const)
      for (const headers of [{}, { authorization: `Seat ${"a".repeat(43)}` }])
        expect(
          (await h.call(null, method, path, undefined, headers)).status,
          `${method} ${path}`,
        ).toBe(401);
  });
});

describe("muting a room", () => {
  it("is for somebody in it or asked in it, and is taken back", async () => {
    const [greg, leon, other] = await h.people("Greg", "Leon", "Other");
    await h.crew(greg!, leon!);
    const gameId = await room(greg!);
    const refused = await h.call(leon!, "PATCH", `/games/${gameId}/asks`, {
      notifications: "muted",
    });
    expect(await errorOf(refused)).toEqual([403, "NOT_PARTICIPANT"]);
    await asks(greg!, gameId, leon!);
    await mute(leon!, gameId);
    await mute(leon!, gameId);
    expect((await home(leon!)).rooms[0]!.muted).toBe(true);
    await mute(leon!, gameId, "on");
    expect((await home(leon!)).rooms[0]!.muted).toBe(false);
    await mute(greg!, gameId);
    expect((await inRoom(greg!, gameId)).muted).toBe(true);
    for (const [who, body, status] of [
      [other!, { notifications: "on" }, 403],
      [greg!, { notifications: "off" }, 400],
    ] as const)
      expect(
        (await h.call(who, "PATCH", `/games/${gameId}/asks`, body)).status,
      ).toBe(status);
    // A room that is over keeps no switch, and does not say no.
    await h.close(gameId);
    await tidyAsks(h.db);
    await mute(greg!, gameId);
    expect((await inRoom(greg!, gameId)).muted).toBe(false);
  });
});

describe("what the session is asked to tell", () => {
  it("INV-6: who asked, the clue and its words, for each of the person's phones", async () => {
    const [greg, leon] = await h.people(" Greg  Olsen", "Leon");
    const iphone = await addPhone(leon!);
    const droid = { token: "fJq3:kR2m_Zb-9", platform: "android" };
    await h.ok(leon!, "POST", "/devices", droid, 204);
    const gameId = await room(greg!, leon!);
    await fill(gameId, [1]);
    await asks(greg!, gameId, leon!);
    expect(told).toHaveLength(1);
    const { devices, ...one } = told[0]!;
    expect(one).toEqual({
      gameId,
      userId: leon!.id,
      by: greg!.id,
      clue: DOWN,
      askedAt: new Date(h.clock.now).toISOString(),
      title: "Greg Olsen asked you about 36 Down",
      body: DOWN_TEXT,
      sounds: true,
      wasFilled: false,
    });
    expect(devices).toContainEqual(droid);
    expect(devices).toContainEqual({
      token: iphone,
      environment: "production",
    });
    expect(JSON.stringify(told)).not.toMatch(LETTERS);
    expect(said).toEqual(["asks to phones: 2 sent, 0 failed, 0 gone"]);
  });

  it("a long clue is cut at a word, and somebody with no name is Someone", async () => {
    const [greg, leon] = await h.people("Greg", "Leon");
    const gameId = await room(greg!, leon!);
    await h.rows("update users set display_name = null where user_id = $1", [
      greg!.id,
    ]);
    await h.rows(
      `update games set puzzle_snapshot = jsonb_set(puzzle_snapshot, '{clues,down,0,text}', to_jsonb($2::text)) where game_id = $1`,
      [gameId, "word ".repeat(60)],
    );
    await asks(greg!, gameId, leon!);
    expect(told[0]!.title).toBe("Someone asked you about 36 Down");
    expect(told[0]!.body).toMatch(/^(word )+word…$/);
    expect(told[0]!.body!.length).toBeLessThanOrEqual(120);
  });

  it("the first from a room sounds, and for five minutes the next do not, whoever asks", async () => {
    const [greg, maya, leon] = await h.people("Greg", "Maya", "Leon");
    await addPhone(leon!);
    const gameId = await room(greg!, maya!, leon!);
    const other = await room(greg!, leon!);
    await asks(greg!, gameId, leon!);
    await asks(maya!, gameId, leon!, ACROSS);
    await asks(greg!, other, leon!);
    h.wait(2 * MINUTE);
    await asks(greg!, gameId, leon!);
    expect(told.map(({ sounds }) => sounds)).toEqual([true, false, true, true]);
  });

  it("one that was told in the room, or that they muted, does not use up the sound", async () => {
    const [greg, leon] = await h.people("Greg", "Leon");
    await addPhone(leon!);
    const gameId = await room(greg!, leon!);
    session = inTheRoom;
    await asks(greg!, gameId, leon!);
    session = phones;
    await mute(leon!, gameId);
    await asks(greg!, gameId, leon!);
    await mute(leon!, gameId, "on");
    await asks(greg!, gameId, leon!);
    expect(told.map(({ sounds, devices }) => [sounds, devices.length])).toEqual(
      [
        [true, 1],
        [false, 0],
        [true, 1],
      ],
    );
    // Muted or not, all of it waits for them.
    expect((await inRoom(leon!, gameId)).asks).toHaveLength(1);
  });

  it("a muted crew mutes its rooms, and asks from outside only when every crew they share is muted", async () => {
    const [greg, leon] = await h.people("Greg", "Leon");
    await addPhone(leon!);
    const [one, two] = [
      await h.crew(greg!, leon!),
      await h.crew(greg!, leon!, await h.person("Maya")),
    ];
    const quieten = (crewId: string) =>
      h.ok(leon!, "PATCH", `/crews/${crewId}/me`, { invitations: "muted" });
    const phonesAsked = async (gameId: string): Promise<number> => {
      told = [];
      await asks(greg!, gameId, leon!);
      return told[0]!.devices.length;
    };
    const loose = await room(greg!);
    const { gameId: ofOne } = await h.start(greg!, one.crewId);
    await twoClues(ofOne);
    // A crew that went quiet by itself mutes nothing.
    await h.rows(
      "update crew_members set quiet_at = now() where user_id = $1",
      [leon!.id],
    );
    expect([await phonesAsked(loose), await phonesAsked(ofOne)]).toEqual([
      1, 1,
    ]);
    await quieten(one.crewId);
    expect([await phonesAsked(loose), await phonesAsked(ofOne)]).toEqual([
      1, 0,
    ]);
    await quieten(two.crewId);
    expect(await phonesAsked(loose)).toBe(0);
    // In the room, it is the room and its own crew that count.
    await h.seat(loose, leon!);
    expect(await phonesAsked(loose)).toBe(1);
  });

  it("is sent again to a browser its maker does not know yet, and the room is not told twice", async () => {
    const [greg, leon] = await h.people("Greg", "Leon");
    await addPhone(leon!);
    const web = {
      token: "https://fcm.googleapis.com/fcm/send/ask",
      platform: "web",
      keys: {
        p256dh:
          "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
        auth: "BTBZMqHH6r4Tts7J_aSIgg",
      },
    };
    await h.ok(leon!, "POST", "/devices", web, 204);
    const gameId = await room(greg!, leon!);
    session = (to) =>
      Promise.resolve(
        to.again === true
          ? { sent: 1, failed: 0, dead: [] }
          : { sent: 1, failed: 0, dead: [web.token] },
      );
    await asks(greg!, gameId, leon!);
    expect(told).toHaveLength(2);
    const [first, second] = told;
    expect(first).not.toHaveProperty("again");
    expect(first!.devices).toHaveLength(2);
    expect(second).toEqual({ ...first, again: true, devices: [web] });
    expect(said).toEqual(["asks to phones: 2 sent, 0 failed, 0 gone"]);
  });

  it("forgets a phone that is gone", async () => {
    const [greg, leon] = await h.people("Greg", "Leon");
    const token = await addPhone(leon!);
    const gameId = await room(greg!, leon!);
    session = () => Promise.resolve({ sent: 0, failed: 0, dead: [token] });
    await asks(greg!, gameId, leon!);
    expect(
      await h.rows("select 1 from device_tokens where token = $1", [token]),
    ).toEqual([]);
  });
});

describe("nothing is kept", () => {
  it("INV-7: upkeep deletes the asks and switches of a puzzle that is over, and no others", async () => {
    const [greg, leon] = await h.people("Greg", "Leon");
    const [over, on] = [await room(greg!, leon!), await room(greg!, leon!)];
    for (const gameId of [over, on]) {
      await asks(greg!, gameId, leon!);
      await mute(leon!, gameId);
    }
    // One that is filled in stands, and may come back.
    await fill(on, [1, 4, 7]);
    await h.solve(over);
    expect(await tidyAsks(h.db)).toBeGreaterThanOrEqual(2);
    const left = (table: string) =>
      h.rows(`select distinct game_id from ${table} where game_id = any($1)`, [
        [over, on],
      ]);
    expect(await left("clue_asks")).toEqual([{ game_id: on }]);
    expect(await left("clue_ask_mutes")).toEqual([{ game_id: on }]);
    expect(await tidyAsks(h.db)).toBe(0);
  });

  it("and the ones that no longer stand", async () => {
    const [greg, leon, maya] = await h.people("Greg", "Leon", "Maya");
    const crew = await h.crew(greg!, leon!, maya!);
    const gameId = await room(greg!);
    await asks(greg!, gameId, leon!);
    await asks(greg!, gameId, maya!);
    await h.ok(leon!, "DELETE", `/crews/${crew.crewId}/me`);
    await tidyAsks(h.db);
    expect((await rowsIn(gameId)).map((row) => row.user_id)).toEqual([
      maya!.id,
    ]);
  });

  it("deleting an account deletes what they asked and were asked, everywhere", async () => {
    const [greg, leon, maya] = await h.people("Greg", "Leon", "Maya");
    const gameId = await room(greg!, leon!, maya!);
    await asks(leon!, gameId, greg!);
    await asks(greg!, gameId, leon!);
    await asks(greg!, gameId, maya!);
    await mute(leon!, gameId);
    await h.ok(leon!, "DELETE", "/account");
    expect(
      (await rowsIn(gameId)).map((row) => [row.asked_by, row.user_id]),
    ).toEqual([[greg!.id, maya!.id]]);
    expect(
      await h.rows("select 1 from clue_ask_mutes where user_id = $1", [
        leon!.id,
      ]),
    ).toEqual([]);
  });
});
