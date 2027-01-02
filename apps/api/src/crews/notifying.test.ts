// Invitations as notifications (PROTOCOL.md section 12d, "Notifications"): who is sent one, when, in what
// words, and that nobody waits for it. What Apple is sent of each is vectors/crews/notification.json; here
// a fake session takes what the API asks it to send.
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
import type { Crew, Device, InvitationToSend } from "@crossy/protocol";
import { devicesOf } from "../devices/repository";
import { createInvitationNotifier } from "./notifying";
import type { InvitationNotifier, InvitationPush, Pushed } from "./push";
import { BOOT_TIMEOUT_MS, DAY, MINUTE, SECRETS, startHarness } from "./testing";
import type { Harness, Person } from "./testing";

interface Asked {
  readonly invitation: InvitationToSend;
  readonly devices: readonly Device[];
}
let asked: Asked[] = [];
const fine = (to: Asked): Promise<Pushed> =>
  Promise.resolve({ sent: to.devices.length, failed: 0, dead: [] });
let answer = fine;
const push: InvitationPush = {
  send(invitation, devices) {
    const one = { invitation, devices };
    asked.push(one);
    return answer(one);
  },
};

let h: Harness;
let notifier: InvitationNotifier;
beforeAll(async () => {
  h = await startHarness(({ db, clock }) => {
    notifier = createInvitationNotifier({
      db,
      push,
      now: () => new Date(clock.now),
      // Never by itself: a test says when the wait is over, by `sent`.
      questionWaitMs: DAY,
    });
    return { invitationNotifier: notifier, webPushEnabled: true };
  });
}, BOOT_TIMEOUT_MS);
afterAll(async () => {
  await h?.stop();
});

let said: string[];
beforeEach(() => {
  asked = [];
  answer = fine;
  said = [];
  for (const how of ["log", "warn", "error"] as const)
    vi.spyOn(console, how).mockImplementation((...all: unknown[]) => {
      said.push(all.map(String).join(" "));
    });
});
afterEach(() => vi.restoreAllMocks());

let phones = 0;
/** People who each have a phone registered. */
async function withPhones(...names: string[]): Promise<Person[]> {
  const people = await h.people(...names);
  for (const one of people) await addPhone(one);
  return people;
}
async function addPhone(who: Person): Promise<string> {
  const token = (phones += 1).toString(16).padStart(64, "0");
  const body = { token, environment: "production" };
  await h.ok(who, "POST", "/devices", body, 204);
  return token;
}
/** The wait is over: what has been asked of the session once everything is done. */
async function sent(): Promise<readonly InvitationToSend[]> {
  await notifier.settled();
  return asked.map(({ invitation }) => invitation);
}
const words = (all: readonly InvitationToSend[]) =>
  all.map(({ title, body }) => [title, body]);

describe("a puzzle started for a crew", () => {
  it("is one notification for each of the others who has a phone, and none for whoever started", async () => {
    const [maya, theo, priya] = await withPhones(
      "Maya Lindqvist",
      "Theo",
      "Priya",
    );
    const oskar = await h.person("Oskar");
    const crew = await h.crew(maya!, theo!, priya!, oskar);
    await h.ok(maya!, "PATCH", `/crews/${crew.crewId}`, {
      name: "Sunday crew",
    });
    await sent();
    asked = [];

    const { gameId } = await h.start(maya!, crew.crewId);
    const all = await sent();
    expect(all).toHaveLength(2);
    expect(words(all)).toEqual([
      ["Maya Lindqvist started Second Breakfast", "Sunday crew"],
      ["Maya Lindqvist started Second Breakfast", "Sunday crew"],
    ]);
    for (const [who, i] of [
      [theo!, 0],
      [priya!, 1],
    ] as const) {
      const [waiting] = (await h.invitations(who)).waiting;
      const mine = asked.find(
        ({ invitation }) => invitation.invitationId === waiting!.invitationId,
      );
      expect(mine?.invitation, `${i}`).toMatchObject({
        kind: "puzzle",
        crewId: crew.crewId,
        gameId,
        askedAt: waiting!.askedAt,
      });
      expect(mine?.devices).toEqual(await devicesOf(h.db, who.id));
    }
  });

  it("goes to every phone a person has, of either kind", async () => {
    const [maya, theo] = await withPhones("Maya", "Theo");
    const droid = { token: "fJq3:kR2m_Zb-9", platform: "android" };
    await h.ok(theo!, "POST", "/devices", droid, 204);
    const crew = await h.crew(maya!, theo!);
    await sent();
    asked = [];
    await h.start(maya!, crew.crewId);
    await sent();
    expect(asked.map(({ devices }) => devices.length)).toEqual([2]);
    expect(asked[0]!.devices).toContainEqual(droid);
  });

  it("has no second line for a crew nobody named, and names a puzzle that has no title by its size", async () => {
    const [maya, theo] = await withPhones("Maya", "Theo");
    const crew = await h.crew(maya!, theo!);
    await sent();
    asked = [];
    const puzzleId = await h.puzzle();
    await h.rows("update puzzles set title = '  ' where puzzle_id = $1", [
      puzzleId,
    ]);
    await h.start(maya!, crew.crewId, puzzleId);
    expect(words(await sent())).toEqual([
      ["Maya started 3 × 3 crossword", null],
    ]);
  });

  it("calls a person by the whole of their name, tidied, and Someone for none", async () => {
    const [maya, theo] = await withPhones(
      " Wilhelmina  Cholmondeley-Featherstone",
      "Theo",
    );
    const crew = await h.crew(maya!, theo!);
    await sent();
    asked = [];
    await h.start(maya!, crew.crewId);
    expect((await sent())[0]!.title).toBe(
      "Wilhelmina Cholmondeley-Featherstone started Second Breakfast",
    );

    asked = [];
    await h.rows("update users set display_name = null where user_id = $1", [
      theo!.id,
    ]);
    await h.start(theo!, crew.crewId);
    expect((await sent())[0]!.title).toBe("Someone started Second Breakfast");
  });

  it("cuts a title that would fill the screen, never inside a character", async () => {
    const [maya, theo] = await withPhones("Maya", "Theo");
    const crew = await h.crew(maya!, theo!);
    await sent();
    asked = [];
    const puzzleId = await h.puzzle();
    await h.rows("update puzzles set title = $2 where puzzle_id = $1", [
      puzzleId,
      "🧩".repeat(5_000),
    ]);
    await h.start(maya!, crew.crewId, puzzleId);
    const [{ title }] = (await sent()) as [InvitationToSend];
    expect(title).toMatch(/^Maya started (🧩)+…$/u);
    expect([...title].length).toBeLessThan(130);
  });

  it("is not sent to somebody who muted the crew, or for whom it has gone quiet", async () => {
    const [maya, theo, priya] = await withPhones("Maya", "Theo", "Priya");
    const crew = await h.crew(maya!, theo!, priya!);
    await h.ok(theo!, "PATCH", `/crews/${crew.crewId}/me`, {
      invitations: "muted",
    });
    for (let i = 0; i < 3; i += 1) {
      await h.start(maya!, crew.crewId);
      h.wait(2 * DAY);
    }
    await sent();
    asked = [];
    // Three went by without Priya, so the fourth is not written for her.
    await h.start(maya!, crew.crewId);
    expect(await sent()).toEqual([]);
  });

  it("is one start however often Start is pressed", async () => {
    const [maya, theo] = await withPhones("Maya", "Theo");
    const crew = await h.crew(maya!, theo!);
    await sent();
    asked = [];
    const puzzleId = await h.puzzle();
    await h.start(maya!, crew.crewId, puzzleId);
    await h.ok(maya!, "POST", "/games", { puzzleId, crewId: crew.crewId }, 200);
    expect(await sent()).toHaveLength(1);
  });

  it("is nothing to a room of no crew", async () => {
    const maya = (await withPhones("Maya"))[0]!;
    await h.ok(maya, "POST", "/games", { puzzleId: await h.puzzle() }, 201);
    expect(await sent()).toEqual([]);
  });
});

describe("a person invited to a crew", () => {
  it("is told once the wait is over, in one line", async () => {
    const [maya, theo] = await withPhones("Maya", "Theo");
    const { crew } = await h.asked(maya!, [theo!]);
    expect(asked).toEqual([]);
    const all = await sent();
    expect(words(all)).toEqual([["Maya invited you to a crew", null]]);
    expect(all[0]).toMatchObject({
      kind: "crew",
      crewId: crew.crewId,
      gameId: null,
    });
  });

  it("reads the crew's name in the line itself", async () => {
    const [maya, theo] = await withPhones("Maya", "Theo");
    const gameId = await h.room([maya!, theo!]);
    await h.ok(maya!, "POST", "/crews", {
      name: "Sunday crew",
      fromGameId: gameId,
      people: [theo!.id],
    });
    expect(words(await sent())).toEqual([
      ["Maya invited you to Sunday crew", null],
    ]);
  });

  it("is told of the puzzle and not of the crew when both are one press", async () => {
    const [maya, theo] = await withPhones("Maya", "Theo");
    const { crew } = await h.asked(maya!, [theo!]);
    await h.start(maya!, crew.crewId);
    expect(words(await sent())).toEqual([
      ["Maya started Second Breakfast", null],
    ]);
  });

  it("is told nothing when it was taken back, answered or seen while it waited", async () => {
    const [maya, theo, priya, oskar] = await withPhones(
      "Maya",
      "Theo",
      "Priya",
      "Oskar",
    );
    const { crew, token } = await h.asked(maya!, [theo!, priya!, oskar!]);
    await h.ok(maya!, "DELETE", `/crews/${crew.crewId}/people/${theo!.id}`);
    await h.ok(priya!, "POST", "/crews/join", { token });
    const [seen] = (await h.invitations(oskar!)).waiting;
    await h.ok(oskar!, "PATCH", `/invitations/${seen!.invitationId}`, {
      mark: "aside",
    });
    expect(await sent()).toEqual([]);
  });

  it("is told when they are added at a later finish, and nobody who was there already", async () => {
    const [maya, theo, oskar] = await withPhones("Maya", "Theo", "Oskar");
    const crew = await h.crew(maya!, theo!);
    await sent();
    asked = [];
    const gameId = await h.room([maya!, theo!, oskar!]);
    const body = { fromGameId: gameId, people: [theo!.id, oskar!.id] };
    await h.ok(theo!, "POST", `/crews/${crew.crewId}/people`, body);
    expect(words(await sent())).toEqual([["Theo invited you to a crew", null]]);
    expect(asked[0]!.devices).toEqual(await devicesOf(h.db, oskar!.id));
  });

  it("is not told of a second question held back by the first (30 days)", async () => {
    const [maya, theo] = await withPhones("Maya", "Theo");
    await h.asked(maya!, [theo!]);
    await sent();
    asked = [];
    h.wait(MINUTE);
    const oskar = await h.person("Oskar");
    await h.asked(maya!, [theo!, oskar]);
    expect(await sent()).toEqual([]);
  });

  it("is told of what was waiting when the API stops, and not twice", async () => {
    const [maya, theo] = await withPhones("Maya", "Theo");
    await h.asked(maya!, [theo!]);
    await notifier.stop();
    expect(asked).toHaveLength(1);
    expect(await sent()).toHaveLength(1);
  });

  it("is told by the clock alone when nothing stops", async () => {
    const [maya, theo] = await withPhones("Maya", "Theo");
    const { crew } = await h.asked(maya!, [theo!]);
    await sent();
    const id = (await h.invitations(theo!)).waiting[0]!.invitationId;
    asked = [];
    const quick = createInvitationNotifier({
      db: h.db,
      push,
      now: () => new Date(h.clock.now),
      questionWaitMs: 5,
    });
    quick.written([{ id, userId: theo!.id, kind: "crew" }]);
    await waitFor(() => expect(asked).toHaveLength(1));
    expect(asked[0]!.invitation.crewId).toBe(crew.crewId);
    await quick.settled();
  });
});

describe("the session's answer", () => {
  it("is never waited for by whoever started, and a fault there changes nothing", async () => {
    const [maya, theo] = await withPhones("Maya", "Theo");
    const crew = await h.crew(maya!, theo!);
    await sent();
    let release = (): void => {};
    answer = () =>
      new Promise((_, reject) => {
        release = () => reject(new Error(`SECRET ${phones}`));
      });
    const { gameId } = await h.start(maya!, crew.crewId);
    expect((await h.invitations(theo!)).waiting[0]!.game!.gameId).toBe(gameId);
    await waitFor(() => expect(asked.at(-1)!.invitation.gameId).toBe(gameId));
    release();
    await notifier.settled();
    expect(said.join("\n")).not.toContain("SECRET");
  });

  it("forgets the phones Apple or Google says are gone, and not one registered again since", async () => {
    const [maya, theo, priya] = await withPhones("Maya", "Theo", "Priya");
    const droid = { token: "fJq3:gone_Zb-9", platform: "android" };
    await h.ok(theo!, "POST", "/devices", droid, 204);
    const crew = await h.crew(maya!, theo!, priya!);
    await sent();
    answer = async (to) => {
      const [mine] = to.devices;
      const theirs = (await devicesOf(h.db, priya!.id)).some(
        ({ token }) => token === mine!.token,
      );
      if (theirs) {
        h.wait(1);
        await h.ok(priya!, "POST", "/devices", mine, 204);
      }
      return { sent: 0, failed: 0, dead: to.devices.map(({ token }) => token) };
    };
    await h.start(maya!, crew.crewId);
    await notifier.settled();
    expect(await devicesOf(h.db, theo!.id)).toEqual([]);
    expect(await devicesOf(h.db, priya!.id)).toHaveLength(1);
  });

  it("sends once more to a browser its maker does not know yet, and to it alone, and keeps it", async () => {
    const [maya, theo] = await withPhones("Maya", "Theo");
    const crew = await h.crew(maya!, theo!);
    await sent();
    const web = {
      token: "https://fcm.googleapis.com/fcm/send/new",
      platform: "web",
      keys: {
        p256dh:
          "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
        auth: "BTBZMqHH6r4Tts7J_aSIgg",
      },
    };
    await h.ok(theo!, "POST", "/devices", web, 204);
    asked = [];
    said = [];
    answer = (to) =>
      Promise.resolve(
        asked.length < 3
          ? {
              sent: to.devices.length - 1,
              failed: 0,
              dead: [web.token],
            }
          : { sent: 1, failed: 0, dead: [] },
      );
    await h.start(maya!, crew.crewId);
    const all = await sent();
    expect(asked.map(({ devices }) => devices.length)).toEqual([2, 1, 1]);
    expect(asked[2]!.devices).toEqual([web]);
    expect(new Set(all.map((one) => one.invitationId)).size).toBe(1);
    expect(said).toEqual(["invitations to phones: 2 sent, 0 failed, 0 gone"]);
    // Said to be gone every time, it is still kept: it is new.
    asked = [];
    answer = () => Promise.resolve({ sent: 0, failed: 0, dead: [web.token] });
    await h.start(maya!, crew.crewId);
    await sent();
    expect(asked).toHaveLength(3);
    expect(await devicesOf(h.db, theo!.id)).toContainEqual(web);
    // And ten minutes later it is asked about once, and forgotten.
    h.wait(10 * MINUTE);
    asked = [];
    await h.start(maya!, crew.crewId);
    await sent();
    expect(asked).toHaveLength(1);
    expect(await devicesOf(h.db, theo!.id)).toHaveLength(1);
  });

  it("is logged as counts, with no token, name or title", async () => {
    const [maya, theo] = await withPhones("Mayahime", "Theodora");
    const crew = await h.crew(maya!, theo!);
    await sent();
    said = [];
    answer = (to) =>
      Promise.resolve({ sent: 0, failed: 1, dead: [to.devices[0]!.token] });
    await h.start(maya!, crew.crewId);
    await notifier.settled();
    expect(said).toEqual(["invitations to phones: 0 sent, 1 failed, 1 gone"]);
  });
});

describe("what leaves the API", () => {
  it("INV-6: is a name, a title and three ids, and never a letter, a clue, a code or an address", async () => {
    const [maya, theo] = await withPhones("Maya", "Theo");
    const crew = await h.crew(maya!, theo!);
    await sent();
    asked = [];
    const { inviteCode } = await h.start(maya!, crew.crewId);
    await sent();
    expect(Object.keys(asked[0]!.invitation).sort()).toEqual([
      "askedAt",
      "body",
      "crewId",
      "gameId",
      "invitationId",
      "kind",
      "title",
    ]);
    const all = JSON.stringify(asked);
    for (const secret of [
      ...SECRETS,
      inviteCode,
      crew.token,
      "pictures.test",
      theo!.id,
      maya!.id,
    ])
      expect(all).not.toContain(secret);
  });

  it("tells whoever started nothing of who has a phone", async () => {
    const [maya, theo] = await withPhones("Maya", "Theo");
    const crew = await h.crew(maya!, theo!);
    const one = await h.call(maya!, "POST", "/games", {
      puzzleId: await h.puzzle(),
      crewId: crew.crewId,
    });
    const [token] = await devicesOf(h.db, theo!.id);
    await h.ok(null, "POST", "/devices/forget", { token: token!.token }, 204);
    h.wait(MINUTE);
    const two = await h.call(maya!, "POST", "/games", {
      puzzleId: await h.puzzle(),
      crewId: crew.crewId,
    });
    const shape = (body: object) => Object.keys(body).sort();
    expect(shape((await one.json()) as Crew)).toEqual(
      shape((await two.json()) as Crew),
    );
  });
});
