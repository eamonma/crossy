// Crews: making one, its page, its link, coming in, leaving, removal and the end (PROTOCOL.md section
// 12d; design/crews/ARCHITECTURE.md). Over a real Postgres, as the API's own role.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { schema } from "@crossy/db";
import { preferredSlot, readCrewList, readCrewPage } from "@crossy/protocol";
import type { Crew, CrewGames, CrewLinkView, CrewPage } from "@crossy/protocol";
import {
  BOOT_TIMEOUT_MS,
  DAY,
  FACE,
  HOUR,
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

const names = (crew: Crew): (string | null)[] => crew.people.map((p) => p.name);
const crewOf = async (who: Person, crewId: string): Promise<Crew> =>
  (await h.ok<CrewPage>(who, "GET", `/crews/${crewId}`)).crew;
/** Ask people into a crew at a finish, and leave them asked. */
const ask: Harness["asked"] = (maker, others) => h.asked(maker, others);
const error = async (res: Response): Promise<unknown> => ({
  status: res.status,
  ...((await res.json()) as object),
  message: undefined,
});
const join = (who: Person, token: string) =>
  h.call(who, "POST", "/crews/join", { token });
/** The rest of a table for `who`'s crew, up to `chairs` in all. */
async function fillTo(chairs: number, token: string, inIt: number) {
  const more = await h.people(
    ...Array.from({ length: chairs - inIt }, (_, i) => `Extra ${i}`),
  );
  for (const person of more) {
    h.wait(1_000);
    expect((await join(person, token)).status).toBe(200);
  }
  return more;
}

describe("making a crew (PROTOCOL.md section 12d)", () => {
  it("needs a full account and the crews feature, and says nothing of itself without it", async () => {
    const plain = await h.person("Ada", "unflagged");
    const guest = await h.person("Guest", "guest");
    expect((await h.call(plain, "POST", "/crews", {})).status).toBe(404);
    expect(
      await error(await h.call(guest, "POST", "/crews", {})),
    ).toMatchObject({ status: 403, error: "FULL_ACCOUNT_REQUIRED" });
    expect((await h.call(guest, "GET", "/crews")).status).toBe(403);
    expect((await h.call(null, "GET", "/crews")).status).toBe(401);
    // Nothing but making one asks for the feature.
    expect(await h.ok(plain, "GET", "/crews")).toEqual({ crews: [] });
  });

  it("makes a crew of one with a link and nobody asked", async () => {
    const [maya] = await h.people("Maya");
    const res = await h.call(maya!, "POST", "/crews", {});
    expect(res.status).toBe(201);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const { crew } = (await res.json()) as { crew: Crew };
    expect(crew).toEqual({
      crewId: expect.any(String) as string,
      name: null,
      madeBy: maya!.id,
      canRemove: maya!.id,
      people: [
        {
          userId: maya!.id,
          name: "Maya",
          avatarUrl: `https://pictures.test/${maya!.id}.png`,
          slot: preferredSlot(maya!.id),
          joinedAt: new Date(h.clock.now).toISOString(),
          asked: false,
        },
      ],
      you: { invitations: "on", asked: [] },
      on: [],
      making: [],
      lastSolvedAt: null,
    });
    const page = await h.ok<CrewPage>(maya!, "GET", `/crews/${crew.crewId}`);
    expect(page.link).toMatch(
      /^https:\/\/crossy\.party\/crew\/[A-Za-z0-9_-]{22}$/,
    );
    expect(h.events.at(-1)).toEqual({
      distinctId: maya!.id,
      event: "crew_made",
      properties: { crewId: crew.crewId },
    });
  });

  it("asks the people of a finished room, keeps the room's colours, and makes the room its first puzzle", async () => {
    const [maya, theo, june] = await h.people("Maya", "Theo", "June");
    const { crew, gameId } = await ask(maya!, [theo!, june!]);
    expect(names(crew)[0]).toBe("Maya");
    expect([...names(crew)].sort()).toEqual(["June", "Maya", "Theo"]);
    expect(crew.people.map((p) => p.asked)).toEqual([false, true, true]);
    expect(crew.people.map((p) => p.joinedAt === null)).toEqual([
      false,
      true,
      true,
    ]);
    expect(new Set(crew.people.map((p) => p.slot)).size).toBe(3);
    // The host came into the room first, so there they wore the colour of their own hash.
    expect(crew.people[0]!.slot).toBe(preferredSlot(maya!.id));

    const page = await h.ok<CrewPage>(maya!, "GET", `/crews/${crew.crewId}`);
    expect(page.games).toEqual([
      {
        gameId,
        ...FACE,
        completedAt: expect.any(String) as string,
        seconds: 60,
        by: page.crew.people.map((p) => p.userId),
        others: 0,
        open: true,
        slop: null,
        canRemovePuzzle: true,
      },
    ]);
    expect(page.nextBefore).toBeNull();
    // The readers every client uses keep all of it.
    expect(readCrewPage(page)).toEqual(page);
    const list = await h.ok(maya!, "GET", "/crews");
    expect(readCrewList(list)).toEqual(list);
  });

  it("asks nobody who was not in that room, and nobody at all before the puzzle is solved", async () => {
    const [maya, theo, stranger] = await h.people("Maya", "Theo", "Stranger");
    const finished = await h.room([maya!, theo!]);
    const going = await h.room([maya!, theo!], "on");
    const make = (fromGameId: string, ...people: string[]) =>
      h.call(maya!, "POST", "/crews", { fromGameId, people });
    for (const res of [
      await make(finished, theo!.id, stranger!.id),
      await make(finished, "not an id"),
      await make(randomUUID(), theo!.id),
      await make("not an id", theo!.id),
      await h.call(stranger!, "POST", "/crews", {
        fromGameId: finished,
        people: [theo!.id],
      }),
    ])
      expect(await error(res)).toEqual({ status: 422, error: "NOT_TOGETHER" });
    expect(await error(await make(going, theo!.id))).toEqual({
      status: 404,
      error: "GAME_NOT_FOUND",
    });
    expect(
      (await h.call(maya!, "POST", "/crews", { people: [theo!.id] })).status,
    ).toBe(400);
    expect(await h.ok(maya!, "GET", "/crews")).toEqual({ crews: [] });
  });

  it("leaves a guest out, and says so by who was asked", async () => {
    const [maya, theo] = await h.people("Maya", "Theo");
    const guest = await h.person("Guest", "guest");
    const { crew } = await ask(maya!, [theo!, guest]);
    expect(names(crew)).toEqual(["Maya", "Theo"]);
  });

  it("has twelve chairs and no more, and gives twelve people twelve colours", async () => {
    const [maya, ...rest] = await h.people(
      ...Array.from({ length: 13 }, (_, i) => `Person ${i}`),
    );
    const gameId = await h.room([maya!, ...rest]);
    const make = (people: Person[]) =>
      h.call(maya!, "POST", "/crews", {
        fromGameId: gameId,
        people: people.map((p) => p.id),
      });
    expect(await error(await make(rest))).toEqual({
      status: 422,
      error: "CREW_FULL",
    });
    const res = await make(rest.slice(1));
    expect(res.status).toBe(201);
    const { crew } = (await res.json()) as { crew: Crew };
    expect(new Set(crew.people.map((p) => p.slot)).size).toBe(12);
  });

  it("answers with the crew these people already are, and asks nobody again", async () => {
    const [maya, theo] = await h.people("Maya", "Theo");
    const { crew } = await ask(maya!, [theo!]);
    const second = await h.room([theo!, maya!]);
    const res = await h.call(maya!, "POST", "/crews", {
      fromGameId: second,
      people: [theo!.id],
      name: "Another name",
    });
    expect(res.status).toBe(200);
    const again = (await res.json()) as { crew: Crew };
    expect(again.crew.crewId).toBe(crew.crewId);
    expect(again.crew.name).toBeNull();
    const asked = await h.rows(
      "select 1 from crew_invitations where user_id = $1",
      [theo!.id],
    );
    expect(asked).toHaveLength(1);
    const { games } = await h.ok<CrewGames>(
      maya!,
      "GET",
      `/crews/${crew.crewId}/games`,
    );
    expect(games.map((g) => g.gameId)[0]).toBe(second);
    expect(games).toHaveLength(2);
  });

  it("shows the second of two people who keep one table the first one's crew", async () => {
    const [maya, theo, june] = await h.people("Maya", "Theo", "June");
    const gameId = await h.room([maya!, theo!, june!]);
    const keep = (who: Person, ...people: Person[]) =>
      h.call(who, "POST", "/crews", {
        fromGameId: gameId,
        people: people.map((p) => p.id),
      });
    // At the same moment: one is made, the other is told of it.
    const both = await Promise.all([
      keep(maya!, theo!, june!),
      keep(theo!, maya!, june!),
    ]);
    const made = both.find((res) => res.status === 201)!;
    const kept = both.find((res) => res.status === 409)!;
    const { crew } = (await made.json()) as { crew: Crew };
    expect(await error(kept)).toEqual({
      status: 409,
      error: "CREW_KEPT",
      crewId: crew.crewId,
    });
    expect(
      await h.rows("select 1 from crews where created_by = any($1)", [
        [maya!.id, theo!.id],
      ]),
    ).toHaveLength(1);
  });

  it("tells nobody who was left out that the room has a crew", async () => {
    const [maya, theo, june] = await h.people("Maya", "Theo", "June");
    const { crew, gameId } = await ask(maya!, [june!]);
    await h.seat(gameId, theo!);
    const res = await h.call(theo!, "POST", "/crews", {
      fromGameId: gameId,
      people: [maya!.id],
    });
    expect(res.status).toBe(201);
    const text = await res.text();
    expect(text).not.toContain(crew.crewId);
    expect(
      await h.rows("select crew_id from games where game_id = $1", [gameId]),
    ).toEqual([{ crew_id: crew.crewId }]);
  });

  it("makes ten in a day, and then says when to come back", async () => {
    const [maya] = await h.people("Maya");
    for (let i = 0; i < 10; i += 1) {
      await h.ok(maya!, "POST", "/crews", {}, 201);
      h.wait(HOUR);
    }
    const res = await h.call(maya!, "POST", "/crews", {});
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe(String((14 * HOUR) / 1000));
    h.wait(14 * HOUR);
    await h.ok(maya!, "POST", "/crews", {}, 201);
  });

  it("stops at twenty crews for one person, by either door", async () => {
    const [maya, theo] = await h.people("Maya", "Theo");
    const { token } = await h.crew(theo!);
    for (let i = 0; i < 20; i += 1) {
      await h.ok(maya!, "POST", "/crews", {}, 201);
      h.wait(3 * HOUR);
    }
    const limit = { status: 422, error: "CREW_LIMIT" };
    expect(await error(await h.call(maya!, "POST", "/crews", {}))).toEqual(
      limit,
    );
    expect(await error(await join(maya!, token))).toEqual(limit);
  });

  it("counts two crews somebody comes into at once one after the other", async () => {
    const [maya, theo] = await h.people("Maya", "Theo");
    for (let i = 0; i < 19; i += 1) {
      await h.ok(maya!, "POST", "/crews", {}, 201);
      h.wait(3 * HOUR);
    }
    const doors = [(await h.crew(theo!)).token, (await h.crew(theo!)).token];
    const both = await Promise.all(doors.map((token) => join(maya!, token)));
    expect(both.map((res) => res.status).sort()).toEqual([200, 422]);
  });
});

describe("a crew's name", () => {
  it("is null until somebody names it, and an empty one takes it off", async () => {
    const [maya, theo] = await h.people("Maya", "Theo");
    const { crewId } = await h.crew(maya!, theo!);
    const name = async (who: Person, value: unknown) =>
      h.call(who, "PATCH", `/crews/${crewId}`, { name: value });
    const named = (await (await name(theo!, "  Sunday   crew ")).json()) as {
      crew: Crew;
    };
    expect(named.crew.name).toBe("Sunday crew");
    expect((await crewOf(maya!, crewId)).name).toBe("Sunday crew");
    await name(maya!, " ");
    expect((await crewOf(maya!, crewId)).name).toBeNull();

    expect(await error(await name(maya!, "x".repeat(41)))).toEqual({
      status: 422,
      error: "NAME_TOO_LONG",
    });
    expect(await error(await name(maya!, "a‮b"))).toEqual({
      status: 422,
      error: "NAME_INVALID",
    });
    expect((await name(maya!, undefined)).status).toBe(400);
  });

  it("can be given when the crew is made, by the same rules", async () => {
    const [maya] = await h.people("Maya");
    const { crew } = await h.ok<{ crew: Crew }>(maya!, "POST", "/crews", {
      name: "Night shift",
    });
    expect(crew.name).toBe("Night shift");
    const long = await h.call(maya!, "POST", "/crews", {
      name: "x".repeat(41),
    });
    expect(long.status).toBe(422);
  });
});

describe("a crew nobody else can read", () => {
  it("answers alike for one that does not exist and one the caller is not in", async () => {
    const [maya, theo, stranger] = await h.people("Maya", "Theo", "Stranger");
    // Asked is not in it.
    const { crew } = await ask(maya!, [theo!]);
    for (const who of [theo!, stranger!])
      for (const id of [crew.crewId, randomUUID(), "nonsense"])
        for (const [method, path, body] of [
          ["GET", ""],
          ["GET", "/games"],
          ["PATCH", "", { name: "Mine" }],
          ["PATCH", "/me", { invitations: "muted" }],
          ["PATCH", "/me", { seen: "removed" }],
          ["POST", "/link"],
          ["DELETE", `/people/${maya!.id}`],
        ] as const)
          expect(
            await error(await h.call(who, method, `/crews/${id}${path}`, body)),
            `${method} ${path} of ${id}`,
          ).toEqual({ status: 404, error: "CREW_NOT_FOUND" });
    expect((await crewOf(maya!, crew.crewId)).name).toBeNull();
  });
});

describe("the crew's link", () => {
  it("shows whoever holds it names, whole, and colours, and no id, picture or email", async () => {
    const maya = await h.person("Maya Okafor");
    const theo = await h.person("Theo Lindqvist");
    const june = await h.person("June Asked");
    const { crew, token } = await ask(maya, [theo, june]);
    await h.ok(theo, "POST", "/crews/join", { token });
    await h.ok(maya, "PATCH", `/crews/${crew.crewId}`, { name: "Sunday crew" });

    const res = await h.call(null, "GET", `/crews/link/${token}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const text = await res.text();
    const slot = (who: Person) =>
      crew.people.find((p) => p.userId === who.id)!.slot;
    expect(JSON.parse(text)).toEqual({
      name: "Sunday crew",
      // June was only asked, and has not said that she is part of this.
      people: [
        {
          name: "Maya Okafor",
          firstName: "Maya Okafor",
          slot: slot(maya),
        },
        {
          name: "Theo Lindqvist",
          firstName: "Theo Lindqvist",
          slot: slot(theo),
        },
      ],
      full: false,
    } satisfies CrewLinkView);
    for (const who of [maya, theo, june])
      for (const secret of [who.id, "pictures.test", "@", "June"])
        expect(text).not.toContain(secret);
    expect(text).not.toContain(crew.crewId);
  });

  it("reads null for someone with no name", async () => {
    const [maya] = await h.people("Maya");
    const { token } = await h.crew(maya!);
    await h.rows("update users set display_name = null where user_id = $1", [
      maya!.id,
    ]);
    const view = await h.ok<CrewLinkView>(null, "GET", `/crews/link/${token}`);
    expect(view.people[0]).toMatchObject({ name: null, firstName: null });
  });

  it("stops at once when somebody makes a new one, and says that it was replaced", async () => {
    const [maya, theo, june] = await h.people("Maya", "Theo", "June");
    const { crewId, token } = await h.crew(maya!, theo!);
    const { link } = await h.ok<{ link: string }>(
      theo!,
      "POST",
      `/crews/${crewId}/link`,
    );
    const next = link.split("/").at(-1)!;
    expect(next).not.toBe(token);
    const replaced = { status: 410, error: "CREW_LINK_REPLACED" };
    expect(
      await error(await h.call(null, "GET", `/crews/link/${token}`)),
    ).toEqual(replaced);
    expect(await error(await join(june!, token))).toEqual(replaced);
    expect((await join(june!, next)).status).toBe(200);
    expect(await h.tokenOf(crewId, maya!)).toBe(next);
  });

  it("leaves one live link when two people make a new one at once", async () => {
    const [maya, theo] = await h.people("Maya", "Theo");
    const { crewId } = await h.crew(maya!, theo!);
    const both = await Promise.all(
      [maya!, theo!].map((who) => h.call(who, "POST", `/crews/${crewId}/link`)),
    );
    expect(both.map((res) => res.status)).toEqual([200, 200]);
    const live = await h.rows(
      "select 1 from crew_links where crew_id = $1 and replaced_at is null",
      [crewId],
    );
    expect(live).toHaveLength(1);
  });

  it("does not find a link that never was", async () => {
    const [maya] = await h.people("Maya");
    for (const token of ["A".repeat(22), "short", "%00"]) {
      expect(
        await error(await h.call(null, "GET", `/crews/link/${token}`)),
      ).toEqual({ status: 404, error: "CREW_LINK_NOT_FOUND" });
      expect(await error(await join(maya!, token))).toEqual({
        status: 404,
        error: "CREW_LINK_NOT_FOUND",
      });
    }
    expect((await h.call(maya!, "POST", "/crews/join", {})).status).toBe(400);
  });

  it("limits how often one address reads links", async () => {
    const app = h.makeApp();
    const read = () =>
      app.request(`/crews/link/${"A".repeat(22)}`, {
        headers: { "x-real-ip": "203.0.113.9" },
      });
    for (let i = 0; i < 60; i += 1) expect((await read()).status).toBe(404);
    const res = await read();
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).not.toBeNull();
  });
});

describe("coming in by the link", () => {
  it("seats the newest last with a colour of their own, and answers the same a second time", async () => {
    const [maya, theo] = await h.people("Maya", "Theo");
    const { crewId, token } = await h.crew(maya!);
    const before = h.events.length;
    expect(await (await join(theo!, token)).json()).toEqual({ crewId });
    expect(await (await join(theo!, token)).json()).toEqual({ crewId });
    expect(h.events.slice(before)).toEqual([
      {
        distinctId: theo!.id,
        event: "crew_joined",
        properties: { crewId, by: "link" },
      },
    ]);
    const crew = await crewOf(theo!, crewId);
    expect(names(crew)).toEqual(["Maya", "Theo"]);
    expect(crew.people[1]!.asked).toBe(false);
    expect(crew.people[1]!.slot).not.toBe(crew.people[0]!.slot);
  });

  it("sits somebody who was asked in the chair the question held, and does not ask them again", async () => {
    const [maya, theo, june] = await h.people("Maya", "Theo", "June");
    const { crew, token } = await ask(maya!, [theo!, june!]);
    h.wait(MINUTE);
    await h.ok(june!, "POST", "/crews/join", { token });
    const after = await crewOf(june!, crew.crewId);
    // The chair was set when they were asked, so an answer moves nobody.
    expect(after.people.map((p) => p.userId)).toEqual(
      crew.people.map((p) => p.userId),
    );
    expect(after.people.map((p) => p.slot)).toEqual(
      crew.people.map((p) => p.slot),
    );
    expect(
      await h.rows(
        "select joined_at from crew_invitations where user_id = $1",
        [june!.id],
      ),
    ).toEqual([{ joined_at: new Date(h.clock.now) }]);
  });

  it("gives the twelfth chair to one of two who take it at once", async () => {
    const [maya, a, b] = await h.people("Maya", "A", "B");
    const { crewId, token } = await h.crew(maya!);
    await fillTo(11, token, 1);
    const both = await Promise.all([join(a!, token), join(b!, token)]);
    expect(both.map((res) => res.status).sort()).toEqual([200, 422]);
    const full = both.find((res) => res.status === 422)!;
    expect(await error(full)).toEqual({ status: 422, error: "CREW_FULL" });
    expect((await crewOf(maya!, crewId)).people).toHaveLength(12);
    const view = await h.ok<CrewLinkView>(null, "GET", `/crews/link/${token}`);
    expect(view.full).toBe(true);
  });

  it("keeps the chair of somebody who was asked when every other is taken", async () => {
    const [maya, theo, late] = await h.people("Maya", "Theo", "Late");
    const { token } = await ask(maya!, [theo!]);
    await fillTo(12, token, 2);
    expect((await join(late!, token)).status).toBe(422);
    expect((await join(theo!, token)).status).toBe(200);
  });
});

describe("leaving, removal and the end", () => {
  it("lets somebody who left come back, as the newest", async () => {
    const [maya, theo, june] = await h.people("Maya", "Theo", "June");
    const { crewId, token } = await h.crew(maya!, theo!, june!);
    expect((await crewOf(june!, crewId)).canRemove).toBe(maya!.id);

    await h.ok(maya!, "DELETE", `/crews/${crewId}/me`, undefined, 204);
    // Whoever has been in longest, now that the maker has gone.
    const without = await crewOf(june!, crewId);
    // Theo and June were asked at one instant, and are told apart by id.
    expect([...names(without)].sort()).toEqual(["June", "Theo"]);
    expect(without.canRemove).toBe(theo!.id);
    expect(without.madeBy).toBe(maya!.id);

    h.wait(MINUTE);
    await h.ok(maya!, "POST", "/crews/join", { token });
    const back = await crewOf(maya!, crewId);
    expect(names(back)).toEqual([...names(without), "Maya"]);
    expect(back.canRemove).toBe(theo!.id);
  });

  it("puts somebody who was asked, joined, left and came back at the end of the table too", async () => {
    const [maya, theo, june] = await h.people("Maya", "Theo", "June");
    const { crew, token } = await ask(maya!, [theo!]);
    for (const who of [theo!, june!]) {
      h.wait(MINUTE);
      await h.ok(who, "POST", "/crews/join", { token });
    }
    await h.ok(theo!, "DELETE", `/crews/${crew.crewId}/me`);
    h.wait(MINUTE);
    await h.ok(theo!, "POST", "/crews/join", { token });
    expect(names(await crewOf(theo!, crew.crewId))).toEqual([
      "Maya",
      "June",
      "Theo",
    ]);
  });

  it("answers a second leaving like the first, and leaving somewhere they never were", async () => {
    const [maya, theo] = await h.people("Maya", "Theo");
    const { crewId } = await h.crew(maya!, theo!);
    for (const id of [crewId, crewId, randomUUID(), "nonsense"])
      await h.ok(theo!, "DELETE", `/crews/${id}/me`, undefined, 204);
  });

  it("lets whoever has been in longest remove a person, who the link does not let back in", async () => {
    const [maya, theo, june] = await h.people("Maya", "Theo", "June");
    const { crewId, token } = await h.crew(maya!, theo!, june!);
    const gameId = await h.room([maya!, theo!]);
    const remove = (by: Person, who: Person) =>
      h.call(by, "DELETE", `/crews/${crewId}/people/${who.id}`);
    const forbidden = { status: 403, error: "FORBIDDEN" };
    expect(await error(await remove(theo!, june!))).toEqual(forbidden);
    expect(await error(await remove(maya!, maya!))).toEqual(forbidden);
    expect((await remove(maya!, theo!)).status).toBe(204);
    expect((await remove(maya!, theo!)).status).toBe(204);

    expect(names(await crewOf(maya!, crewId))).toEqual(["Maya", "June"]);
    expect((await h.call(theo!, "GET", `/crews/${crewId}`)).status).toBe(404);
    expect(await error(await join(theo!, token))).toEqual({
      status: 403,
      error: "DENIED",
    });
    // The rooms they were in are not touched.
    expect((await h.call(theo!, "GET", `/games/${gameId}`)).status).toBe(200);
    // Home has said so. Only they and the people in the crew can say it.
    await h.ok(theo!, "PATCH", `/crews/${crewId}/me`, { seen: "removed" }, 204);
    expect(
      await h.rows("select told_at from crew_removals where user_id = $1", [
        theo!.id,
      ]),
    ).toEqual([{ told_at: new Date(h.clock.now) }]);
  });

  it("seats or refuses somebody who is removed as they press Join, and never both", async () => {
    const [maya, theo] = await h.people("Maya", "Theo");
    const { crew, token } = await ask(maya!, [theo!]);
    const path = `/crews/${crew.crewId}/people/${theo!.id}`;
    const [came] = await Promise.all([
      join(theo!, token),
      h.call(maya!, "DELETE", path),
    ]);
    // Taking a question back does not close the link, so either order lets them in.
    expect(came.status).toBe(200);
    await h.ok(maya!, "DELETE", path, undefined, 204);
    expect((await join(theo!, token)).status).toBe(403);
  });

  it("lets whoever asked take a question back, and the link still works for that person", async () => {
    const [maya, theo, june, omar] = await h.people(
      "Maya",
      "Theo",
      "June",
      "Omar",
    );
    const { crew, token } = await ask(maya!, [theo!, june!]);
    await h.ok(omar!, "POST", "/crews/join", { token });
    h.wait(MINUTE);
    // Omar neither asked June nor has been in longest.
    const path = `/crews/${crew.crewId}/people/${june!.id}`;
    expect((await h.call(omar!, "DELETE", path)).status).toBe(403);
    await h.ok(maya!, "DELETE", path, undefined, 204);
    expect(names(await crewOf(maya!, crew.crewId))).not.toContain("June");
    await h.ok(june!, "POST", "/crews/join", { token });

    // Once Maya has left and come back she is not first, and still asked Theo.
    await h.ok(maya!, "DELETE", `/crews/${crew.crewId}/me`);
    h.wait(MINUTE);
    await h.ok(maya!, "POST", "/crews/join", { token });
    expect((await crewOf(maya!, crew.crewId)).canRemove).toBe(omar!.id);
    const theirs = `/crews/${crew.crewId}/people/${theo!.id}`;
    await h.ok(maya!, "DELETE", theirs, undefined, 204);
    await h.ok(maya!, "DELETE", theirs, undefined, 204);
    expect((await h.call(maya!, "DELETE", path)).status).toBe(403);
  });

  it("ends with the last person: the link stops, and the rooms go on without it", async () => {
    const [maya, theo] = await h.people("Maya", "Theo");
    const { crew, gameId, token } = await ask(maya!, [theo!]);
    const later = await h.start(maya!, crew.crewId);
    await h.ok(maya!, "POST", `/crews/${crew.crewId}/link`);
    await h.ok(maya!, "DELETE", `/crews/${crew.crewId}/me`);
    const gone = { status: 404, error: "CREW_LINK_NOT_FOUND" };
    expect(await error(await join(theo!, token))).toEqual(gone);
    expect(
      await error(await h.call(null, "GET", `/crews/link/${token}`)),
    ).toEqual(gone);

    // Asked again at the same finish by the same person: a crew that has gone keeps nothing.
    const again = await h.call(theo!, "POST", "/crews", {
      fromGameId: gameId,
      people: [maya!.id],
    });
    expect(again.status).toBe(201);
    const next = ((await again.json()) as { crew: Crew }).crew;

    const there = () =>
      h.rows("select 1 from crews where crew_id = $1", [crew.crewId]);
    h.wait(ENDED_KEPT_MS);
    await tidyCrews(h.db, new Date(h.clock.now));
    expect(await there()).toHaveLength(1);
    h.wait(1);
    expect(await tidyCrews(h.db, new Date(h.clock.now))).toBe(1);
    expect(await there()).toHaveLength(0);
    const crewOf = (id: string) =>
      h.rows("select crew_id from games where game_id = $1", [id]);
    expect(await crewOf(later.gameId)).toEqual([{ crew_id: null }]);
    expect(await crewOf(gameId)).toEqual([{ crew_id: next.crewId }]);
    expect((await h.call(theo!, "GET", `/games/${gameId}`)).status).toBe(200);
  });

  it("lets somebody in or ends the crew when they join as the last person leaves", async () => {
    for (let i = 0; i < 5; i += 1) {
      const [maya, theo] = await h.people("Maya", "Theo");
      const { crewId, token } = await h.crew(maya!);
      const [came] = await Promise.all([
        join(theo!, token),
        h.call(maya!, "DELETE", `/crews/${crewId}/me`),
      ]);
      const [crew] = await h.rows(
        "select ended_at is null as lives from crews where crew_id = $1",
        [crewId],
      );
      expect(came.status).toBe(crew!.lives === true ? 200 : 404);
    }
  });

  it("keeps when people were in a crew, each time, and tells nobody", async () => {
    const [maya, theo, june] = await h.people("Maya", "Theo", "June");
    const { crewId, token } = await h.crew(maya!, theo!, june!);
    const times = () =>
      h.rows(
        `select user_id, joined_at, left_at from crew_times
          where crew_id = $1 order by left_at`,
        [crewId],
      );
    const since = async (who: Person): Promise<Date> =>
      (
        await h.rows(
          "select joined_at from crew_members where crew_id = $1 and user_id = $2",
          [crewId, who.id],
        )
      )[0]!.joined_at as Date;
    // Nobody has left, so there is nothing here. The time each is in is on their chair.
    expect(await times()).toEqual([]);

    const first = await since(theo!);
    const left = h.wait(3 * DAY + 1234);
    await h.ok(theo!, "DELETE", `/crews/${crewId}/me`);
    // A second press is nothing new.
    await h.ok(theo!, "DELETE", `/crews/${crewId}/me`);
    const back = h.wait(DAY + 567);
    expect((await join(theo!, token)).status).toBe(200);
    const again = h.wait(HOUR + 89);
    await h.ok(theo!, "DELETE", `/crews/${crewId}/me`);
    const junes = await since(june!);
    const removed = h.wait(HOUR + 321);
    await h.ok(maya!, "DELETE", `/crews/${crewId}/people/${june!.id}`);
    expect(await times()).toEqual([
      { user_id: theo!.id, joined_at: first, left_at: left },
      { user_id: theo!.id, joined_at: back, left_at: again },
      { user_id: june!.id, joined_at: junes, left_at: removed },
    ]);

    // Everything the crew, and the two who went, can read about it.
    const dates = [first, left, back, again, junes, removed].map((at) =>
      at.toISOString(),
    );
    for (const who of [maya!, theo!, june!])
      for (const path of [
        "/crews",
        `/crews/${crewId}`,
        `/crews/${crewId}/games`,
        `/crews/${crewId}/tiles`,
        `/crews/link/${token}`,
        "/invitations",
        "/me",
      ]) {
        const body = await (await h.call(who, "GET", path)).text();
        for (const at of dates) expect(body, path).not.toContain(at);
      }
    // And no code of the API's can read them by mistake.
    await expect(h.db.select().from(schema.crewTimes)).rejects.toThrow(
      /permission denied/,
    );
  });

  it("the times go with the crew as its last person leaves, and with an account from every crew", async () => {
    const [maya, theo, ivo] = await h.people("Maya", "Theo", "Ivo");
    const stays = await h.crew(maya!, theo!);
    const ends = await h.crew(ivo!, theo!);
    const whose = async (crewId: string) =>
      (
        await h.rows("select user_id from crew_times where crew_id = $1", [
          crewId,
        ])
      ).map((row) => row.user_id);
    h.wait(DAY);
    for (const { crewId } of [stays, ends])
      await h.ok(theo!, "DELETE", `/crews/${crewId}/me`);
    expect(await whose(ends.crewId)).toEqual([theo!.id]);
    await h.ok(ivo!, "DELETE", `/crews/${ends.crewId}/me`);
    expect(await whose(ends.crewId)).toEqual([]);

    // Theo left this one before he deleted his account. Maya is in it as she deletes hers.
    expect(await whose(stays.crewId)).toEqual([theo!.id]);
    await h.ok(theo!, "DELETE", "/account");
    expect(await whose(stays.crewId)).toEqual([]);
    const june = await h.person("June");
    expect((await join(june, stays.token)).status).toBe(200);
    h.wait(DAY);
    await h.ok(maya!, "DELETE", "/account");
    expect(await whose(stays.crewId)).toEqual([]);
  });

  it("somebody leaves even when the clock has gone back since they came", async () => {
    const [maya, theo] = await h.people("Maya", "Theo");
    const { crewId } = await h.crew(maya!, theo!);
    h.wait(-HOUR);
    await h.ok(theo!, "DELETE", `/crews/${crewId}/me`);
    h.wait(HOUR);
    const [time] = await h.rows(
      "select left_at = joined_at as none from crew_times where crew_id = $1",
      [crewId],
    );
    expect(time).toEqual({ none: true });
  });

  it("takes a deleted account out of every crew, and frees the chairs kept for it (section 8)", async () => {
    const [maya, theo, june] = await h.people("Maya", "Theo", "June");
    const first = await h.crew(maya!, theo!);
    const alone = await h.crew(maya!);
    const asking = await ask(june!, [maya!, theo!]);
    const { token } = await ask(maya!, [june!]);
    await h.ok(maya!, "DELETE", "/account");

    expect(names(await crewOf(theo!, first.crewId))).toEqual(["Theo"]);
    expect((await crewOf(theo!, first.crewId)).canRemove).toBe(theo!.id);
    expect(names(await crewOf(june!, asking.crew.crewId))).toEqual([
      "June",
      "Theo",
    ]);
    // She was the last person in both of these.
    for (const link of [alone.token, token])
      expect((await h.call(null, "GET", `/crews/link/${link}`)).status).toBe(
        404,
      );
  });
});

describe("the crew's page", () => {
  it("shows what is being solved, who has it open, and nobody else in the room", async () => {
    const [maya, theo, stranger] = await h.people("Maya", "Theo", "Stranger");
    const { crewId } = await h.crew(maya!, theo!);
    const gameId = await h.room([theo!, stranger!], "on");
    const closed = await h.room([theo!], "on");
    await h.close(closed);
    await h.rows("update games set crew_id = $1 where game_id = any($2)", [
      crewId,
      [gameId, closed],
    ]);
    h.rooms.set(gameId, new Set([theo!.id, stranger!.id]));
    const { on } = await crewOf(maya!, crewId);
    expect(on).toEqual([
      {
        gameId,
        ...FACE,
        startedBy: theo!.id,
        startedAt: expect.any(String) as string,
        here: [theo!.id],
        inRoom: false,
        slop: null,
      },
    ]);
    expect((await crewOf(theo!, crewId)).on[0]!.inRoom).toBe(true);
    // Null is not nobody.
    h.rooms.set(gameId, null);
    expect((await crewOf(maya!, crewId)).on[0]!.here).toBeNull();
  });

  it("INV-6: shows somebody who was not there how a puzzle went, and no letter, clue or invite code", async () => {
    const [maya, theo, stranger] = await h.people("Maya", "Theo", "Stranger");
    const { crewId } = await h.crew(maya!, theo!);
    const gameId = await h.room([theo!, stranger!]);
    // Maya comes in by the room's own link once it is solved. She did not solve it.
    h.wait(MINUTE);
    const late = await h.person("Late");
    await h.seat(gameId, late);
    await h.rows("update games set crew_id = $1 where game_id = $2", [
      crewId,
      gameId,
    ]);
    const res = await h.call(maya!, "GET", `/crews/${crewId}/games`);
    const text = await res.text();
    const { games } = JSON.parse(text) as CrewGames;
    expect(games[0]).toMatchObject({
      gameId,
      by: [theo!.id],
      others: 1,
      seconds: 60,
      open: false,
    });
    const codes = await h.rows("select invite_code from games");
    for (const secret of [
      ...SECRETS,
      stranger!.id,
      ...codes.map((row) => String(row.invite_code)),
    ])
      expect(text).not.toContain(secret);
  });

  it("falls back to the wall clock for how long a puzzle took, and to null", async () => {
    const [maya] = await h.people("Maya");
    const { crewId } = await h.crew(maya!);
    for (const stats of [{}, { solveTimeSeconds: 90 }]) {
      h.wait(MINUTE);
      const gameId = await h.room([maya!], "on");
      await h.solve(gameId, stats);
      await h.rows("update games set crew_id = $1 where game_id = $2", [
        crewId,
        gameId,
      ]);
    }
    const { games } = await h.ok<CrewGames>(
      maya!,
      "GET",
      `/crews/${crewId}/games`,
    );
    expect(games.map((g) => g.seconds)).toEqual([90, null, 60]);
  });

  it("pages through older puzzles ten at a time", async () => {
    const [maya] = await h.people("Maya");
    const { crewId } = await h.crew(maya!);
    const made: string[] = [];
    for (let i = 0; i < 20; i += 1) made.unshift(await h.room([maya!]));
    await h.rows("update games set crew_id = $1 where game_id = any($2)", [
      crewId,
      made,
    ]);
    const page = await h.ok<CrewPage>(maya!, "GET", `/crews/${crewId}`);
    const seen = page.games.map((g) => g.gameId);
    expect(seen).toHaveLength(10);
    let { nextBefore } = page;
    while (nextBefore !== null) {
      const more: CrewGames = await h.ok(
        maya!,
        "GET",
        `/crews/${crewId}/games?before=${nextBefore}`,
      );
      seen.push(...more.games.map((g) => g.gameId));
      nextBefore = more.nextBefore;
    }
    expect(seen.slice(0, 20)).toEqual(made);
    // With the room the crew was made from.
    expect(seen).toHaveLength(21);
    const bad = await h.call(maya!, "GET", `/crews/${crewId}/games?before=x`);
    expect(bad.status).toBe(400);
  });

  it("lists crews by when each was last played", async () => {
    const [maya] = await h.people("Maya");
    const first = await h.crew(maya!);
    const second = await h.crew(maya!);
    const ids = async () =>
      (await h.ok<{ crews: Crew[] }>(maya!, "GET", "/crews")).crews.map(
        (crew) => crew.crewId,
      );
    expect(await ids()).toEqual([second.crewId, first.crewId]);
    const gameId = await h.room([maya!]);
    await h.rows("update games set crew_id = $1 where game_id = $2", [
      first.crewId,
      gameId,
    ]);
    expect(await ids()).toEqual([first.crewId, second.crewId]);
  });
});

describe("a person's own switch, which nobody else is told of", () => {
  it("is on, muted or quiet to them, and changes nothing anybody else can read", async () => {
    const [maya, theo] = await h.people("Maya", "Theo");
    const { crewId, token } = await h.crew(maya!, theo!);
    const seen = async (): Promise<string> =>
      [
        await (await h.call(maya!, "GET", "/crews")).text(),
        await (await h.call(maya!, "GET", `/crews/${crewId}`)).text(),
        await (await h.call(null, "GET", `/crews/link/${token}`)).text(),
      ].join();
    const mine = async () => (await crewOf(theo!, crewId)).you.invitations;
    const set = (body: object) =>
      h.ok(theo!, "PATCH", `/crews/${crewId}/me`, body, 204);
    const before = await seen();

    await set({ invitations: "muted" });
    expect(await mine()).toBe("muted");
    expect(await seen()).toBe(before);
    await set({ invitations: "on" });
    expect(await mine()).toBe("on");

    await h.rows(
      "update crew_members set quiet_at = now() where user_id = $1",
      [theo!.id],
    );
    expect(await mine()).toBe("quiet");
    expect(await seen()).toBe(before);
    await set({ seen: "quiet" });
    expect(await mine()).toBe("quiet");
    const [row] = await h.rows(
      "select quiet_told_at from crew_members where user_id = $1",
      [theo!.id],
    );
    expect(row!.quiet_told_at).toEqual(new Date(h.clock.now));
    await set({ invitations: "on" });
    expect(await mine()).toBe("on");

    for (const body of [{}, { invitations: "quiet" }, { seen: "on" }])
      expect(
        (await h.call(theo!, "PATCH", `/crews/${crewId}/me`, body)).status,
      ).toBe(400);
  });

  it("says nothing of somebody who was asked and has pressed Not now", async () => {
    const [maya, theo] = await h.people("Maya", "Theo");
    const { crew } = await ask(maya!, [theo!]);
    const read = async () =>
      (await h.call(maya!, "GET", `/crews/${crew.crewId}`)).text();
    const before = await read();
    await h.rows(
      "update crew_invitations set passed_at = $2, aside_at = $2 where user_id = $1",
      [theo!.id, new Date(h.clock.now)],
    );
    expect(await read()).toBe(before);
    // Nor does the chair go when the thirty days do.
    h.wait(31 * DAY);
    expect(await read()).toBe(before);
  });
});

describe("GET /me names crews for whoever one has reached (PROTOCOL.md section 12d)", () => {
  const features = async (who: Person) =>
    (await h.ok<{ features: string[] }>(who, "GET", "/me")).features;

  it("is for people in one, asked into one, or removed and not yet told, whatever their flag", async () => {
    const maya = await h.person("Maya");
    const theo = await h.person("Theo", "unflagged");
    const june = await h.person("June", "unflagged");
    expect(await features(maya)).toEqual(["crews"]);
    expect(await features(theo)).toEqual([]);

    const { crew, token } = await ask(maya, [theo, june]);
    expect(await features(theo)).toEqual(["crews"]);
    // It opens nothing else: only the flag lets a person make one.
    expect((await h.call(theo, "POST", "/crews", {})).status).toBe(404);
    await h.ok(theo, "POST", "/crews/join", { token });
    expect(await features(theo)).toEqual(["crews"]);

    await h.ok(maya, "DELETE", `/crews/${crew.crewId}/people/${theo.id}`);
    expect(await features(theo)).toEqual(["crews"]);
    await h.ok(theo, "PATCH", `/crews/${crew.crewId}/me`, { seen: "removed" });
    expect(await features(theo)).toEqual([]);

    await h.ok(maya, "DELETE", `/crews/${crew.crewId}/people/${june.id}`);
    expect(await features(june)).toEqual([]);
  });
});
