// Inviting a crew to a puzzle that is already being solved (PROTOCOL.md section 12d, "Inviting a crew
// midway"). Which crews an app offers is vectors/crews/inviting.json, and how full a board is said to be is
// filled.json; here they meet the database, the people in the room and two presses at once. Over a real
// Postgres, as the API's own role.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { CrewAndPuzzle, CrewPage, RoomCrew } from "@crossy/protocol";
import type { InvitationNotifier, Written } from "./push";
import {
  BOOT_TIMEOUT_MS,
  DAY,
  HOUR,
  MINUTE,
  SECRETS,
  startHarness,
} from "./testing";
import type { Harness, Person } from "./testing";

let h: Harness;
/** Everything handed to phones, in order. */
const sent: Written[] = [];
const notifier: InvitationNotifier = {
  written: (invitations) => void sent.push(...invitations),
  settled: () => Promise.resolve(),
  stop: () => Promise.resolve(),
};
beforeAll(async () => {
  h = await startHarness(() => ({ invitationNotifier: notifier }));
}, BOOT_TIMEOUT_MS);
afterAll(() => h?.stop(), 60_000);

const error = async (res: Response): Promise<unknown> => ({
  status: res.status,
  ...((await res.json()) as object),
  message: undefined,
});
const invite = (who: Person, crewId: string, gameId: string) =>
  h.call(who, "POST", `/crews/${crewId}/games/${gameId}/invite`);
const invited = async (
  ...args: Parameters<typeof invite>
): Promise<CrewAndPuzzle> => {
  const res = await invite(...args);
  expect(res.status).toBe(200);
  return (await res.json()) as CrewAndPuzzle;
};
const remove = async (who: Person, crewId: string, gameId: string) =>
  expect(
    (await h.call(who, "DELETE", `/crews/${crewId}/games/${gameId}`)).status,
  ).toBe(204);
const waitingFor = async (who: Person) => (await h.invitations(who)).waiting;
const crewIdOf = async (gameId: string): Promise<unknown> =>
  (await h.rows("select crew_id from games where game_id = $1", [gameId]))[0]!
    .crew_id;
interface View {
  readonly crew: RoomCrew | null;
  readonly inviteCode: string;
  readonly members: readonly { userId: string }[];
}
const view = (who: Person, gameId: string) =>
  h.ok<View>(who, "GET", `/games/${gameId}`);
/** What each of these people wears in a room, which they alone are told while it is on. */
const coloursOf = async (gameId: string, people: readonly Person[]) =>
  new Map(
    await Promise.all(
      people.map(async (who) => {
        const { slot } = await h.ok<{ slot: number }>(
          who,
          "GET",
          `/games/${gameId}/colour`,
        );
        return [who.id, slot] as const;
      }),
    ),
  );
/** The board as the session writes it, with so many of its seven squares holding a letter. */
const fill = (
  gameId: string,
  count: number,
  kept: "list" | "part" = "part",
) => {
  const open = [0, 1, 3, 4, 5, 7, 8].slice(0, count);
  const cells = Array.from({ length: 9 }, (_, i) =>
    open.includes(i)
      ? { v: i % 2 === 0 ? SECRETS[0] : SECRETS[1], by: randomUUID() }
      : { v: null, by: null },
  );
  return h.admin.query(
    `insert into game_state (game_id, board) values ($1, $2)
     on conflict (game_id) do update set board = excluded.board`,
    [gameId, JSON.stringify(kept === "list" ? cells : { cells })],
  );
};

describe("inviting a crew to a puzzle that is being solved", () => {
  it("asks whoever is not in the room, as a start does, and the puzzle is the crew's", async () => {
    const [maya, theo, priya, sam] = await h.people(
      "Maya",
      "Theo",
      "Priya",
      "Sam",
    );
    const { crewId } = await h.crew(maya!, theo!, priya!, sam!);
    const gameId = await h.room([maya!, theo!], "on");
    h.wait(10 * MINUTE);
    const at = new Date(h.clock.now).toISOString();
    const { crew, puzzleIn } = await invited(theo!, crewId, gameId);

    expect(crew.on.map((one) => one.gameId)).toEqual([gameId]);
    expect(puzzleIn).toMatchObject({ crewId, canRemovePuzzle: false });
    expect((await view(theo!, gameId)).crew).toEqual(puzzleIn);
    expect((await view(maya!, gameId)).crew).toMatchObject({
      crewId,
      canRemovePuzzle: true,
    });
    for (const who of [priya!, sam!])
      expect(await waitingFor(who)).toEqual([
        expect.objectContaining({
          kind: "puzzle",
          askedAt: at,
          toast: true,
          // Whoever started the puzzle, which is what every app says of an invitation.
          askedBy: { userId: maya!.id, name: "Maya", inCrew: true },
          game: expect.objectContaining({ gameId }) as unknown,
        }),
      ]);
    for (const who of [maya!, theo!]) expect(await waitingFor(who)).toEqual([]);

    const [asked] = await waitingFor(priya!);
    expect(
      await h.ok(priya!, "POST", `/invitations/${asked!.invitationId}/join`),
    ).toEqual({ gameId, role: "solver" });
    h.wait(MINUTE);
    await h.solve(gameId);
    // Too late for Sam, as after any start, and the evening is the crew's.
    const { ended } = await h.invitations(sam!);
    expect(ended).toMatchObject([{ how: "solved", game: { filled: null } }]);
    const page = await h.ok<CrewPage>(sam!, "GET", `/crews/${crewId}`);
    // The room the crew was made from is the other.
    expect(page.games).toHaveLength(2);
    expect(page.games[0]).toMatchObject({
      gameId,
      open: false,
      canRemovePuzzle: false,
    });
    expect(page.games[0]!.by.slice().sort()).toEqual(
      [maya!.id, theo!.id, priya!.id].sort(),
    );
    expect(
      (await h.ok<{ tiles: unknown[] }>(sam!, "GET", `/crews/${crewId}/tiles`))
        .tiles,
    ).toMatchObject([{ gameId, number: 2 }, { number: 1 }]);
  });

  it("says no in order: the crew, the seat, the host, and a puzzle that is over", async () => {
    const [maya, theo, oskar, ines] = await h.people(
      "Maya",
      "Theo",
      "Oskar",
      "Ines",
    );
    const { crewId } = await h.crew(maya!, theo!, ines!);
    const theirs = await h.room([oskar!, maya!, theo!], "on");
    expect(await error(await invite(oskar!, crewId, theirs))).toEqual({
      status: 404,
      error: "CREW_NOT_FOUND",
    });
    const no = { status: 422, error: "NOT_TOGETHER" };
    // Not in the room, no such room, and a host who is not in the crew.
    expect(await error(await invite(ines!, crewId, theirs))).toEqual(no);
    expect(await error(await invite(maya!, crewId, randomUUID()))).toEqual(no);
    expect(await error(await invite(maya!, crewId, "nothing"))).toEqual(no);
    expect(await error(await invite(maya!, crewId, theirs))).toEqual(no);
    expect(await crewIdOf(theirs)).toBeNull();

    for (const [end, how] of [
      [h.solve, "solved"],
      [h.close, "closed"],
    ] as const) {
      const gameId = await h.room([maya!, theo!], "on");
      await end(gameId);
      expect(await error(await invite(maya!, crewId, gameId))).toEqual({
        status: 409,
        error: "GAME_ENDED",
        how,
      });
      expect(await crewIdOf(gameId)).toBeNull();
    }
    expect(
      (await h.call(null, "POST", `/crews/${crewId}/games/${theirs}/invite`))
        .status,
    ).toBe(401);
    expect(await waitingFor(ines!)).toEqual([]);
  });

  it("a host who has not answered the crew is not in it", async () => {
    const [maya, theo, oskar] = await h.people("Maya", "Theo", "Oskar");
    const { crew } = await h.asked(maya!, [theo!, oskar!]);
    const gameId = await h.room([oskar!, maya!], "on");
    expect((await invite(maya!, crew.crewId, gameId)).status).toBe(422);
  });

  it("somebody watching can invite, and a second press asks nobody again", async () => {
    const [maya, theo, priya] = await h.people("Maya", "Theo", "Priya");
    const { crewId } = await h.crew(maya!, theo!, priya!);
    const gameId = await h.room([maya!, theo!], "on");
    await h.admin.query(
      "update memberships set role = 'spectator' where game_id = $1 and user_id = $2",
      [gameId, theo!.id],
    );
    sent.length = 0;
    const [first, second] = await Promise.all([
      invited(theo!, crewId, gameId),
      invited(maya!, crewId, gameId),
    ]);
    expect(first.puzzleIn?.crewId).toBe(crewId);
    expect(second.puzzleIn?.crewId).toBe(crewId);
    const [asked] = await waitingFor(priya!);
    expect(sent).toEqual([
      { id: asked!.invitationId, userId: priya!.id, kind: "puzzle" },
    ]);
    // It is over, and the same press is still answered with where it is.
    await h.solve(gameId);
    expect((await invited(maya!, crewId, gameId)).puzzleIn?.crewId).toBe(
      crewId,
    );
  });

  it("of two crews at once one has it, and the other hears which only from inside it", async () => {
    const [maya, theo, ines, lou] = await h.people(
      "Maya",
      "Theo",
      "Ines",
      "Lou",
    );
    const sunday = await h.crew(maya!, theo!, lou!);
    const office = await h.crew(maya!, ines!);
    for (let i = 0; i < 4; i += 1) {
      const gameId = await h.room([maya!, theo!, ines!], "on");
      const [mine, hers] = await Promise.all([
        invited(theo!, sunday.crewId, gameId),
        invited(maya!, office.crewId, gameId),
      ]);
      const has = await crewIdOf(gameId);
      expect(hers.puzzleIn?.crewId).toBe(has);
      expect(mine.puzzleIn?.crewId ?? null).toBe(
        has === sunday.crewId ? sunday.crewId : null,
      );
      expect(await waitingFor(lou!)).toHaveLength(
        has === sunday.crewId ? 1 : 0,
      );
      await remove(maya!, has as string, gameId);
      await h.close(gameId);
    }
  });

  it("asks nobody who muted the crew, for whom it is quiet, or whom the host removed, and never says so", async () => {
    const [maya, theo, lena, sam, priya] = await h.people(
      "Maya",
      "Theo",
      "Lena",
      "Sam",
      "Priya",
    );
    const { crewId } = await h.crew(maya!, theo!, lena!, sam!, priya!);
    await h.ok(lena!, "PATCH", `/crews/${crewId}/me`, { invitations: "muted" });
    const gameId = await h.room([maya!, theo!, sam!], "on");
    await h.ok(maya!, "DELETE", `/games/${gameId}/members/${sam!.id}`);
    // Three went by without Priya, so the fourth is not written, whoever starts it and however.
    for (let i = 0; i < 3; i += 1) {
      await h.solve((await h.start(maya!, crewId)).gameId);
      h.wait(DAY + MINUTE);
    }
    sent.length = 0;
    const answer = await invited(theo!, crewId, gameId);
    expect(sent).toEqual([]);
    expect(answer.crew.people.map((p) => Object.keys(p).sort())).toEqual(
      Array.from({ length: 5 }, () => [
        "asked",
        "avatarUrl",
        "joinedAt",
        "name",
        "slot",
        "userId",
      ]),
    );
    const { notices } = await h.invitations(priya!);
    expect(notices).toMatchObject([{ kind: "quiet", crew: { crewId } }]);
    // Lena can come in from the crew's page as after a start, and somebody the host removed cannot.
    expect(
      (await h.call(lena!, "POST", `/crews/${crewId}/games/${gameId}/join`))
        .status,
    ).toBe(200);
    expect(
      (await h.call(sam!, "POST", `/crews/${crewId}/games/${gameId}/join`))
        .status,
    ).toBe(403);
  });

  it("somebody at the board for whom the crew was quiet is in one of its puzzles, so it asks again", async () => {
    const [maya, theo, priya] = await h.people("Maya", "Theo", "Priya");
    const { crewId } = await h.crew(maya!, theo!, priya!);
    for (let i = 0; i < 4; i += 1) {
      await h.solve((await h.start(maya!, crewId)).gameId);
      h.wait(DAY + MINUTE);
    }
    expect((await h.invitations(theo!)).notices).toHaveLength(1);
    const gameId = await h.room([maya!, theo!], "on");
    await invited(maya!, crewId, gameId);
    expect((await h.invitations(theo!)).notices).toEqual([]);
    await h.start(maya!, crewId);
    expect(await waitingFor(theo!)).toHaveLength(1);
    expect(await waitingFor(priya!)).toHaveLength(0);
  });

  it("somebody who has not answered the crew gets the puzzle once, and holds the question back", async () => {
    const [maya, theo, oskar] = await h.people("Maya", "Theo", "Oskar");
    const { crew, gameId: from } = await h.asked(maya!, [theo!, oskar!]);
    const gameId = await h.room([maya!, theo!], "on");
    await invited(maya!, crew.crewId, gameId);
    // Theo is at the board, so nothing stands over it, and Oskar has one card.
    expect(await waitingFor(theo!)).toEqual([]);
    expect(await waitingFor(oskar!)).toMatchObject([
      { kind: "puzzle", fromGameId: from, game: { gameId } },
    ]);
  });
});

describe("how full the board is", () => {
  it("is said in steps on a start's invitation and on one from midway, waiting and put off", async () => {
    const [maya, theo] = await h.people("Maya", "Theo");
    const { crewId } = await h.crew(maya!, theo!);
    const { gameId } = await h.start(maya!, crewId);
    const filledFor = async (): Promise<unknown> => {
      const { waiting, passed } = await h.invitations(theo!);
      const [row] = [...waiting, ...passed];
      return row?.kind === "puzzle" ? row.game.filled : "no row";
    };
    expect(await filledFor()).toBeNull();
    for (const [count, part] of [
      [1, null],
      [2, "quarter"],
      [3, "half"],
      [5, "threeQuarters"],
      [7, "nearly"],
    ] as const) {
      await fill(gameId, count);
      expect(await filledFor()).toBe(part);
      await fill(gameId, count, "list");
      expect(await filledFor()).toBe(part);
    }
    const [row] = await waitingFor(theo!);
    await h.ok(theo!, "PATCH", `/invitations/${row!.invitationId}`, {
      mark: "passed",
    });
    expect(await filledFor()).toBe("nearly");
  });

  it("changes the list's tag at a step and not at a letter", async () => {
    const [maya, theo] = await h.people("Maya", "Theo");
    const { crewId } = await h.crew(maya!, theo!);
    const { gameId } = await h.start(maya!, crewId);
    await fill(gameId, 5);
    const read = (tag?: string) =>
      h.call(
        theo!,
        "GET",
        "/invitations",
        undefined,
        tag === undefined ? {} : { "if-none-match": tag },
      );
    const tag = (await read()).headers.get("etag")!;
    await h.admin.query(
      `update game_state set board = jsonb_set(board, '{cells,0,v}', '"Q"') where game_id = $1`,
      [gameId],
    );
    expect((await read(tag)).status).toBe(304);
    await fill(gameId, 7);
    expect((await read(tag)).status).toBe(200);
  });

  it("INV-6: no letter, clue or invite code is in any answer to somebody who is not in the room", async () => {
    const [maya, theo, priya] = await h.people("Maya", "Theo", "Priya");
    const { crewId } = await h.crew(maya!, theo!, priya!);
    const gameId = await h.room([maya!, theo!], "on");
    await fill(gameId, 4);
    const { inviteCode } = await view(maya!, gameId);
    const bodies = [await (await invite(maya!, crewId, gameId)).text()];
    for (const path of ["/invitations", "/crews", `/crews/${crewId}`])
      bodies.push(await (await h.call(priya!, "GET", path)).text());
    for (const body of bodies)
      for (const secret of [...SECRETS, inviteCode])
        expect(body).not.toContain(secret);
    expect((await h.call(priya!, "GET", `/games/${gameId}`)).status).not.toBe(
      200,
    );
  });
});

describe("colours in a room whose crew came midway", () => {
  const wear = (gameId: string, who: Person, slot: number) =>
    h.ok(who, "PUT", `/games/${gameId}/colour`, { slot });

  it("nobody's changes, and a newcomer has their crew colour unless somebody here wears it", async () => {
    const [maya, theo, priya, sam] = await h.people(
      "Maya",
      "Theo",
      "Priya",
      "Sam",
    );
    const crew = await h.crew(maya!, theo!, priya!, sam!);
    const slotOf = (who: Person): number =>
      crew.people.find((p) => p.userId === who.id)!.slot;
    const gameId = await h.room([maya!, theo!], "on");
    // Theo wears Priya's colour here, and has never been given his own in this room.
    await wear(gameId, theo!, slotOf(priya!));
    const there = [maya!, theo!];
    const before = await coloursOf(gameId, there);
    await invited(theo!, crew.crewId, gameId);
    expect(await coloursOf(gameId, there)).toEqual(before);

    for (const who of [priya!, sam!])
      await h.ok(who, "POST", `/crews/${crew.crewId}/games/${gameId}/join`);
    const after = await coloursOf(gameId, [maya!, theo!, priya!, sam!]);
    expect(new Map([...after].slice(0, 2))).toEqual(before);
    expect(after.get(priya!.id)).not.toBe(before.get(theo!.id));
    expect(after.get(sam!.id)).toBe(slotOf(sam!));
    expect(new Set(after.values()).size).toBe(4);
  });

  it("a room from before colours were kept is written down as it was", async () => {
    const people = await h.people("Maya", "Theo", "Ana", "Bo", "Cy", "Dee");
    const { crewId } = await h.crew(people[0]!, people[5]!);
    const gameId = await h.room(people.slice(0, 5), "on");
    const there = people.slice(0, 5);
    const before = await coloursOf(gameId, there);
    await invited(people[0]!, crewId, gameId);
    expect(await coloursOf(gameId, there)).toEqual(before);
    const kept = await h.rows(
      "select count(*)::int as n from memberships where game_id = $1 and slot is null",
      [gameId],
    );
    expect(kept).toEqual([{ n: 0 }]);
  });

  it("choosing one there then chooses it in the crew", async () => {
    const [maya, theo] = await h.people("Maya", "Theo");
    const crew = await h.crew(maya!, theo!);
    const gameId = await h.room([maya!], "on");
    await invited(maya!, crew.crewId, gameId);
    const { free } = await h.ok<{ free: number[] }>(
      maya!,
      "GET",
      `/games/${gameId}/colour`,
    );
    await wear(gameId, maya!, free[0]!);
    const page = await h.ok<CrewPage>(theo!, "GET", `/crews/${crew.crewId}`);
    expect(page.crew.people.find((p) => p.userId === maya!.id)?.slot).toBe(
      free[0],
    );
  });
});

describe("taking the puzzle out midway, and inviting again", () => {
  it("ends what nobody took up without a word, and whoever came in keeps their seat", async () => {
    const [maya, ines, priya] = await h.people("Maya", "Ines", "Priya");
    const office = await h.crew(maya!, ines!, priya!);
    const gameId = await h.room([maya!], "on");
    await invited(maya!, office.crewId, gameId);
    const [forInes] = await waitingFor(ines!);
    const [forPriya] = await waitingFor(priya!);
    await h.ok(priya!, "POST", `/invitations/${forPriya!.invitationId}/join`);
    // Priya cannot do it: she came to a puzzle that somebody else started.
    expect(
      (
        await h.call(
          priya!,
          "DELETE",
          `/crews/${office.crewId}/games/${gameId}`,
        )
      ).status,
    ).toBe(403);
    await remove(maya!, office.crewId, gameId);
    expect(await h.invitations(ines!)).toEqual({
      waiting: [],
      passed: [],
      ended: [],
      notices: [],
    });
    expect(
      await error(
        await h.call(
          ines!,
          "POST",
          `/invitations/${forInes!.invitationId}/join`,
        ),
      ),
    ).toEqual({ status: 409, error: "INVITATION_ENDED", how: "withdrawn" });
    const { crew, members } = await view(priya!, gameId);
    expect(crew).toBeNull();
    expect(members.map((m) => m.userId).sort()).toEqual(
      [maya!.id, priya!.id].sort(),
    );
  });

  it("the right crew after the wrong one: who is in both has the same invitation back, and no second notification", async () => {
    const [maya, ines, priya, sam] = await h.people(
      "Maya",
      "Ines",
      "Priya",
      "Sam",
    );
    const office = await h.crew(maya!, ines!, priya!, sam!);
    const sunday = await h.crew(priya!, maya!, sam!);
    // One the crew started, which is where the wrong one is usually pressed.
    const { gameId } = await h.start(maya!, office.crewId);
    const [first] = await waitingFor(priya!);
    const [put] = await waitingFor(sam!);
    await h.ok(priya!, "PATCH", `/invitations/${first!.invitationId}`, {
      mark: "aside",
    });
    await h.ok(sam!, "PATCH", `/invitations/${put!.invitationId}`, {
      mark: "passed",
    });
    await remove(maya!, office.crewId, gameId);
    h.wait(5 * MINUTE);
    sent.length = 0;
    const { puzzleIn } = await invited(maya!, sunday.crewId, gameId);
    expect(puzzleIn?.canRemovePuzzle).toBe(true);
    expect(sent).toEqual([]);
    expect(await waitingFor(priya!)).toMatchObject([
      {
        invitationId: first!.invitationId,
        crew: { crewId: sunday.crewId },
        askedAt: new Date(h.clock.now).toISOString(),
        toast: false,
      },
    ]);
    expect((await h.invitations(sam!)).passed).toMatchObject([
      { invitationId: put!.invitationId, crew: { crewId: sunday.crewId } },
    ]);
    expect(await waitingFor(ines!)).toEqual([]);
    expect(
      await h.ok(priya!, "POST", `/invitations/${first!.invitationId}/join`),
    ).toEqual({ gameId, role: "solver" });

    // And the same crew again, for whoever is still not there.
    await remove(maya!, sunday.crewId, gameId);
    await invited(maya!, sunday.crewId, gameId);
    expect((await h.invitations(sam!)).passed).toHaveLength(1);
    expect(await waitingFor(priya!)).toEqual([]);
    expect(sent).toEqual([]);
  });

  it("after a crew that has gone, another can be invited", async () => {
    const [maya, theo, priya] = await h.people("Maya", "Theo", "Priya");
    const old = await h.crew(maya!, theo!);
    const next = await h.crew(maya!, priya!);
    const gameId = await h.room([maya!], "on");
    await invited(maya!, old.crewId, gameId);
    for (const who of [theo!, maya!])
      await h.ok(who, "DELETE", `/crews/${old.crewId}/me`);
    expect((await invited(maya!, next.crewId, gameId)).puzzleIn?.crewId).toBe(
      next.crewId,
    );
    expect(await waitingFor(priya!)).toHaveLength(1);
  });

  it("somebody who comes in by the room's link as the crew is invited has nothing left to answer", async () => {
    const [maya, theo] = await h.people("Maya", "Theo");
    const { crewId } = await h.crew(maya!, theo!);
    for (let i = 0; i < 4; i += 1) {
      const gameId = await h.room([maya!], "on");
      const { inviteCode } = await view(maya!, gameId);
      const [joined] = await Promise.all([
        h.call(theo!, "POST", "/games/join", { code: inviteCode }),
        invited(maya!, crewId, gameId),
      ]);
      expect(joined.ok).toBe(true);
      expect(await waitingFor(theo!)).toEqual([]);
      const open = await h.rows(
        "select 1 from crew_invitations where game_id = $1 and joined_at is null",
        [gameId],
      );
      expect(open).toEqual([]);
      await h.close(gameId);
    }
  });
});

describe("how often", () => {
  it("counts with a crew's starts, on the day the crew was invited", async () => {
    const [maya, theo, priya] = await h.people("Maya", "Theo", "Priya");
    const { crewId } = await h.crew(maya!, theo!, priya!);
    // Rooms made two days ago, still being solved.
    const rooms: string[] = [];
    for (let i = 0; i < 11; i += 1)
      rooms.push(await h.room([maya!, theo!], "on"));
    h.wait(2 * DAY);
    for (const [i, gameId] of rooms.slice(0, 10).entries())
      await invited(i % 2 === 0 ? maya! : theo!, crewId, gameId);
    for (let i = 0; i < 10; i += 1)
      await h.start(i % 2 === 0 ? maya! : theo!, crewId);
    h.wait(HOUR + MINUTE);
    const over = await invite(maya!, crewId, rooms[10]!);
    expect(over.status).toBe(429);
    expect(over.headers.get("retry-after")).not.toBeNull();
    expect(await crewIdOf(rooms[10]!)).toBeNull();
    h.wait(DAY);
    await invited(maya!, crewId, rooms[10]!);
  });

  it("one person has ten an hour, and a press that writes nothing is not one", async () => {
    const [maya, theo] = await h.people("Maya", "Theo");
    const { crewId } = await h.crew(maya!, theo!);
    const [first, ...rest] = await Promise.all(
      Array.from({ length: 11 }, () => h.room([maya!], "on")),
    );
    await invited(maya!, crewId, first!);
    for (let i = 0; i < 12; i += 1) await invited(maya!, crewId, first!);
    for (const gameId of rest.slice(0, 9)) await invited(maya!, crewId, gameId);
    expect((await invite(maya!, crewId, rest[9]!)).status).toBe(429);
  });
});
