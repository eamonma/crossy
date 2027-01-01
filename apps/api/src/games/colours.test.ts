// The colours a room keeps, and changing your own (PROTOCOL.md section 12g; DESIGN.md D40), over a real
// Postgres. Who gets which is packages/protocol's, pinned by vectors/identity/kept-colors.json; here is
// what is written, when, and what the route says.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { assignRoomSlots } from "@crossy/protocol";
import type { Crew, RoomColour } from "@crossy/protocol";
import type { MembershipChange } from "../context";
import { BOOT_TIMEOUT_MS, startHarness } from "../crews/testing";
import type { Harness, Person } from "../crews/testing";

let h: Harness;
let said: { gameId: string; change: MembershipChange }[];

beforeAll(async () => {
  h = await startHarness(() => ({
    membershipNotifier: {
      membershipChanged: (gameId, change) => {
        said.push({ gameId, change });
        return Promise.resolve();
      },
      liveActivityRegistered: () => Promise.resolve(),
      accountGone: () => Promise.resolve(),
    },
  }));
}, BOOT_TIMEOUT_MS);
afterAll(() => h.stop());
beforeEach(() => {
  said = [];
});

const slots = async (gameId: string): Promise<Record<string, number | null>> =>
  Object.fromEntries(
    (
      await h.rows("select user_id, slot from memberships where game_id = $1", [
        gameId,
      ])
    ).map((row) => [row.user_id as string, row.slot as number | null]),
  );
/** The rule as every room was coloured before slots were kept. */
const byRule = async (gameId: string): Promise<Record<string, number>> =>
  Object.fromEntries(
    assignRoomSlots(
      (
        await h.rows(
          "select user_id, joined_at from memberships where game_id = $1",
          [gameId],
        )
      ).map((row) => ({
        userId: row.user_id as string,
        joinedAt: (row.joined_at as Date).toISOString(),
      })),
    ),
  );
const start = async (host: Person) =>
  h.ok<{ gameId: string; inviteCode: string }>(
    host,
    "POST",
    "/games",
    { puzzleId: await h.puzzle() },
    201,
  );
const join = (who: Person, code: string) =>
  h.ok(who, "POST", "/games/join", { code });
const colour = (who: Person, gameId: string) =>
  h.ok<RoomColour>(who, "GET", `/games/${gameId}/colour`);
const choose = (who: Person, gameId: string, slot: unknown) =>
  h.call(who, "PUT", `/games/${gameId}/colour`, { slot });
const chairs = async (who: Person, crewId: string) =>
  Object.fromEntries(
    (
      await h.ok<{ crew: Crew }>(who, "GET", `/crews/${crewId}`)
    ).crew.people.map((p) => [p.userId, p.slot]),
  );

describe("the colours a room keeps", () => {
  it("writes each person's down as they come in, and it is what the rule gave them", async () => {
    const people = await h.people(..."ABCDEFGHIJKLMN");
    const game = await start(people[0]!);
    for (const who of people.slice(1)) await join(who, game.inviteCode);
    const kept = await slots(game.gameId);
    expect(kept).toEqual(await byRule(game.gameId));
    // Fourteen people and twelve colours.
    expect(new Set(Object.values(kept)).size).toBe(12);
  });

  it("leaves a room from before as it was, and writes its colours down before anybody comes in or goes", async () => {
    const [ana, bo, cy, dee] = await h.people("Ana", "Bo", "Cy", "Dee");
    const gameId = await h.room([ana!, bo!, cy!], "on");
    const before = await byRule(gameId);
    expect(await colour(ana!, gameId)).toMatchObject({
      slot: before[ana!.id],
    });
    // A read writes nothing.
    expect(new Set(Object.values(await slots(gameId)))).toEqual(
      new Set([null]),
    );
    const { inviteCode } = await h.ok<{ inviteCode: string }>(
      ana!,
      "GET",
      `/games/${gameId}`,
    );
    await join(dee!, inviteCode);
    expect(await slots(gameId)).toEqual({
      ...before,
      [dee!.id]: expect.any(Number) as number,
    });

    const other = await h.room([ana!, bo!, cy!], "on");
    const theirs = await byRule(other);
    await h.ok(ana!, "DELETE", `/games/${other}/members/${bo!.id}`);
    expect(await slots(other)).toEqual({
      [ana!.id]: theirs[ana!.id],
      [cy!.id]: theirs[cy!.id],
    });
  });

  it("an account that is deleted repaints nobody and takes its last choice with it", async () => {
    const [ana, bo, cy] = await h.people("Ana", "Bo", "Cy");
    const rooms = [
      await h.room([ana!, bo!, cy!]),
      await h.room([bo!, ana!, cy!], "on"),
    ];
    const { free } = await colour(ana!, rooms[1]!);
    await h.ok(ana!, "PUT", `/games/${rooms[1]}/colour`, { slot: free[0] });
    const before = await Promise.all([byRule(rooms[0]!), slots(rooms[1]!)]);
    await h.ok(ana!, "DELETE", "/account");
    for (const [i, gameId] of rooms.entries()) {
      const rest = Object.entries(before[i]!).filter(([id]) => id !== ana!.id);
      expect(await slots(gameId)).toEqual(Object.fromEntries(rest));
    }
    expect(
      await h.rows("select chosen_slot from users where user_id = $1", [
        ana!.id,
      ]),
    ).toEqual([{ chosen_slot: null }]);
  });

  it("the next game starts with the last colour chosen when it is free, for a guest too", async () => {
    const [ana, bo] = await h.people("Ana", "Bo");
    const guest = await h.person("Gus", "guest");
    const first = await start(ana!);
    await join(guest, first.inviteCode);
    expect(await h.ok(ana!, "GET", "/me")).toMatchObject({ colour: null });
    for (const who of [ana!, guest]) {
      const { free } = await colour(who, first.gameId);
      await h.ok(who, "PUT", `/games/${first.gameId}/colour`, {
        slot: free.at(-1),
      });
    }
    const chosen = await slots(first.gameId);
    expect(await h.ok(ana!, "GET", "/me")).toMatchObject({
      colour: chosen[ana!.id],
    });

    const second = await start(ana!);
    await join(guest, second.inviteCode);
    expect(await slots(second.gameId)).toEqual(chosen);

    // Taken, so the rule gives one, and the choice is still theirs.
    await h.rows("update users set chosen_slot = $1 where user_id = $2", [
      chosen[ana!.id],
      bo!.id,
    ]);
    await join(bo!, second.inviteCode);
    expect((await slots(second.gameId))[bo!.id]).not.toBe(chosen[ana!.id]);
    expect(await h.ok(bo!, "GET", "/me")).toMatchObject({
      colour: chosen[ana!.id],
    });
  });
});

describe("changing your colour", () => {
  it("gives a free one, repaints nobody else, and tells the room", async () => {
    const [ana, bo] = await h.people("Ana", "Bo");
    const gameId = await h.room([ana!, bo!], "on");
    const before = await byRule(gameId);
    const { slot, free } = await colour(ana!, gameId);
    expect(free).toHaveLength(10);
    expect(free).not.toContain(slot);
    expect(free).not.toContain(before[bo!.id]);

    const answer = await h.ok<RoomColour>(
      ana!,
      "PUT",
      `/games/${gameId}/colour`,
      { slot: free[3] },
    );
    expect(answer.slot).toBe(free[3]);
    expect(answer).toEqual(await colour(ana!, gameId));
    expect(answer.free).toContain(slot);
    expect(await slots(gameId)).toEqual({ ...before, [ana!.id]: free[3] });
    expect(said).toEqual([
      { gameId, change: { change: "colour", userId: ana!.id } },
    ]);
    // Asked for again, as after an answer that was lost.
    await h.ok(ana!, "PUT", `/games/${gameId}/colour`, { slot: free[3] });
  });

  it("refuses one somebody has, with what is free now", async () => {
    const [ana, bo] = await h.people("Ana", "Bo");
    const gameId = await h.room([ana!, bo!], "on");
    const before = await byRule(gameId);
    const res = await choose(ana!, gameId, before[bo!.id]);
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({
      error: "COLOUR_TAKEN",
      message: expect.any(String) as string,
      ...(await colour(ana!, gameId)),
    });
    expect(said).toEqual([]);
    expect(await h.ok(ana!, "GET", "/me")).toMatchObject({ colour: null });
  });

  it("two people who ask for one colour at once do not both get it", async () => {
    const people = await h.people("Ana", "Bo", "Cy", "Dee");
    for (let round = 0; round < 5; round += 1) {
      const gameId = await h.room(people, "on");
      const { free } = await colour(people[0]!, gameId);
      const wanted = free.find((slot) => slot !== round)!;
      const all = await Promise.all(
        people.map((who) => choose(who, gameId, wanted)),
      );
      expect(all.map((res) => res.status).sort()).toEqual([200, 409, 409, 409]);
      const now = Object.values(await slots(gameId));
      expect(new Set(now).size).toBe(4);
    }
  });

  it("people who come in at once do not share a colour, though each last chose the same", async () => {
    const [host, ...others] = await h.people("A", "B", "C", "D", "E", "F");
    await h.rows("update users set chosen_slot = 6 where user_id = any($1)", [
      others.map((who) => who.id),
    ]);
    const game = await start(host!);
    await Promise.all(others.map((who) => join(who, game.inviteCode)));
    expect(new Set(Object.values(await slots(game.gameId))).size).toBe(6);
  });

  it("a room that is over keeps its colours", async () => {
    const [ana, bo] = await h.people("Ana", "Bo");
    const solved = await h.room([ana!, bo!]);
    const closed = await h.room([ana!, bo!], "on");
    await h.close(closed);
    for (const [gameId, how] of [
      [solved, "solved"],
      [closed, "closed"],
    ] as const) {
      const { free } = await colour(ana!, gameId);
      const res = await choose(ana!, gameId, free[0]);
      expect(res.status).toBe(409);
      expect(await res.json()).toMatchObject({ error: "GAME_ENDED", how });
    }
    expect(said).toEqual([]);
  });

  it("is for the people in the room, about themselves, and takes a slot", async () => {
    const [ana, stranger] = await h.people("Ana", "Stranger");
    const gameId = await h.room([ana!], "on");
    for (const id of [gameId, randomUUID()]) {
      expect((await choose(stranger!, id, 1)).status).toBe(403);
      expect(
        (await h.call(stranger!, "GET", `/games/${id}/colour`)).status,
      ).toBe(403);
    }
    for (const slot of [-1, 12, 1.5, "3", null, undefined])
      expect((await choose(ana!, gameId, slot)).status).toBe(400);
    expect((await h.call(null, "PUT", `/games/${gameId}/colour`)).status).toBe(
      401,
    );
  });

  it("past twelve people nothing is free until a colour has nobody", async () => {
    const people = await h.people(..."ABCDEFGHIJKLM");
    const gameId = await h.room(people, "on");
    const all = await byRule(gameId);
    const shared = people.filter(
      (who) =>
        Object.values(all).filter((slot) => slot === all[who.id]).length > 1,
    );
    expect(shared).toHaveLength(2);
    expect((await colour(shared[1]!, gameId)).free).toEqual([]);
    const alone = people.find(
      (who) => who !== people[0] && !shared.includes(who),
    )!;
    expect((await choose(shared[1]!, gameId, all[alone.id])).status).toBe(409);
    await h.ok(people[0]!, "DELETE", `/games/${gameId}/members/${alone.id}`);
    expect((await colour(shared[1]!, gameId)).free).toEqual([all[alone.id]]);
  });
});

describe("in a crew's game", () => {
  it("the crew's chair changes with it, and the crew's next game has it", async () => {
    const [ana, bo] = await h.people("Ana", "Bo");
    const crew = await h.crew(ana!, bo!);
    const game = await h.start(ana!, crew.crewId);
    const { slot, free } = await colour(ana!, game.gameId);
    expect(slot).toBe((await chairs(ana!, crew.crewId))[ana!.id]);
    await h.ok(ana!, "PUT", `/games/${game.gameId}/colour`, { slot: free[2] });
    expect((await chairs(bo!, crew.crewId))[ana!.id]).toBe(free[2]);
    const next = await h.start(bo!, crew.crewId);
    await h.ok(ana!, "POST", `/crews/${crew.crewId}/games/${next.gameId}/join`);
    expect((await slots(next.gameId))[ana!.id]).toBe(free[2]);
  });

  it("a colour held by somebody of the crew who is not here is not free, to them or to an outsider", async () => {
    const [ana, bo, cy, outsider] = await h.people("Ana", "Bo", "Cy", "Out");
    const { crew } = await h.asked(ana!, [bo!, cy!]);
    const game = await h.start(ana!, crew.crewId);
    await join(outsider!, game.inviteCode);
    const theirs = await chairs(ana!, crew.crewId);
    for (const who of [ana!, outsider!]) {
      const { free } = await colour(who, game.gameId);
      expect(free).not.toContain(theirs[bo!.id]);
      expect(free).not.toContain(theirs[cy!.id]);
      const res = await choose(who, game.gameId, theirs[bo!.id]);
      expect(res.status).toBe(409);
      // Nothing in the answer says that there is a crew.
      expect(Object.keys((await res.json()) as object).sort()).toEqual([
        "error",
        "free",
        "message",
        "slot",
      ]);
    }
    const { free } = await colour(outsider!, game.gameId);
    await h.ok(outsider!, "PUT", `/games/${game.gameId}/colour`, {
      slot: free[0],
    });
    expect(await chairs(ana!, crew.crewId)).toEqual(theirs);
  });

  it("somebody asked into the crew who has not answered moves the chair their question holds", async () => {
    const [ana, bo] = await h.people("Ana", "Bo");
    const { crew, token } = await h.asked(ana!, [bo!]);
    const game = await h.start(ana!, crew.crewId);
    await join(bo!, game.inviteCode);
    const { free } = await colour(bo!, game.gameId);
    await h.ok(bo!, "PUT", `/games/${game.gameId}/colour`, { slot: free[1] });
    expect((await chairs(ana!, crew.crewId))[bo!.id]).toBe(free[1]);
    await h.ok(bo!, "POST", "/crews/join", { token });
    expect((await chairs(ana!, crew.crewId))[bo!.id]).toBe(free[1]);
  });

  it("two of a crew who ask for one colour in two of its games do not both get it", async () => {
    const [ana, bo] = await h.people("Ana", "Bo");
    const crew = await h.crew(ana!, bo!);
    const [one, two] = [
      await h.start(ana!, crew.crewId),
      await h.start(bo!, crew.crewId),
    ];
    const { free } = await colour(ana!, one.gameId);
    const both = await Promise.all([
      choose(ana!, one.gameId, free[0]),
      choose(bo!, two.gameId, free[0]),
    ]);
    expect(both.map((res) => res.status).sort()).toEqual([200, 409]);
    expect(new Set(Object.values(await chairs(ana!, crew.crewId))).size).toBe(
      2,
    );
  });

  it("a full crew has nothing free, and a crew made alone or joined by link starts with the last colour chosen", async () => {
    const people = await h.people(..."ABCDEFGHIJKL");
    const { crew } = await h.asked(people[0]!, people.slice(1));
    const game = await h.start(people[0]!, crew.crewId);
    expect((await colour(people[0]!, game.gameId)).free).toEqual([]);

    const [ana, bo] = await h.people("Ana", "Bo");
    await h.rows("update users set chosen_slot = 8 where user_id = any($1)", [
      [ana!.id, bo!.id],
    ]);
    const { crew: alone } = await h.ok<{ crew: Crew }>(
      ana!,
      "POST",
      "/crews",
      {},
    );
    expect(await chairs(ana!, alone.crewId)).toEqual({ [ana!.id]: 8 });
    const token = await h.tokenOf(alone.crewId, ana!);
    await h.ok(bo!, "POST", "/crews/join", { token });
    expect((await chairs(ana!, alone.crewId))[bo!.id]).not.toBe(8);
  });
});
