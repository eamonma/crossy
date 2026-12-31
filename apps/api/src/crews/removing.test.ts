// A puzzle joining a crew and being taken out again (PROTOCOL.md section 12d, "Adding a puzzle" and
// "Taking a puzzle out"). Who may is vectors/crews/removing.json; here it meets the database, the other
// people in the room and two presses at once. Over a real Postgres, as the API's own role.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type {
  CrewAndPuzzle,
  CrewGames,
  CrewPage,
  CrewTiles,
  RoomCrew,
} from "@crossy/protocol";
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
  ...ask: Person[]
) =>
  h.call(who, "POST", `/crews/${crewId}/people`, {
    fromGameId,
    people: ask.map((p) => p.id),
  });
const added = async (
  ...args: Parameters<typeof add>
): Promise<CrewAndPuzzle> => {
  const res = await add(...args);
  expect(res.status).toBe(200);
  return (await res.json()) as CrewAndPuzzle;
};
const remove = (who: Person, crewId: string, gameId: string) =>
  h.call(who, "DELETE", `/crews/${crewId}/games/${gameId}`);
const removed = async (...args: Parameters<typeof remove>): Promise<void> => {
  expect((await remove(...args)).status).toBe(204);
};
const crewIdOf = async (gameId: string): Promise<unknown> =>
  (await h.rows("select crew_id from games where game_id = $1", [gameId]))[0]!
    .crew_id;
interface View {
  readonly crew: RoomCrew | null;
  readonly members: readonly { userId: string; color?: string }[];
}
const view = (who: Person, gameId: string) =>
  h.ok<View>(who, "GET", `/games/${gameId}`);
const coloursOf = async (who: Person, gameId: string) =>
  (await view(who, gameId)).members.map((m) => [m.userId, m.color]);
const gamesOf = async (who: Person, crewId: string) =>
  (await h.ok<CrewGames>(who, "GET", `/crews/${crewId}/games`)).games;
const tilesOf = (who: Person, crewId: string, before?: number) =>
  h.ok<CrewTiles>(
    who,
    "GET",
    `/crews/${crewId}/tiles${before === undefined ? "" : `?before=${before}`}`,
  );

/** A puzzle the crew started, with these people in it as well, solved a minute later unless `on`. */
async function started(
  host: Person,
  crewId: string,
  others: readonly Person[] = [],
  on?: "on",
): Promise<string> {
  const { gameId } = await h.start(host, crewId);
  for (const who of others) await h.seat(gameId, who);
  h.wait(MINUTE);
  if (on === undefined) await h.solve(gameId);
  return gameId;
}

describe("adding a solved puzzle to a crew", () => {
  it("answers with the crew that has the puzzle, as its room does", async () => {
    const [maya, theo, priya] = await h.people("Maya", "Theo", "Priya");
    const crew = await h.crew(maya!, theo!, priya!);
    const gameId = await h.room([maya!, theo!]);
    expect((await view(maya!, gameId)).crew).toBeNull();
    const { puzzleIn } = await added(theo!, crew.crewId, gameId);
    expect(puzzleIn).toEqual({
      crewId: crew.crewId,
      name: null,
      people: crew.people.map(
        () => expect.objectContaining({ asked: false }) as unknown,
      ),
      canRemovePuzzle: true,
    });
    expect((await view(theo!, gameId)).crew).toEqual(puzzleIn);
    // Nobody hears of it, there or not.
    for (const who of [maya!, priya!])
      expect(await h.invitations(who)).toEqual({
        waiting: [],
        passed: [],
        ended: [],
        notices: [],
      });
  });

  it("is for somebody who was there for the solve, and nobody who came to look", async () => {
    const [maya, theo, lena] = await h.people("Maya", "Theo", "Lena");
    const { crewId } = await h.crew(maya!, theo!, lena!);
    const gameId = await h.room([maya!, theo!]);
    h.wait(1_000);
    await h.seat(gameId, lena!);
    expect(await error(await add(lena!, crewId, gameId))).toEqual({
      status: 422,
      error: "NOT_TOGETHER",
    });
    await h.admin.query(
      "update memberships set role = 'spectator' where game_id = $1 and user_id = $2",
      [gameId, theo!.id],
    );
    expect((await add(theo!, crewId, gameId)).status).toBe(422);
    expect(await crewIdOf(gameId)).toBeNull();
    expect((await added(maya!, crewId, gameId)).puzzleIn?.crewId).toBe(crewId);
  });

  it("lets somebody who came later ask the others, and leaves the puzzle where it is", async () => {
    const [maya, theo, lena] = await h.people("Maya", "Theo", "Lena");
    const { crewId } = await h.crew(maya!, lena!);
    const gameId = await h.room([maya!, theo!]);
    h.wait(1_000);
    await h.seat(gameId, lena!);
    const { crew, puzzleIn } = await added(lena!, crewId, gameId, theo!);
    expect(crew.people.map((p) => [p.name, p.asked])).toEqual([
      ["Maya", false],
      ["Lena", false],
      ["Theo", true],
    ]);
    expect(puzzleIn).toBeNull();
    const made = await h.ok<CrewAndPuzzle>(lena!, "POST", "/crews", {
      fromGameId: gameId,
      people: [theo!.id],
    });
    expect(made.puzzleIn).toBeNull();
    expect(await crewIdOf(gameId)).toBeNull();
  });

  it("making a crew says that the puzzle is in it, and with no room there is none", async () => {
    const [maya, theo] = await h.people("Maya", "Theo");
    const gameId = await h.room([maya!, theo!]);
    const made = await h.ok<CrewAndPuzzle>(maya!, "POST", "/crews", {
      fromGameId: gameId,
      people: [theo!.id],
    });
    expect(made.puzzleIn).toMatchObject({
      crewId: made.crew.crewId,
      canRemovePuzzle: true,
    });
    const alone = await h.ok<CrewAndPuzzle>(maya!, "POST", "/crews", {});
    expect(alone.puzzleIn).toBeNull();
  });

  it("of two crews at once one has it, and the other's person hears which only from inside it", async () => {
    const [maya, theo, ines] = await h.people("Maya", "Theo", "Ines");
    const sunday = await h.crew(maya!, theo!);
    const office = await h.crew(theo!, maya!, ines!);
    const theirs = await h.crew(theo!, ines!);
    for (let i = 0; i < 5; i += 1) {
      const gameId = await h.room([maya!, theo!]);
      const [mine, his] = await Promise.all([
        added(maya!, sunday.crewId, gameId),
        added(theo!, office.crewId, gameId),
      ]);
      const has = await crewIdOf(gameId);
      expect([sunday.crewId, office.crewId]).toContain(has);
      expect(mine.puzzleIn?.crewId).toBe(has);
      expect(his.puzzleIn?.crewId).toBe(has);
    }
    const gameId = await h.room([maya!, theo!]);
    await added(theo!, theirs.crewId, gameId);
    const res = await add(maya!, sunday.crewId, gameId);
    const text = await res.text();
    expect((JSON.parse(text) as CrewAndPuzzle).puzzleIn).toBeNull();
    expect(text).not.toContain(theirs.crewId);
    expect(await crewIdOf(gameId)).toBe(theirs.crewId);
  });

  it("a crew that has ended holds nothing", async () => {
    const [maya, theo, priya] = await h.people("Maya", "Theo", "Priya");
    const first = await h.crew(maya!, theo!);
    const gameId = await started(maya!, first.crewId, [theo!]);
    const colours = await coloursOf(maya!, gameId);
    await tilesOf(maya!, first.crewId);
    for (const who of [maya!, theo!])
      await h.ok(who, "DELETE", `/crews/${first.crewId}/me`);
    const second = await h.crew(theo!, maya!, priya!);
    const { puzzleIn } = await added(theo!, second.crewId, gameId);
    // It was added to this one, whoever started it with the other.
    expect(puzzleIn).toMatchObject({
      crewId: second.crewId,
      canRemovePuzzle: true,
    });
    expect(await coloursOf(maya!, gameId)).toEqual(colours);
    expect(
      (await tilesOf(priya!, second.crewId)).tiles.map((t) => t.gameId),
    ).toContain(gameId);
  });
});

describe("DELETE /crews/{id}/games/{gameId}", () => {
  it("takes an added puzzle out for anybody who solved it, and the room goes on", async () => {
    const [maya, theo, priya] = await h.people("Maya", "Theo", "Priya");
    const { crewId } = await h.crew(maya!, theo!, priya!);
    const gameId = await h.room([maya!, theo!]);
    const colours = await coloursOf(maya!, gameId);
    await added(maya!, crewId, gameId);
    expect(await coloursOf(maya!, gameId)).toEqual(colours);
    const may = async (who: Person) =>
      (await gamesOf(who, crewId)).find((game) => game.gameId === gameId)
        ?.canRemovePuzzle;
    expect(await Promise.all([maya!, theo!, priya!].map(may))).toEqual([
      true,
      true,
      false,
    ]);
    expect(await error(await remove(priya!, crewId, gameId))).toEqual({
      status: 403,
      error: "FORBIDDEN",
    });
    expect(await crewIdOf(gameId)).toBe(crewId);

    await removed(theo!, crewId, gameId);
    expect(await may(maya!)).toBeUndefined();
    const room = await view(maya!, gameId);
    expect(room.crew).toBeNull();
    expect(room.members.map((m) => [m.userId, m.color])).toEqual(colours);
    // Already out is out, for somebody who could not have done it too.
    for (const who of [theo!, maya!, priya!])
      await removed(who, crewId, gameId);
  });

  it("takes one the crew started out only for whoever started it, colours and all", async () => {
    const [maya, theo, priya] = await h.people("Maya", "Theo", "Priya");
    const oskar = await h.person("Oskar");
    const { crewId } = await h.crew(maya!, theo!, priya!);
    const gameId = await started(maya!, crewId, [oskar, theo!]);
    const colours = await coloursOf(maya!, gameId);
    expect((await view(theo!, gameId)).crew?.canRemovePuzzle).toBe(false);
    expect((await view(maya!, gameId)).crew?.canRemovePuzzle).toBe(true);
    // Not in the crew, so not told that there is one.
    expect((await view(oskar, gameId)).crew).toBeNull();
    for (const who of [theo!, priya!])
      expect((await remove(who, crewId, gameId)).status).toBe(403);
    await removed(maya!, crewId, gameId);
    expect(await coloursOf(theo!, gameId)).toEqual(colours);
    expect(
      await h.rows("select crew_slots from games where game_id = $1", [gameId]),
    ).toEqual([{ crew_slots: null }]);
  });

  it("says nothing of a crew to somebody outside it, and nothing about another crew's puzzle", async () => {
    const [maya, theo, ines, oskar] = await h.people(
      "Maya",
      "Theo",
      "Ines",
      "Oskar",
    );
    const mine = await h.crew(maya!, theo!);
    const theirs = await h.crew(ines!, oskar!);
    const gameId = await h.room([maya!, theo!, ines!]);
    await added(ines!, theirs.crewId, gameId);
    const none = { status: 404, error: "CREW_NOT_FOUND" };
    for (const [crew, game] of [
      [theirs.crewId, gameId],
      [theirs.crewId, randomUUID()],
      [randomUUID(), gameId],
      ["nonsense", gameId],
    ] as const)
      expect(await error(await remove(maya!, crew, game))).toEqual(none);
    // Somebody whose Undo comes after another crew was given the puzzle.
    for (const game of [gameId, randomUUID(), "nonsense"])
      await removed(maya!, mine.crewId, game);
    expect(await crewIdOf(gameId)).toBe(theirs.crewId);
    // Asked is not in.
    const { crew } = await h.asked(maya!, [ines!]);
    expect(await error(await remove(ines!, crew.crewId, gameId))).toEqual(none);
  });

  it("before the solve it ends the open invitations without a word, and whoever came in stays", async () => {
    const [maya, theo, ines] = await h.people("Maya", "Theo", "Ines");
    const { crewId } = await h.crew(maya!, theo!, ines!);
    const gameId = await started(maya!, crewId, [], "on");
    const invited = async (who: Person) =>
      (await h.invitations(who)).waiting.map((row) => row.invitationId);
    const [toTheo] = await invited(theo!);
    const [toInes] = await invited(ines!);
    await h.ok(ines!, "POST", `/invitations/${toInes!}/join`);
    await removed(maya!, crewId, gameId);

    const nothing = { waiting: [], passed: [], ended: [], notices: [] };
    for (const who of [theo!, ines!])
      expect(await h.invitations(who)).toEqual(nothing);
    expect(
      await error(await h.call(theo!, "POST", `/invitations/${toTheo!}/join`)),
    ).toEqual({ status: 409, error: "INVITATION_ENDED", how: "withdrawn" });
    expect(
      (await h.call(theo!, "POST", `/crews/${crewId}/games/${gameId}/join`))
        .status,
    ).toBe(404);
    const { crew } = await h.ok<CrewPage>(theo!, "GET", `/crews/${crewId}`);
    expect(crew.on).toEqual([]);
    expect((await view(ines!, gameId)).members.map((m) => m.userId)).toEqual([
      maya!.id,
      ines!.id,
    ]);
    // Solved, it is nobody's, and somebody who was there can add it to the right crew.
    await h.solve(gameId);
    expect(await h.invitations(theo!)).toEqual(nothing);
    const right = await h.crew(maya!, ines!);
    await added(ines!, right.crewId, gameId);
    expect((await view(ines!, gameId)).crew?.canRemovePuzzle).toBe(true);
  });

  it("an invitation that ended so has not gone by, and the start is still one of the crew's day", async () => {
    const [maya, theo] = await h.people("Maya", "Theo");
    const { crewId } = await h.crew(maya!, theo!);
    for (let i = 0; i < 3; i += 1) {
      const gameId = await started(maya!, crewId, [], "on");
      await removed(maya!, crewId, gameId);
      h.wait(DAY + MINUTE);
    }
    await started(maya!, crewId, [], "on");
    expect((await h.invitations(theo!)).waiting).toHaveLength(1);

    // Twenty in a day between them, the ones taken out among them.
    const [ivo, zoe] = await h.people("Ivo", "Zoe");
    const crew = await h.crew(ivo!, zoe!);
    for (let i = 0; i < 20; i += 1) {
      const who = i % 2 === 0 ? ivo! : zoe!;
      await removed(
        who,
        crew.crewId,
        await started(who, crew.crewId, [], "on"),
      );
    }
    const over = await h.call(ivo!, "POST", "/games", {
      puzzleId: await h.puzzle(),
      crewId: crew.crewId,
    });
    expect(over.status).toBe(429);
  });

  it("lets those solved after it close up, and added again it lies and is counted where it was", async () => {
    const [maya, theo] = await h.people("Maya", "Theo");
    const { crewId } = await h.crew(maya!, theo!);
    for (let i = 0; i < 3; i += 1) await started(maya!, crewId, [theo!]);
    const before = await tilesOf(theo!, crewId);
    expect(before.tiles.map((t) => t.number)).toEqual([4, 3, 2, 1]);
    const [, , second] = before.tiles;
    await removed(maya!, crewId, second!.gameId);

    const without = await tilesOf(theo!, crewId);
    // Counted again, with none left out: an app takes a number for the puzzle's place in the order solved.
    expect(without.tiles.map((t) => t.number)).toEqual([3, 2, 1]);
    expect(without.stones?.map((s) => s.number)).toEqual([1, 2, 3]);
    // All of one size, so each of those after it has the place of the one before.
    const spots = ({ stones }: CrewTiles) => stones!.map(({ x, y }) => [x, y]);
    expect(spots(without)).toEqual(spots(before).slice(0, 3));
    expect(without.stones!.map((s) => s.gameId)).toEqual(
      before
        .stones!.map((s) => s.gameId)
        .filter((gameId) => gameId !== second!.gameId),
    );
    for (const stone of without.stones!)
      expect(
        without.tiles.find((t) => t.number === stone.number)?.stone,
      ).toEqual({ x: stone.x, y: stone.y });
    // A page asked for by number is by the number that was sent.
    const page = await tilesOf(theo!, crewId, 3);
    expect(page.tiles.map((t) => t.number)).toEqual([2, 1]);

    await added(theo!, crewId, second!.gameId);
    const again = await tilesOf(maya!, crewId);
    // By the day it was solved, whenever it was added.
    expect(again.tiles.map((t) => t.gameId)).toEqual(
      before.tiles.map((t) => t.gameId),
    );
    expect(again.tiles[2]).toMatchObject({
      number: 2,
      people: second!.people,
    });
    expect(again.stones).toEqual(before.stones);
  });

  it("pages of a crew that took puzzles out miss none and send none twice", async () => {
    const [maya, theo] = await h.people("Maya", "Theo");
    const { crewId } = await h.crew(maya!, theo!);
    const rooms: string[] = [];
    for (let i = 0; i < 55; i += 1) {
      const gameId = await h.room([maya!, theo!]);
      await h.admin.query("update games set crew_id = $2 where game_id = $1", [
        gameId,
        crewId,
      ]);
      rooms.push(gameId);
    }
    await tilesOf(maya!, crewId);
    for (const gone of [rooms[2]!, rooms[30]!, rooms[54]!])
      await removed(maya!, crewId, gone);
    const first = await tilesOf(maya!, crewId);
    const rest = await tilesOf(maya!, crewId, first.nextBefore!);
    expect(rest.nextBefore).toBeNull();
    expect([...first.tiles, ...rest.tiles].map((t) => t.number)).toEqual(
      Array.from({ length: 53 }, (_, i) => 53 - i),
    );
    expect(
      new Set([...first.tiles, ...rest.tiles].map((t) => t.gameId)).size,
    ).toBe(53);
  });

  it("two people at once: take it out twice, take it out as it is added elsewhere, and as the crew ends", async () => {
    for (let i = 0; i < 5; i += 1) {
      const [maya, theo, ines] = await h.people("Maya", "Theo", "Ines");
      const sunday = await h.crew(maya!, theo!);
      const office = await h.crew(theo!, maya!, ines!);
      const gameId = await h.room([maya!, theo!]);
      await added(maya!, sunday.crewId, gameId);
      const twice = await Promise.all([
        remove(maya!, sunday.crewId, gameId),
        remove(theo!, sunday.crewId, gameId),
        tilesOf(maya!, sunday.crewId),
      ]);
      expect(twice.slice(0, 2).map((res) => (res as Response).status)).toEqual([
        204, 204,
      ]);

      await added(maya!, sunday.crewId, gameId);
      const [, { puzzleIn }] = await Promise.all([
        removed(maya!, sunday.crewId, gameId),
        added(theo!, office.crewId, gameId),
      ]);
      // Either it was out in time, or Theo is told where it was as he pressed.
      const has = await crewIdOf(gameId);
      expect(has).toBe(
        puzzleIn?.crewId === office.crewId ? office.crewId : null,
      );

      await added(theo!, sunday.crewId, gameId);
      await h.ok(theo!, "DELETE", `/crews/${sunday.crewId}/me`);
      const [left, out] = await Promise.all([
        h.call(maya!, "DELETE", `/crews/${sunday.crewId}/me`),
        remove(maya!, sunday.crewId, gameId),
      ]);
      expect(left.status).toBe(204);
      expect([204, 404]).toContain(out.status);
      // Whichever came first, the puzzle can be added again.
      if (has === null)
        expect(
          (await added(maya!, office.crewId, gameId)).puzzleIn?.crewId,
        ).toBe(office.crewId);
    }
  });

  it("limits how often one person takes puzzles out", async () => {
    const [maya, theo] = await h.people("Maya", "Theo");
    const { crewId } = await h.crew(maya!, theo!);
    const gameId = await h.room([maya!, theo!]);
    for (let i = 0; i < 30; i += 1) await removed(maya!, crewId, gameId);
    const res = await remove(maya!, crewId, gameId);
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).not.toBeNull();
    await removed(theo!, crewId, gameId);
  });
});
