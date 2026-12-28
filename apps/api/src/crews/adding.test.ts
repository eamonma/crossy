// Asking people from a finished room into a crew that exists (PROTOCOL.md section 12d, "Adding people"),
// and making a new crew from a crew's own room. Over a real Postgres, as the API's own role.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Crew, CrewGames } from "@crossy/protocol";
import { BOOT_TIMEOUT_MS, DAY, MINUTE, startHarness } from "./testing";
import type { Harness, Person } from "./testing";

let h: Harness;
beforeAll(async () => {
  h = await startHarness();
}, BOOT_TIMEOUT_MS);
afterAll(() => h?.stop(), 60_000);

const error = async (res: Response): Promise<unknown> => ({
  status: res.status,
  ...((await res.json()) as object),
  message: undefined,
});
const add = (
  who: Person,
  crewId: string,
  fromGameId: string,
  ...people: Person[]
) =>
  h.call(who, "POST", `/crews/${crewId}/people`, {
    fromGameId,
    people: people.map((p) => p.id),
  });
const added = async (...args: Parameters<typeof add>): Promise<Crew> => {
  const res = await add(...args);
  expect(res.status).toBe(200);
  return ((await res.json()) as { crew: Crew }).crew;
};
const crewOf = async (who: Person, crewId: string): Promise<Crew> =>
  (await h.ok<{ crew: Crew }>(who, "GET", `/crews/${crewId}`)).crew;
const chairOf = (crew: Crew, who: Person) =>
  crew.people.find((p) => p.userId === who.id);
const questionsTo = (who: Person) =>
  h.rows(
    "select crew_id, asked_by from crew_invitations where user_id = $1 and game_id is null",
    [who.id],
  );
const crewIdOf = async (gameId: string): Promise<unknown> =>
  (await h.rows("select crew_id from games where game_id = $1", [gameId]))[0]!
    .crew_id;
/** The rest of the crew, up to `chairs` in all, by its link. */
async function fillTo(chairs: number, token: string, inIt: number) {
  for (const more of await h.people(
    ...Array.from({ length: chairs - inIt }, (_, i) => `Extra ${i}`),
  )) {
    h.wait(1_000);
    await h.ok(more, "POST", "/crews/join", { token });
  }
}

describe("adding people to a crew (PROTOCOL.md section 12d)", () => {
  it("asks somebody extra from a finished room, who finds the invitation at that finish", async () => {
    const [maya, oskar] = await h.people("Maya", "Oskar");
    // Only making a crew asks for the feature.
    const theo = await h.person("Theo", "unflagged");
    const { crewId } = await h.crew(maya!, theo);
    const gameId = await h.room([maya!, theo, oskar!]);

    const crew = await added(theo, crewId, gameId, oskar!);
    expect(crew.people.map((p) => [p.name, p.asked])).toEqual([
      ["Maya", false],
      ["Theo", false],
      ["Oskar", true],
    ]);
    expect(new Set(crew.people.map((p) => p.slot)).size).toBe(3);
    const { waiting } = await h.invitations(oskar!);
    expect(waiting).toMatchObject([
      {
        kind: "crew",
        fromGameId: gameId,
        askedBy: { userId: theo.id, inCrew: true },
        crew: { crewId },
      },
    ]);
    // No crew had the room, so it is one of this crew's puzzles now.
    const { games } = await h.ok<CrewGames>(
      maya!,
      "GET",
      `/crews/${crewId}/games`,
    );
    expect(games[0]).toMatchObject({ gameId, others: 0 });

    await h.ok(oskar!, "POST", `/invitations/${waiting[0]!.invitationId}/join`);
    expect(chairOf(await crewOf(oskar!, crewId), oskar!)!.asked).toBe(false);
  });

  it("keeps the colour the room gave the person, where the crew has it free", async () => {
    const [maya, theo, oskar] = await h.people("Maya", "Theo", "Oskar");
    const { crewId } = await h.crew(maya!, theo!);
    const gameId = await h.room([oskar!, maya!, theo!]);
    const before = await crewOf(maya!, crewId);
    const taken = before.people.map((p) => p.slot);
    const crew = await added(maya!, crewId, gameId, oskar!);
    const slot = chairOf(crew, oskar!)!.slot;
    expect(taken).not.toContain(slot);
    // Oskar came into the room first, so there he wore the colour of his own hash.
    const own = (await h.crew(oskar!)).people[0]!.slot;
    if (!taken.includes(own)) expect(slot).toBe(own);
    expect(crew.people.slice(0, 2)).toEqual(before.people);
  });

  it("tells only the person who asked whom they asked, and lets that person take the invitation back", async () => {
    const [maya, theo, oskar] = await h.people("Maya", "Theo", "Oskar");
    const { crewId } = await h.crew(maya!, theo!);
    const gameId = await h.room([maya!, theo!, oskar!]);
    const crew = await added(theo!, crewId, gameId, oskar!);
    expect(crew.you).toEqual({ invitations: "on", asked: [oskar!.id] });
    const res = await h.call(maya!, "GET", `/crews/${crewId}`);
    const hers = ((await res.json()) as { crew: Crew }).crew;
    expect(hers.you).toEqual({ invitations: "on", asked: [] });
    expect(hers.people).toEqual(crew.people);

    await h.ok(
      theo!,
      "DELETE",
      `/crews/${crewId}/people/${oskar!.id}`,
      undefined,
      204,
    );
    expect((await crewOf(theo!, crewId)).you.asked).toEqual([]);
  });

  it("answers somebody who is not in the crew as if there were none, whatever else is wrong", async () => {
    const [maya, theo, oskar] = await h.people("Maya", "Theo", "Oskar");
    // Theo has been asked, which is not being in it.
    const { crew } = await h.asked(maya!, [theo!]);
    const gameId = await h.room([maya!, theo!, oskar!]);
    for (const who of [theo!, oskar!])
      for (const [id, room] of [
        [crew.crewId, gameId],
        [crew.crewId, randomUUID()],
        [randomUUID(), gameId],
        ["nonsense", gameId],
      ] as const)
        expect(await error(await add(who, id, room, oskar!))).toEqual({
          status: 404,
          error: "CREW_NOT_FOUND",
        });
    expect(await questionsTo(oskar!)).toEqual([]);
    expect(await crewIdOf(gameId)).toBeNull();
  });

  it("asks nobody who was not in that room, and nobody before the puzzle is solved", async () => {
    const [maya, theo, oskar, stranger] = await h.people(
      "Maya",
      "Theo",
      "Oskar",
      "Stranger",
    );
    const { crewId } = await h.crew(maya!, theo!);
    const finished = await h.room([maya!, oskar!]);
    const going = await h.room([maya!, oskar!], "on");
    const together = { status: 422, error: "NOT_TOGETHER" };
    expect(
      await error(await add(maya!, crewId, finished, oskar!, stranger!)),
    ).toEqual(together);
    // Theo is in the crew and was not in the room.
    expect(await error(await add(theo!, crewId, finished, oskar!))).toEqual(
      together,
    );
    for (const room of [randomUUID(), "nonsense"])
      expect(await error(await add(maya!, crewId, room, oskar!))).toEqual(
        together,
      );
    expect(await error(await add(maya!, crewId, going, oskar!))).toEqual({
      status: 404,
      error: "GAME_NOT_FOUND",
    });
    for (const body of [{}, { people: [oskar!.id] }, { fromGameId: finished }])
      expect(
        (await h.call(maya!, "POST", `/crews/${crewId}/people`, body)).status,
      ).toBe(400);
    expect(await questionsTo(oskar!)).toEqual([]);
    expect(await crewIdOf(finished)).toBeNull();
  });

  it("leaves out a guest and somebody removed from the crew, and does not say why", async () => {
    const [maya, theo, oskar, lena] = await h.people(
      "Maya",
      "Theo",
      "Oskar",
      "Lena",
    );
    const guest = await h.person("Guest", "guest");
    const { crewId } = await h.crew(maya!, theo!, oskar!);
    await h.ok(maya!, "DELETE", `/crews/${crewId}/people/${oskar!.id}`);
    const gameId = await h.room([theo!, oskar!, guest, lena!]);
    const res = await add(theo!, crewId, gameId, oskar!, guest, lena!);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { crew: Crew };
    expect(Object.keys(body)).toEqual(["crew", "puzzleIn"]);
    expect(body.crew.people.map((p) => p.name)).toEqual([
      "Maya",
      "Theo",
      "Lena",
    ]);
    expect(
      (await questionsTo(oskar!)).filter((row) => row.asked_by === theo!.id),
    ).toEqual([]);
  });

  it("asks somebody who left, who may come back", async () => {
    const [maya, theo, oskar] = await h.people("Maya", "Theo", "Oskar");
    const { crewId } = await h.crew(maya!, theo!, oskar!);
    await h.ok(oskar!, "DELETE", `/crews/${crewId}/me`);
    const gameId = await h.room([maya!, theo!, oskar!]);
    const crew = await added(maya!, crewId, gameId, oskar!);
    expect(chairOf(crew, oskar!)!.asked).toBe(true);
  });

  it("asks nobody twice, and says nothing of somebody who pressed Not now", async () => {
    const [maya, theo, oskar] = await h.people("Maya", "Theo", "Oskar");
    const { crewId } = await h.crew(maya!, theo!);
    const gameId = await h.room([maya!, theo!, oskar!]);
    const first = await added(maya!, crewId, gameId, oskar!);
    const { waiting } = await h.invitations(oskar!);
    await h.ok(oskar!, "PATCH", `/invitations/${waiting[0]!.invitationId}`, {
      mark: "passed",
    });
    expect(await added(maya!, crewId, gameId, oskar!)).toEqual(first);
    // Theo is in it already, and that is no error either.
    await added(maya!, crewId, gameId, theo!, oskar!);
    expect(await questionsTo(oskar!)).toHaveLength(1);
    expect((await h.invitations(oskar!)).waiting).toEqual([]);
  });

  it("writes one question when two people add the same person at once", async () => {
    const [maya, theo, oskar] = await h.people("Maya", "Theo", "Oskar");
    const { crewId } = await h.crew(maya!, theo!);
    const gameId = await h.room([maya!, theo!, oskar!]);
    const both = await Promise.all(
      [maya!, theo!].map((who) => add(who, crewId, gameId, oskar!)),
    );
    expect(both.map((res) => res.status)).toEqual([200, 200]);
    expect(await questionsTo(oskar!)).toHaveLength(1);
    // Two rooms are two locks, so here the crew's own is what keeps them apart.
    const lena = await h.person("Lena");
    const rooms = [
      await h.room([maya!, lena]),
      await h.room([theo!, lena]),
    ] as const;
    const again = await Promise.all([
      add(maya!, crewId, rooms[0], lena),
      add(theo!, crewId, rooms[1], lena),
    ]);
    expect(again.map((res) => res.status)).toEqual([200, 200]);
    expect(await questionsTo(lena)).toHaveLength(1);
  });

  it("gives the twelfth chair to one of two people added at once, and none when there are too few", async () => {
    const [maya, theo, a, b] = await h.people("Maya", "Theo", "A", "B");
    const { crewId, token } = await h.crew(maya!, theo!);
    await fillTo(11, token, 2);
    const rooms = [
      await h.room([maya!, a!, b!]),
      await h.room([theo!, a!, b!]),
    ] as const;
    const full = { status: 422, error: "CREW_FULL" };
    expect(await error(await add(maya!, crewId, rooms[0], a!, b!))).toEqual(
      full,
    );
    expect(await crewIdOf(rooms[0])).toBeNull();
    const both = await Promise.all([
      add(maya!, crewId, rooms[0], a!),
      add(theo!, crewId, rooms[1], b!),
    ]);
    expect(both.map((res) => res.status).sort()).toEqual([200, 422]);
    expect(await error(both.find((res) => res.status === 422)!)).toEqual(full);
    expect((await crewOf(maya!, crewId)).people).toHaveLength(12);
  });

  it("gives one chair to somebody who is added as they come in by the link", async () => {
    for (let i = 0; i < 5; i += 1) {
      const [maya, theo, oskar] = await h.people("Maya", "Theo", "Oskar");
      const { crewId, token } = await h.crew(maya!, theo!);
      const gameId = await h.room([maya!, oskar!]);
      const both = await Promise.all([
        add(maya!, crewId, gameId, oskar!),
        h.call(oskar!, "POST", "/crews/join", { token }),
      ]);
      expect(both.map((res) => res.status)).toEqual([200, 200]);
      const crew = await crewOf(maya!, crewId);
      expect(crew.people).toHaveLength(3);
      expect(chairOf(crew, oskar!)!.asked).toBe(false);
      expect((await h.invitations(oskar!)).waiting).toEqual([]);
    }
  });

  it("never asks somebody who is removed as they are added", async () => {
    for (let i = 0; i < 5; i += 1) {
      const [maya, theo, oskar] = await h.people("Maya", "Theo", "Oskar");
      const { crewId } = await h.crew(maya!, theo!, oskar!);
      const gameId = await h.room([theo!, oskar!]);
      await Promise.all([
        h.ok(maya!, "DELETE", `/crews/${crewId}/people/${oskar!.id}`),
        added(theo!, crewId, gameId, oskar!),
      ]);
      expect(chairOf(await crewOf(maya!, crewId), oskar!)).toBeUndefined();
    }
  });

  it("keeps the thirty days between two questions from one person, and does not tell that person", async () => {
    const [maya, theo, oskar] = await h.people("Maya", "Theo", "Oskar");
    const { crewId } = await h.crew(maya!, theo!);
    const earlier = await h.asked(maya!, [oskar!]);
    const gameId = await h.room([maya!, theo!, oskar!]);
    const crew = await added(maya!, crewId, gameId, oskar!);
    expect(chairOf(crew, oskar!)!.asked).toBe(true);
    const listed = async () =>
      (await h.invitations(oskar!)).waiting.map((row) => row.crew.crewId);
    expect(await listed()).toEqual([earlier.crew.crewId]);
    h.wait(30 * DAY);
    expect(await listed()).toEqual([crewId, earlier.crew.crewId]);
  });

  it("leaves a room with the crew that has it, and mentions that crew to nobody", async () => {
    const [maya, theo, oskar, lena] = await h.people(
      "Maya",
      "Theo",
      "Oskar",
      "Lena",
    );
    const theirs = await h.crew(oskar!, lena!);
    const { crewId } = await h.crew(maya!, theo!);
    const { gameId } = await h.start(oskar!, theirs.crewId);
    for (const who of [maya!, theo!]) await h.seat(gameId, who);
    h.wait(MINUTE);
    await h.solve(gameId);
    const res = await add(maya!, crewId, gameId, oskar!);
    expect(res.status).toBe(200);
    expect(await res.text()).not.toContain(theirs.crewId);
    expect(await crewIdOf(gameId)).toBe(theirs.crewId);
  });

  it("tells somebody in the room nothing of its crew until they are asked", async () => {
    const [maya, theo, oskar] = await h.people("Maya", "Theo", "Oskar");
    const { crewId } = await h.crew(maya!, theo!);
    const { gameId } = await h.start(maya!, crewId);
    await h.seat(gameId, oskar!);
    h.wait(MINUTE);
    await h.solve(gameId);
    const reads = async () =>
      Promise.all(
        [`/games/${gameId}`, "/games", "/invitations", "/crews"].map(
          async (path) => (await h.call(oskar!, "GET", path)).text(),
        ),
      );
    for (const text of await reads()) expect(text).not.toContain(crewId);
    await added(maya!, crewId, gameId, oskar!);
    const [room, rooms, asked] = await reads();
    for (const text of [room, rooms]) expect(text).not.toContain(crewId);
    expect(asked).toContain(crewId);
  });

  it("makes a finished room the crew's puzzle with nobody to ask", async () => {
    const [maya, theo] = await h.people("Maya", "Theo");
    const { crewId } = await h.crew(maya!, theo!);
    const gameId = await h.room([maya!, theo!]);
    await added(maya!, crewId, gameId);
    expect(await crewIdOf(gameId)).toBe(crewId);
  });

  it("limits how often one person adds people", async () => {
    const [maya, theo] = await h.people("Maya", "Theo");
    const { crewId } = await h.crew(maya!, theo!);
    const gameId = await h.room([maya!, theo!]);
    for (let i = 0; i < 30; i += 1) await added(maya!, crewId, gameId);
    const res = await add(maya!, crewId, gameId);
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).not.toBeNull();
    await added(theo!, crewId, gameId);
  });
});

describe("making a new crew where there is one already (PROTOCOL.md section 12d)", () => {
  const make = (who: Person, fromGameId: string, ...people: Person[]) =>
    h.call(who, "POST", "/crews", {
      fromGameId,
      people: people.map((p) => p.id),
    });
  /** A puzzle Maya and Theo's crew started, that Oskar came into by the room's own link. */
  async function crewRoom() {
    const [maya, theo, oskar] = await h.people("Maya", "Theo", "Oskar");
    const { crewId } = await h.crew(maya!, theo!);
    const { gameId } = await h.start(maya!, crewId);
    for (const who of [theo!, oskar!]) await h.seat(gameId, who);
    h.wait(MINUTE);
    await h.solve(gameId);
    return { maya: maya!, theo: theo!, oskar: oskar!, crewId, gameId };
  }

  it("makes one from the crew's own room, and the room stays where it is", async () => {
    const { maya, theo, oskar, crewId, gameId } = await crewRoom();
    const res = await make(maya, gameId, theo, oskar);
    expect(res.status).toBe(201);
    const { crew } = (await res.json()) as { crew: Crew };
    expect(crew.crewId).not.toBe(crewId);
    expect(await crewIdOf(gameId)).toBe(crewId);
  });

  it("shows the second of two people who make one there the first one's crew", async () => {
    const { maya, theo, oskar, gameId } = await crewRoom();
    const both = await Promise.all([
      make(maya, gameId, theo, oskar),
      make(theo, gameId, maya, oskar),
    ]);
    const made = both.find((res) => res.status === 201)!;
    const { crew } = (await made.json()) as { crew: Crew };
    expect(await error(both.find((res) => res.status === 409)!)).toEqual({
      status: 409,
      error: "CREW_KEPT",
      crewId: crew.crewId,
    });
  });

  it("shows somebody who has just been added that crew, in place of making one", async () => {
    const [maya, theo, oskar] = await h.people("Maya", "Theo", "Oskar");
    const { crewId } = await h.crew(maya!, theo!);
    // Another crew has the room, so the question is all that says so.
    const other = await h.crew(oskar!);
    const { gameId } = await h.start(oskar!, other.crewId);
    for (const who of [maya!, theo!]) await h.seat(gameId, who);
    h.wait(MINUTE);
    await h.solve(gameId);
    await added(maya!, crewId, gameId, oskar!);
    expect(await error(await make(oskar!, gameId, maya!, theo!))).toEqual({
      status: 409,
      error: "CREW_KEPT",
      crewId,
    });
    // Once Oskar has answered, a new crew is a choice and not a race.
    const { waiting } = await h.invitations(oskar!);
    await h.ok(oskar!, "POST", `/invitations/${waiting[0]!.invitationId}/join`);
    expect((await make(oskar!, gameId, maya!)).status).toBe(201);
  });
});
