// Starting a puzzle for a crew (PROTOCOL.md section 12d, "Starting a puzzle" and "Quiet"): who is asked,
// what is written with the game, and that nobody can tell who was not asked. Over a real Postgres.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Crew, CrewPage } from "@crossy/protocol";
import { addGameWithHost } from "../games/create";
import { generateInviteCode } from "../games/invite-code";
import { BOOT_TIMEOUT_MS, DAY, HOUR, MINUTE, startHarness } from "./testing";
import type { Harness, Person } from "./testing";

let h: Harness;
beforeAll(async () => {
  h = await startHarness();
}, BOOT_TIMEOUT_MS);
afterAll(() => h?.stop(), 60_000);

/** Who a puzzle asked, by name. */
const askedTo = async (gameId: string): Promise<string[]> =>
  (
    await h.rows(
      `select u.display_name as name from crew_invitations i join users u on u.user_id = i.user_id
        where i.game_id = $1 order by 1`,
      [gameId],
    )
  ).map((row) => String(row.name));
const switchOf = async (who: Person, crewId: string) =>
  (await h.ok<CrewPage>(who, "GET", `/crews/${crewId}`)).crew.you.invitations;
const patchMe = (who: Person, crewId: string, body: object) =>
  h.ok(who, "PATCH", `/crews/${crewId}/me`, body, 204);

describe("starting a puzzle for a crew", () => {
  it("makes an ordinary room, asks each of the others, and gives it the crew's colours", async () => {
    const [maya, theo, june] = await h.people("Maya", "Theo", "June");
    const { crewId } = await h.crew(maya!, theo!, june!);
    const puzzleId = await h.puzzle();
    const before = h.events.length;
    const res = await h.call(theo!, "POST", "/games", {
      puzzleId,
      crewId: crewId.toUpperCase(),
      name: "Late one",
    });
    expect(res.status).toBe(201);
    const game = (await res.json()) as { gameId: string };
    // The usual answer. It does not say how many people were asked.
    expect(game).toEqual({
      gameId: expect.any(String) as string,
      inviteCode: expect.stringMatching(/^[2-9A-HJ-NP-Z]{8}$/) as string,
      puzzleId,
      name: "Late one",
      createdBy: theo!.id,
      role: "host",
    });
    expect(await askedTo(game.gameId)).toEqual(["June", "Maya"]);

    const { crew } = await h.ok<CrewPage>(maya!, "GET", `/crews/${crewId}`);
    const [row] = await h.rows(
      "select crew_id, crew_slots from games where game_id = $1",
      [game.gameId],
    );
    expect(row).toEqual({
      crew_id: crewId,
      crew_slots: Object.fromEntries(
        crew.people.map((p) => [p.userId, p.slot]),
      ),
    });
    expect(h.events.slice(before)).toEqual([
      {
        distinctId: theo!.id,
        event: "room_created",
        properties: { roomId: game.gameId, puzzleId },
      },
      {
        distinctId: theo!.id,
        event: "crew_game_started",
        properties: { crewId, roomId: game.gameId },
      },
    ]);
  });

  it("is for people in the crew, and a game with no crew stays what it was", async () => {
    const [maya, theo] = await h.people("Maya", "Theo");
    const { crew } = await h.asked(maya!, [theo!]);
    const puzzleId = await h.puzzle();
    for (const [who, crewId] of [
      [theo!, crew.crewId],
      [maya!, randomUUID()],
      [maya!, "nonsense"],
    ] as const) {
      const res = await h.call(who, "POST", "/games", { puzzleId, crewId });
      expect(res.status).toBe(404);
      expect(await res.json()).toMatchObject({ error: "CREW_NOT_FOUND" });
    }
    expect(
      (await h.call(maya!, "POST", "/games", { puzzleId, crewId: 7 })).status,
    ).toBe(400);
    const plain = await h.ok<{ gameId: string }>(maya!, "POST", "/games", {
      puzzleId,
      crewId: null,
    });
    expect(
      await h.rows("select crew_id, crew_slots from games where game_id = $1", [
        plain.gameId,
      ]),
    ).toEqual([{ crew_id: null, crew_slots: null }]);
  });

  it("answers a second press within a minute with the first game, pressed one after the other or at once", async () => {
    const [maya, theo] = await h.people("Maya", "Theo");
    const { crewId } = await h.crew(maya!, theo!);
    const puzzleId = await h.puzzle();
    const press = (who = maya!) =>
      h.call(who, "POST", "/games", { puzzleId, crewId });
    const before = h.events.length;
    const both = await Promise.all([press(), press()]);
    expect(both.map((res) => res.status).sort()).toEqual([200, 201]);
    const [one, two] = await Promise.all(both.map((res) => res.json()));
    expect(one).toEqual(two);
    h.wait(MINUTE - 1);
    expect(await (await press()).json()).toEqual(one);
    // Said once.
    expect(h.events.slice(before)).toHaveLength(2);
    // Another person's start is their own, and so is a minute later's.
    expect((await press(theo!)).status).toBe(201);
    h.wait(1);
    expect((await press()).status).toBe(201);
  });

  it("stops at ten an hour for a person and twenty a day for a crew", async () => {
    const [maya, theo, june] = await h.people("Maya", "Theo", "June");
    const { crewId } = await h.crew(maya!, theo!, june!);
    for (let i = 0; i < 10; i += 1) await h.start(maya!, crewId);
    const start = async (who: Person) =>
      h.call(who, "POST", "/games", { puzzleId: await h.puzzle(), crewId });
    const hour = await start(maya!);
    expect(hour.status).toBe(429);
    expect(hour.headers.get("retry-after")).not.toBeNull();
    for (let i = 0; i < 10; i += 1) await h.start(theo!, crewId);
    const day = await start(june!);
    expect(day.status).toBe(429);
    expect(Number(day.headers.get("retry-after"))).toBeGreaterThan(23 * 3600);
    h.wait(DAY);
    expect((await start(june!)).status).toBe(201);
  });

  it("tries another invite code when one is taken, and nothing else again", async () => {
    const [maya] = await h.people("Maya");
    const gameId = await h.room([maya!]);
    const [taken] = await h.rows(
      "select invite_code as code, puzzle_id, puzzle_snapshot as data from games where game_id = $1",
      [gameId],
    );
    const fresh = generateInviteCode();
    const mint = vi
      .fn<() => string>()
      .mockReturnValueOnce(String(taken!.code))
      .mockReturnValue(fresh);
    const game = {
      puzzleId: String(taken!.puzzle_id),
      puzzleSnapshot: taken!.data,
      createdBy: maya!.id,
      name: null,
    };
    const made = await h.db.transaction((tx) =>
      addGameWithHost(tx, game, mint),
    );
    expect(made.inviteCode).toBe(fresh);
    expect(mint).toHaveBeenCalledTimes(2);

    // Any other clash or fault in that transaction is not a code in use, so it is not tried again.
    mint.mockClear();
    mint.mockReturnValue(generateInviteCode());
    await expect(
      h.db.transaction((tx) =>
        addGameWithHost(tx, { ...game, createdBy: randomUUID() }, mint),
      ),
    ).rejects.toThrow(/violates foreign key/);
    expect(mint).toHaveBeenCalledTimes(1);
  });
});

describe("who is asked", () => {
  it("asks nobody who muted the crew, and asks them again once they turn it on", async () => {
    const [maya, theo, june] = await h.people("Maya", "Theo", "June");
    const { crewId } = await h.crew(maya!, theo!, june!);
    await patchMe(theo!, crewId, { invitations: "muted" });
    expect(await askedTo((await h.start(maya!, crewId)).gameId)).toEqual([
      "June",
    ]);
    await patchMe(theo!, crewId, { invitations: "on" });
    expect(await askedTo((await h.start(maya!, crewId)).gameId)).toEqual([
      "June",
      "Theo",
    ]);
  });

  it("goes quiet when three in a row have gone by, says so once, and starts again when they come in", async () => {
    const [maya, theo] = await h.people("Maya", "Theo");
    const { crewId } = await h.crew(maya!, theo!);
    for (let i = 0; i < 3; i += 1) {
      const { gameId } = await h.start(maya!, crewId);
      expect(await askedTo(gameId)).toEqual(["Theo"]);
      await h.solve(gameId);
    }
    // Solved in minutes. They have not gone by before a day has.
    h.wait(HOUR);
    const { gameId: fourth } = await h.start(maya!, crewId);
    expect(await askedTo(fourth)).toEqual(["Theo"]);
    h.wait(DAY);

    const quiet = await h.start(maya!, crewId);
    expect(await askedTo(quiet.gameId)).toEqual([]);
    expect(await switchOf(theo!, crewId)).toBe("quiet");
    const { notices } = await h.invitations(theo!);
    expect(notices).toEqual([
      {
        kind: "quiet",
        crew: {
          crewId,
          name: null,
          people: expect.any(Array) as unknown[],
        },
      },
    ]);
    await patchMe(theo!, crewId, { seen: "quiet" });
    expect((await h.invitations(theo!)).notices).toEqual([]);
    expect(await askedTo((await h.start(maya!, crewId)).gameId)).toEqual([]);

    // By any door: here with the room's own code, as a friend might read it out.
    await h.ok(theo!, "POST", "/games/join", { code: quiet.inviteCode });
    expect(await switchOf(theo!, crewId)).toBe("on");
    expect(await askedTo((await h.start(maya!, crewId)).gameId)).toEqual([
      "Theo",
    ]);
  });

  it("counts a puzzle they came into by the room's code as one they came to", async () => {
    const [maya, theo] = await h.people("Maya", "Theo");
    const { crewId } = await h.crew(maya!, theo!);
    for (let i = 0; i < 3; i += 1) {
      const { gameId, inviteCode } = await h.start(maya!, crewId);
      if (i === 0)
        await h.ok(theo!, "POST", `/games/${gameId}/join`, {
          code: inviteCode,
        });
    }
    h.wait(DAY);
    expect(await askedTo((await h.start(maya!, crewId)).gameId)).toEqual([
      "Theo",
    ]);
  });

  it("does not undo mute when they come in, since mute was a choice", async () => {
    const [maya, theo] = await h.people("Maya", "Theo");
    const { crewId } = await h.crew(maya!, theo!);
    await patchMe(theo!, crewId, { invitations: "muted" });
    const { inviteCode } = await h.start(maya!, crewId);
    await h.ok(theo!, "POST", "/games/join", { code: inviteCode });
    expect(await switchOf(theo!, crewId)).toBe("muted");
  });

  it("starts the starter's own invitations again, since a host is in the room", async () => {
    const [maya, theo] = await h.people("Maya", "Theo");
    const { crewId } = await h.crew(maya!, theo!);
    await h.rows(
      "update crew_members set quiet_at = now() where user_id = $1",
      [theo!.id],
    );
    await h.start(theo!, crewId);
    expect(await switchOf(theo!, crewId)).toBe("on");
  });

  it("asks somebody who has not answered the crew to one puzzle, and nobody who said Not now to it", async () => {
    const [maya, theo, june] = await h.people("Maya", "Theo", "June");
    const { crew, gameId } = await h.asked(maya!, [theo!, june!]);
    const [question] = (await h.invitations(june!)).waiting;
    await h.ok(june!, "PATCH", `/invitations/${question!.invitationId}`, {
      mark: "passed",
    });
    const first = await h.start(maya!, crew.crewId);
    expect(await askedTo(first.gameId)).toEqual(["Theo"]);
    expect((await h.invitations(theo!)).waiting[0]).toMatchObject({
      kind: "puzzle",
      fromGameId: gameId,
    });
    expect(await askedTo((await h.start(maya!, crew.crewId)).gameId)).toEqual(
      [],
    );
  });

  it("holds back the puzzle of a crew whose question is held back", async () => {
    const [maya, theo] = await h.people("Maya", "Theo");
    await h.asked(maya!, [theo!]);
    const other = await h.person("Other");
    // Another crew, and the same person asking again within thirty days.
    const { crew } = await h.asked(maya!, [theo!, other]);
    const { gameId } = await h.start(maya!, crew.crewId);
    expect(await askedTo(gameId)).toEqual(["Other"]);
  });
});

describe("nobody else is told (PROTOCOL.md section 12d)", () => {
  /** One evening of a crew, as everyone but Theo reads it, with what differs by chance taken out. */
  async function evening(
    theoFirst: (theo: Person, crew: Crew) => Promise<void>,
  ): Promise<string[]> {
    const [maya, theo, june, omar] = await h.people(
      "Maya",
      "Theo",
      "June",
      "Omar",
    );
    const crew = await h.crew(maya!);
    const { token } = crew;
    for (const who of [theo!, june!]) {
      await h.ok(who, "POST", "/crews/join", { token });
      h.wait(1_000);
    }
    await theoFirst(theo!, crew);
    const heard: string[] = [];
    const say = async (
      who: Person | null,
      method: string,
      path: string,
      body?: unknown,
    ) => {
      const res = await h.call(who, method, path, body);
      const tag = res.headers.get("etag") === null ? "" : "etag";
      heard.push(`${method} ${path} ${res.status} ${tag} ${await res.text()}`);
    };
    const puzzleId = await h.puzzle();
    const start = { puzzleId, crewId: crew.crewId };
    await say(maya!, "POST", "/games", start);
    await say(maya!, "POST", "/games", start);
    const { gameId } = JSON.parse(heard[0]!.slice(heard[0]!.indexOf("{"))) as {
      gameId: string;
    };
    for (const who of [maya!, june!])
      for (const path of [
        "/me",
        "/crews",
        `/crews/${crew.crewId}`,
        `/crews/${crew.crewId}/games`,
        "/invitations",
        "/games",
        `/games/${gameId}`,
      ])
        await say(who, "GET", path);
    await say(null, "GET", `/crews/link/${token}`);
    await say(omar!, "POST", "/crews/join", { token });
    await say(omar!, "GET", `/crews/${crew.crewId}`);
    await say(june!, "DELETE", `/crews/${crew.crewId}/people/${theo!.id}`);
    // Ids by the order they first appear, and no colours, codes or times.
    const seen = new Map<string, string>();
    return heard.map((line) =>
      line
        .replace(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/g, (id) => {
          if (!seen.has(id)) seen.set(id, `id${seen.size}`);
          return seen.get(id)!;
        })
        .replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, "time")
        .replace(/"slot":\d+/g, "slot")
        .replace(/"inviteCode":"\w+"/g, "code")
        .replace(/crew\/(link\/)?[\w-]{22}|link\/[\w-]{22}/g, "link"),
    );
  }

  it("reads the same to everyone else when somebody is muted, quiet, or has said Not now", async () => {
    const plain = await evening(() => Promise.resolve());
    expect(plain.join("\n")).toContain('"asked":false');
    const muted = await evening((theo, crew) =>
      patchMe(theo, crew.crewId, { invitations: "muted" }).then(() => {}),
    );
    const quiet = await evening(async (theo) => {
      await h.rows(
        "update crew_members set quiet_at = now() where user_id = $1",
        [theo.id],
      );
    });
    expect(muted).toEqual(plain);
    expect(quiet).toEqual(plain);
  });

  it("reads the same to whoever asked when the one they asked has said Not now to the crew", async () => {
    const read = async (declines: boolean): Promise<string> => {
      const [maya, theo] = await h.people("Maya", "Theo");
      const { crew } = await h.asked(maya!, [theo!]);
      const [question] = (await h.invitations(theo!)).waiting;
      if (declines)
        await h.ok(theo!, "PATCH", `/invitations/${question!.invitationId}`, {
          mark: "passed",
        });
      const puzzleId = await h.puzzle();
      const heard: string[] = [];
      for (const [method, path, body] of [
        ["POST", "/games", { puzzleId, crewId: crew.crewId }],
        ["GET", `/crews/${crew.crewId}`],
        ["GET", "/games"],
        ["GET", "/invitations"],
      ] as const)
        heard.push(await (await h.call(maya!, method, path, body)).text());
      return heard
        .join("\n")
        .replaceAll(maya!.id, "maya")
        .replaceAll(theo!.id, "theo")
        .replace(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/g, "id")
        .replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, "time")
        .replace(/"slot":\d+|"inviteCode":"\w+"|crew\/[\w-]{22}/g, "");
    };
    const declined = await read(true);
    expect(declined).toBe(await read(false));
    expect(declined).toContain('"asked":true');
  });
});
