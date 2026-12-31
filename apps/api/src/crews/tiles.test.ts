// A crew's solved puzzles laid out (PROTOCOL.md section 12d, "Puzzles laid out"): who may read them, that
// they hold no letter, that
// they lie by the day they were solved, and that they say what the room's own analysis says. Over a real Postgres.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PICKER_VERSION, TITLES_VERSION } from "@crossy/endgame";
import { assignRoomSlots, layStones, nextPlace } from "@crossy/protocol";
import type { CrewTile, CrewTiles } from "@crossy/protocol";
import {
  BOOT_TIMEOUT_MS,
  DAY,
  FACE,
  MINUTE,
  SECRETS,
  startHarness,
} from "./testing";
import type { Harness, Person } from "./testing";

let h: Harness;
beforeAll(async () => {
  h = await startHarness();
}, BOOT_TIMEOUT_MS);
afterAll(() => h?.stop(), 60_000);

/** The harness's puzzle, square by square. */
const RIGHT: Record<number, string> = {
  0: "ZQX",
  1: "JKV",
  3: "X",
  4: "J",
  5: "K",
  7: "V",
  8: "A",
};
/** What the session would have written: who typed what, a second apart. */
async function typed(
  gameId: string,
  strokes: readonly (readonly [Person, number, string?])[],
): Promise<void> {
  for (const [i, [who, cell, value]] of strokes.entries())
    await h.admin.query(
      `insert into cell_events (game_id, seq, cell, user_id, value, at)
       values ($1, $2, $3, $4, $5, $6)`,
      [
        gameId,
        i + 1,
        cell,
        who.id,
        value ?? RIGHT[cell],
        new Date(h.clock.now + i * 1_000),
      ],
    );
}
const read = (who: Person, crewId: string, before?: number) =>
  h.ok<CrewTiles>(
    who,
    "GET",
    `/crews/${crewId}/tiles${before === undefined ? "" : `?before=${before}`}`,
  );
const placesOf = ({ tiles }: CrewTiles) =>
  new Map(tiles.map((t) => [t.gameId, [t.number, t.at, t.stone]]));
/** The harness's puzzle as a stone. */
const SIZE = { cols: FACE.cols, rows: FACE.rows };
const spot = ({ x, y }: { x: number; y: number }) => ({ x, y });
/** Give a puzzle that is not laid yet a pattern of this size, so that where the others lie depends on it. */
const sized = (gameId: string, cols: number, rows = cols) =>
  h.admin.query(
    `update games set puzzle_snapshot = puzzle_snapshot
       || jsonb_build_object('rows', $2::int, 'cols', $3::int) where game_id = $1`,
    [gameId, rows, cols],
  );
const add = (who: Person, crewId: string, fromGameId: string) =>
  h.ok(who, "POST", `/crews/${crewId}/people`, { fromGameId, people: [] });
/** The whole floor, on one page: by the day solved, and as they would be laid from nothing. */
function laidByTheDay(crewId: string, { tiles, stones }: CrewTiles): void {
  expect(stones).toEqual(
    layStones(
      crewId,
      [],
      stones!.map(({ cols, rows }) => ({ cols, rows })),
    ).map((stone, i) => ({
      ...stone,
      number: i + 1,
      gameId: tiles.at(-1 - i)!.gameId,
    })),
  );
  expect(tiles.map((t) => t.number)).toEqual(
    stones!.map((s) => s.number).reverse(),
  );
  for (const { number, stone } of tiles)
    expect(stone).toEqual(spot(stones![number - 1]!));
  const times = tiles.map((t) => Date.parse(t.completedAt));
  expect(times).toEqual([...times].sort((a, b) => b - a));
}

/** A puzzle the crew started, solved by the people in it. */
async function solved(
  crewId: string,
  people: readonly Person[],
  strokes: Parameters<typeof typed>[1] = [],
): Promise<string> {
  const { gameId } = await h.start(people[0]!, crewId);
  for (const who of people.slice(1)) {
    await h.seat(gameId, who);
    h.wait(1_000);
  }
  await typed(gameId, strokes);
  h.wait(MINUTE);
  await h.solve(gameId);
  return gameId;
}

describe("GET /crews/{id}/tiles", () => {
  it("INV-6: someone in the crew who had no seat reads who placed which square, as numbers, and no letter", async () => {
    const [maya, theo, june] = await h.people("Maya", "Theo", "June");
    const { crewId } = await h.crew(maya!, theo!, june!);
    const gameId = await solved(
      crewId,
      [maya!, theo!],
      [
        [theo!, 4],
        [maya!, 0, "WRONG"],
        [maya!, 0],
        [theo!, 1],
        [maya!, 3],
        [maya!, 5],
        // Written over, and first placed all the same.
        [theo!, 3],
        [theo!, 7],
        [theo!, 8],
      ],
    );
    const text = await (
      await h.call(june!, "GET", `/crews/${crewId}/tiles`)
    ).text();
    for (const secret of [...SECRETS, "WRONG"])
      expect(text).not.toContain(secret);

    const { tiles } = JSON.parse(text) as CrewTiles;
    const slots = new Map(
      (
        await h.ok<{
          crew: { people: { userId: string; slot: number }[] };
        }>(june!, "GET", `/crews/${crewId}`)
      ).crew.people.map((p) => [p.userId, p.slot]),
    );
    expect(tiles.find((t) => t.gameId === gameId)).toEqual({
      ...FACE,
      gameId,
      number: 2,
      at: nextPlace(crewId, [{ x: 0, y: 1 }]),
      stone: spot(layStones(crewId, [], [SIZE, SIZE])[1]!),
      completedAt: expect.any(String) as string,
      seconds: 60,
      by: [maya!.id, theo!.id],
      others: 0,
      open: false,
      people: [
        { userId: theo!.id, slot: slots.get(theo!.id)! },
        { userId: maya!.id, slot: slots.get(maya!.id)! },
      ],
      squares: [1, 0, null, 1, 0, 1, null, 0, 0],
      order: [4, 0, 1, 3, 5, 7, 8],
      lead: null,
    } satisfies CrewTile);

    // The room itself says the same.
    const analysis = await h.ok<{
      owners: Record<number, string>;
      sequence: { cell: number }[];
    }>(maya!, "GET", `/games/${gameId}/analysis`);
    const tile = tiles.find((t) => t.gameId === gameId)!;
    expect(tile.order).toEqual(analysis.sequence.map((s) => s.cell));
    for (const [cell, userId] of Object.entries(analysis.owners))
      expect(tile.people[tile.squares[Number(cell)]!]!.userId).toBe(userId);
  });

  it("is nobody else's: one only asked, one who left, a stranger and a guest", async () => {
    const [maya, theo, stranger] = await h.people("Maya", "Theo", "Stranger");
    const { crew } = await h.asked(maya!, [theo!]);
    const path = `/crews/${crew.crewId}/tiles`;
    for (const who of [theo!, stranger!]) {
      const res = await h.call(who, "GET", path);
      expect([res.status, await res.json()]).toEqual([
        404,
        expect.objectContaining({ error: "CREW_NOT_FOUND" }),
      ]);
    }
    const guest = await h.person("Guest", "guest");
    expect((await h.call(guest, "GET", path)).status).toBe(403);
    expect((await h.call(null, "GET", path)).status).toBe(401);
    expect((await h.call(maya!, "GET", "/crews/nonsense/tiles")).status).toBe(
      404,
    );
    // Asking laid nothing for any of them.
    expect(
      await h.rows("select 1 from crew_tiles where crew_id = $1", [
        crew.crewId,
      ]),
    ).toEqual([]);
    expect((await read(maya!, crew.crewId)).tiles).toHaveLength(1);
    await h.ok(maya!, "DELETE", `/crews/${crew.crewId}/me`, undefined, 204);
    expect((await h.call(maya!, "GET", path)).status).toBe(404);
  });

  it("an old puzzle that joins takes its place by the day it was solved, and only those solved after it are laid again", async () => {
    const [maya, theo] = await h.people("Maya", "Theo");
    const { crewId } = await h.crew(maya!, theo!);
    const [made] = await h.rows(
      "select game_id from games where crew_id = $1",
      [crewId],
    );
    await sized(made!.game_id as string, 15);
    await sized(await solved(crewId, [maya!]), 21);
    // Solved between the crew's puzzles, and not the crew's yet.
    h.wait(MINUTE);
    const old = await h.room([maya!, theo!]);
    // Where stones lie follows from the crew's own id, and round one crew in twenty a 5 by 5 fits without
    // moving anyone. So it is the smallest that moves those after it in this crew.
    const after = (sizes: readonly number[], from: number) =>
      layStones(
        crewId,
        [],
        sizes.map((n) => ({ cols: n, rows: n })),
      )
        .slice(from)
        .map(spot);
    const joins = [5, 9, 13, 17, 21].find(
      (n) =>
        JSON.stringify(after([15, 21, n, 15, 21], 3)) !==
        JSON.stringify(after([15, 21, 15, 21], 2)),
    )!;
    await sized(old, joins);
    h.wait(MINUTE);
    await sized(await solved(crewId, [theo!]), 15);
    await sized(await solved(crewId, [theo!, maya!]), 21);
    const first = await read(maya!, crewId);
    laidByTheDay(crewId, first);
    const rows = () =>
      h.rows(
        `select game_id, number, x, y, people, squares, placed, xmin::text
         from crew_tiles where crew_id = $1 order by number`,
        [crewId],
      );
    const were = await rows();

    await add(maya!, crewId, old);
    const second = await read(theo!, crewId);
    laidByTheDay(crewId, second);
    expect(second.stones!.map((s) => s.cols)).toEqual([15, 21, joins, 15, 21]);
    expect(second.stones![2]!.gameId).toBe(old);
    expect(second.stones!.slice(0, 2)).toEqual(first.stones!.slice(0, 2));
    expect(second.stones!.slice(3).map(spot)).not.toEqual(
      first.stones!.slice(2).map(spot),
    );
    // Those before it are not written, and of the others nothing but the number and the stone.
    const are = await rows();
    expect(are.slice(0, 2)).toEqual(were.slice(0, 2));
    expect(are.slice(3)).toEqual(
      were.slice(2).map((row, i) => ({
        ...row,
        number: i + 4,
        xmin: expect.any(String) as string,
      })),
    );
    // Once: whoever asks next is told the same, and nothing is written.
    expect((await read(maya!, crewId)).stones).toEqual(second.stones);
    expect(await rows()).toEqual(are);
  });

  it("an app from before stones has each puzzle where it was first laid, whatever joins", async () => {
    const [maya, theo] = await h.people("Maya", "Theo");
    const old = await h.room([maya!, theo!]);
    h.wait(MINUTE);
    const { crewId } = await h.crew(maya!, theo!);
    await solved(crewId, [maya!]);
    const first = await read(maya!, crewId);
    await add(maya!, crewId, old);
    const second = await read(maya!, crewId);
    const at = ({ tiles }: CrewTiles) =>
      new Map(tiles.map((tile) => [tile.gameId, tile.at]));
    const now = at(second);
    expect(now.get(old)).toEqual(
      nextPlace(crewId, [{ x: 0, y: 1 }, ...first.places]),
    );
    now.delete(old);
    expect(now).toEqual(at(first));
  });

  it("puzzles of one size: the old one has another's very place, and each stone says whose it is", async () => {
    const [maya, theo] = await h.people("Maya", "Theo");
    const old = await h.room([maya!, theo!]);
    h.wait(MINUTE);
    const { crewId } = await h.crew(maya!, theo!);
    await solved(crewId, [maya!]);
    const first = await read(maya!, crewId);
    await add(maya!, crewId, old);
    const second = await read(maya!, crewId);
    expect(second.stones!.slice(0, 2).map(spot)).toEqual(
      first.stones!.map(spot),
    );
    expect(second.stones!.map((s) => s.gameId)).toEqual([
      old,
      ...first.stones!.map((s) => s.gameId),
    ]);
  });

  it("a floor an older server laid, by the day each joined, is put right the next time anyone asks", async () => {
    const [maya, theo] = await h.people("Maya", "Theo");
    const { crewId } = await h.crew(maya!, theo!);
    const ids = [(await read(maya!, crewId)).tiles[0]!.gameId];
    for (const size of [5, 21, 15, 5]) {
      ids.push(await solved(crewId, [maya!, theo!]));
      await sized(ids.at(-1)!, size);
    }
    const right = await read(maya!, crewId);
    laidByTheDay(crewId, right);
    // The third joined last, and what was laid second has been taken out since.
    const joined = [0, 1, 3, 4, 2];
    const size = right.stones!.map(({ cols, rows }) => ({ cols, rows }));
    const were = layStones(
      crewId,
      [],
      joined.map((i) => size[i]!),
    );
    const { gameId } = await h.start(maya!, crewId);
    await h.admin.query(
      "update crew_tiles set number = -number, stone_x = null, stone_y = null where crew_id = $1",
      [crewId],
    );
    for (const [k, i] of joined.entries())
      await h.admin.query(
        "update crew_tiles set number = $2, stone_x = $3, stone_y = $4 where game_id = $1",
        [ids[i], k === 0 ? 1 : k + 2, were[k]!.x, were[k]!.y],
      );
    // Somebody asks twice at once, and another puzzle is solved.
    await h.solve(gameId);
    const all = await Promise.all(
      Array.from({ length: 4 }, (_, i) =>
        read(i % 2 === 0 ? maya! : theo!, crewId),
      ),
    );
    for (const one of all) {
      laidByTheDay(crewId, one);
      expect(one.stones!.slice(0, 5)).toEqual(right.stones);
      expect(one.stones![5]).toMatchObject({ number: 6, gameId });
    }
  });

  it("an old puzzle added late is counted by the day it was solved, not the day it was added", async () => {
    const [maya, theo] = await h.people("Maya", "Theo");
    const first = await h.room([maya!, theo!]);
    h.wait(DAY);
    const { crewId } = await h.crew(maya!, theo!);
    h.wait(DAY);
    const between = await h.room([maya!, theo!]);
    h.wait(DAY);
    const last = await solved(crewId, [maya!, theo!]);
    const before = await read(maya!, crewId);
    const [, made] = before.tiles;
    const order = async () => {
      const { tiles, stones } = await read(maya!, crewId);
      // One counted under a number lies on the stone of that number.
      for (const { number, stone } of tiles)
        expect(spot(stones!.find((s) => s.number === number)!)).toEqual(stone);
      expect(stones!.map((s) => s.number)).toEqual(tiles.map((_, i) => i + 1));
      return tiles.map((t) => t.gameId);
    };
    expect(await order()).toEqual([last, made!.gameId]);
    for (const fromGameId of [between, first])
      await h.ok(maya!, "POST", `/crews/${crewId}/people`, {
        fromGameId,
        people: [],
      });
    expect(await order()).toEqual([last, between, made!.gameId, first]);
    // And laid in it, whenever each joined.
    expect(
      (
        await h.rows(
          "select game_id from crew_tiles where crew_id = $1 order by number",
          [crewId],
        )
      ).map((row) => row.game_id),
    ).toEqual([first, made!.gameId, between, last]);
  });

  it("a page asked for after an old puzzle was added goes on by the new count, and one more reading has them all", async () => {
    const [maya, theo] = await h.people("Maya", "Theo");
    const old = await h.room([maya!, theo!]);
    h.wait(DAY);
    const { crewId } = await h.crew(maya!, theo!);
    for (let i = 0; i < 59; i += 1) {
      h.wait(MINUTE);
      await h.admin.query("update games set crew_id = $1 where game_id = $2", [
        crewId,
        await h.room([maya!]),
      ]);
    }
    const first = await read(maya!, crewId);
    expect(first.nextBefore).toBe(11);
    await h.ok(maya!, "POST", `/crews/${crewId}/people`, {
      fromGameId: old,
      people: [],
    });
    const rest = await read(maya!, crewId, first.nextBefore!);
    // Each is one higher now, so the one that was 10 is in neither page.
    expect(rest.tiles.map((t) => t.number)).toEqual([
      10, 9, 8, 7, 6, 5, 4, 3, 2, 1,
    ]);
    expect(rest.tiles.at(-1)!.gameId).toBe(old);
    expect(rest.nextBefore).toBeNull();
    // And says so: a number the first page had has another stone.
    const stoneOf = (page: CrewTiles, number: number) =>
      page.stones!.find((stone) => stone.number === number);
    expect(stoneOf(rest, 60)).not.toEqual(stoneOf(first, 60));
    const again = await read(maya!, crewId);
    expect(again.stones).toEqual(rest.stones);
    const seen = new Set(
      [
        ...again.tiles,
        ...(await read(maya!, crewId, again.nextBefore!)).tiles,
      ].map((t) => t.gameId),
    );
    expect(seen.size).toBe(61);
  }, 60_000);

  it("puzzles laid before there were stones are given theirs together, in their order, once", async () => {
    const [maya, theo] = await h.people("Maya", "Theo");
    const { crewId } = await h.crew(maya!, theo!);
    // Of three sizes, so that the order they are laid in tells.
    for (const [cols, rows] of [
      [15, 15],
      [5, 5],
      [21, 21],
      [15, 15],
    ] as const) {
      const gameId = await solved(crewId, [maya!, theo!]);
      await sized(gameId, cols, rows);
    }
    const before = await read(maya!, crewId);
    await h.admin.query(
      "update crew_tiles set stone_x = null, stone_y = null where crew_id = $1",
      [crewId],
    );
    const all = await Promise.all(
      Array.from({ length: 5 }, (_, i) =>
        read(i % 2 === 0 ? maya! : theo!, crewId),
      ),
    );
    // One at a time or all at once, they come to the same.
    for (const one of all) expect(one).toEqual(before);
    expect(before.stones).toEqual(
      layStones(
        crewId,
        [],
        before.stones!.map(({ cols, rows }) => ({ cols, rows })),
      ).map((stone, i) => ({
        number: i + 1,
        gameId: before.tiles.at(-1 - i)!.gameId,
        ...stone,
      })),
    );
    expect(before.stones!.map(({ cols }) => cols)).toEqual([3, 15, 5, 21, 15]);

    // And one that code from before stones lays while this runs is given its own, and moves none.
    const late = await solved(crewId, [maya!, theo!]);
    await read(maya!, crewId);
    await h.admin.query(
      "update crew_tiles set stone_x = null, stone_y = null where game_id = $1",
      [late],
    );
    const after = await read(maya!, crewId);
    expect(after.stones!.slice(0, 5)).toEqual(before.stones);
    expect(after.stones![5]).toMatchObject({ number: 6, ...SIZE });
  });

  it("every stone is its own size, off the table and one empty square from the next", async () => {
    const [maya, theo] = await h.people("Maya", "Theo");
    const { crewId } = await h.crew(maya!, theo!);
    for (let i = 0; i < 8; i += 1) await solved(crewId, [maya!, theo!]);
    const { tiles, stones } = await read(maya!, crewId);
    for (const t of tiles)
      expect(stones!.find((s) => s.number === t.number)).toEqual({
        number: t.number,
        gameId: t.gameId,
        ...t.stone,
        cols: t.cols,
        rows: t.rows,
      });
    for (const [i, a] of stones!.entries())
      for (const b of stones!.slice(i + 1))
        expect(
          a.x > b.x + b.cols ||
            b.x > a.x + a.cols ||
            a.y > b.y + b.rows ||
            b.y > a.y + a.rows,
        ).toBe(true);
  });

  it("two people asking at once lay each puzzle once", async () => {
    const [maya, theo] = await h.people("Maya", "Theo");
    const { crewId } = await h.crew(maya!, theo!);
    for (let i = 0; i < 6; i += 1) await solved(crewId, [maya!, theo!]);
    const all = await Promise.all(
      Array.from({ length: 6 }, (_, i) =>
        read(i % 2 === 0 ? maya! : theo!, crewId),
      ),
    );
    for (const one of all) expect(placesOf(one)).toEqual(placesOf(all[0]!));
    expect(all[0]!.tiles.map((t) => t.number)).toEqual([7, 6, 5, 4, 3, 2, 1]);
  });

  it("someone who left, and someone whose account is gone, keep their squares and their colour with no name", async () => {
    const [maya, theo, june] = await h.people("Maya", "Theo", "June");
    const { crewId } = await h.crew(maya!, theo!, june!);
    const strokes = [
      [theo!, 0],
      [june!, 1],
      [maya!, 3],
    ] as const;
    const seen = await solved(crewId, [maya!, theo!, june!], strokes);
    const before = (await read(maya!, crewId)).tiles.find(
      (t) => t.gameId === seen,
    )!;
    // Solved, and nobody has looked when they go.
    const unseen = await solved(crewId, [maya!, theo!, june!], strokes);
    await h.ok(theo!, "DELETE", `/crews/${crewId}/me`, undefined, 204);
    await h.ok(june!, "DELETE", "/account");
    const { tiles } = await read(maya!, crewId);
    for (const gameId of [seen, unseen]) {
      const tile = tiles.find((t) => t.gameId === gameId)!;
      expect(tile.people).toEqual([
        { ...before.people[0], userId: null },
        { ...before.people[1], userId: null },
        before.people[2],
      ]);
      expect(tile.squares).toEqual(before.squares);
      expect(JSON.stringify(tile)).not.toContain(theo!.id);
      expect(JSON.stringify(tile)).not.toContain(june!.id);
    }
  });

  it("INV-6: the rarest title, by its kind and whom it is for, with no line and no clue", async () => {
    const [maya, theo, june] = await h.people("Maya", "Theo", "June");
    const { crewId } = await h.crew(maya!, theo!, june!);
    const title = (kind: string, who: Person, cells: number[]) => ({
      kind,
      userIds: [who.id],
      atSeconds: 9,
      cells,
      facts: { clue: { number: 41, direction: "down" }, heldSeconds: 180 },
    });
    const keep = (gameId: string, reveal: object[], version = TITLES_VERSION) =>
      h.admin.query(
        "insert into game_picks (game_id, picker_version, picks) values ($1, $2, $3)",
        [
          gameId,
          PICKER_VERSION,
          {
            windowSeconds: 10,
            picks: [],
            titlesVersion: version,
            titles: { solo: false, reveal },
          },
        ],
      );
    const [first, second, older] = [
      await solved(crewId, [maya!, theo!], [[maya!, 0]]),
      await solved(crewId, [maya!, theo!], [[maya!, 0]]),
      await solved(crewId, [maya!, theo!], [[maya!, 0]]),
    ];
    // The reveal plays the rarest last.
    await keep(first, [
      title("jinx", theo!, [1]),
      title("closer", maya!, [7, 8]),
    ]);
    // For somebody who placed no square, and with no square of its own.
    await keep(second, [title("referee", theo!, [])]);
    await keep(older, [title("closer", maya!, [8])], TITLES_VERSION - 1);
    const text = await (
      await h.call(june!, "GET", `/crews/${crewId}/tiles`)
    ).text();
    expect(text).not.toMatch(/"clue"|direction|heldSeconds|"line"/);
    const { tiles } = JSON.parse(text) as CrewTiles;
    const of = (gameId: string) => tiles.find((t) => t.gameId === gameId)!;
    expect(of(first).lead).toEqual({ kind: "closer", by: [0], cell: 8 });
    expect(of(second).lead).toEqual({ kind: "referee", by: [1], cell: null });
    expect(of(second).people[1]).toEqual({ userId: theo!.id, slot: null });
    expect(of(older).lead).toBeNull();
  });

  it("a room nobody has opened the finish of is picked once, and kept", async () => {
    const [maya, theo] = await h.people("Maya", "Theo");
    const { crewId } = await h.crew(maya!, theo!);
    const gameId = await solved(crewId, [maya!, theo!], [[maya!, 0]]);
    const kept = () =>
      h.rows("select picks, computed_at from game_picks where game_id = $1", [
        gameId,
      ]);
    expect(await kept()).toEqual([]);
    await read(maya!, crewId);
    const once = await kept();
    expect(once).toHaveLength(1);
    await read(theo!, crewId);
    expect(await kept()).toEqual(once);
  });

  it("colours are what the room wore, not what the crew wears today", async () => {
    const [maya, theo] = await h.people("Maya", "Theo");
    const room = await h.room([theo!, maya!]);
    await typed(room, [
      [maya!, 0],
      [theo!, 1],
    ]);
    const seats = await h.rows(
      "select user_id, joined_at from memberships where game_id = $1",
      [room],
    );
    const wore = assignRoomSlots(
      seats.map((s) => ({
        userId: s.user_id as string,
        joinedAt: (s.joined_at as Date).toISOString(),
      })),
    );
    const { crewId } = await h.crew(maya!, theo!);
    await h.ok(maya!, "POST", `/crews/${crewId}/people`, {
      fromGameId: room,
      people: [],
    });
    await h.admin.query(
      // One nobody in the crew has, and not the one Maya wore in the room.
      `update crew_members set slot = (
         select min(free) from generate_series(0, 11) as free
         where free <> $3
           and free not in (select slot from crew_members where crew_id = $1)
       ) where crew_id = $1 and user_id = $2`,
      [crewId, maya!.id, wore.get(maya!.id)],
    );
    const tile = (await read(maya!, crewId)).tiles.find(
      (t) => t.gameId === room,
    )!;
    expect(tile.people).toEqual([
      { userId: maya!.id, slot: wore.get(maya!.id) },
      { userId: theo!.id, slot: wore.get(theo!.id) },
    ]);
  });

  it("somebody who chose another colour in the room is laid in the one they finished with, gone since or not", async () => {
    const [maya, theo, june] = await h.people("Maya", "Theo", "June");
    const { crewId } = await h.crew(maya!, theo!, june!);
    const { gameId } = await h.start(maya!, crewId);
    for (const who of [theo!, june!])
      await h.ok(who, "POST", `/crews/${crewId}/games/${gameId}/join`);
    await typed(gameId, [
      [maya!, 0],
      [theo!, 1],
      [june!, 3],
    ]);
    const colour = (who: Person, id = gameId) =>
      h.ok<{ slot: number; free: number[] }>(who, "GET", `/games/${id}/colour`);
    const choose = (who: Person, slot: number, id = gameId) =>
      h.ok(who, "PUT", `/games/${id}/colour`, { slot });
    const [mayas, junes] = (await colour(maya!)).free;
    await choose(maya!, mayas!);
    const given = (await colour(june!)).slot;
    await choose(june!, junes!);
    // What June gave up is Theo's now.
    await choose(theo!, given);
    h.wait(MINUTE);
    await h.solve(gameId);
    // Nobody has looked when June goes.
    await h.ok(june!, "DELETE", "/account");
    const tile = async () =>
      (await read(maya!, crewId)).tiles.find((t) => t.gameId === gameId)!;
    const people = [
      { userId: maya!.id, slot: mayas },
      { userId: theo!.id, slot: given },
      { userId: null, slot: junes },
    ];
    expect((await tile()).people).toEqual(people);

    // Another colour in the crew's next puzzle changes nothing here.
    const next = await h.start(maya!, crewId);
    const { free } = await colour(maya!, next.gameId);
    await choose(maya!, free[0]!, next.gameId);
    expect((await tile()).people).toEqual(people);
  });

  it("a room with no log is laid as a pattern with nobody in it", async () => {
    const [maya, theo] = await h.people("Maya", "Theo");
    const { crewId } = await h.crew(maya!, theo!);
    const [tile] = (await read(maya!, crewId)).tiles;
    expect(tile).toMatchObject({
      mask: FACE.mask,
      people: [],
      squares: new Array(9).fill(null),
      order: [],
      open: true,
    });
  });

  it("comes fifty at a time, the last solved first, with every place on every page", async () => {
    const [maya, theo] = await h.people("Maya", "Theo");
    const { crewId } = await h.crew(maya!, theo!);
    for (let i = 0; i < 119; i += 1)
      await h.admin.query("update games set crew_id = $1 where game_id = $2", [
        crewId,
        await h.room([maya!]),
      ]);
    const first = await read(maya!, crewId);
    expect(first.places).toHaveLength(120);
    expect(first.tiles.map((t) => t.number)).toEqual(
      Array.from({ length: 50 }, (_, i) => 120 - i),
    );
    expect(first.nextBefore).toBe(71);
    const second = await read(maya!, crewId, first.nextBefore!);
    const third = await read(maya!, crewId, second.nextBefore!);
    expect(third.tiles.map((t) => t.number)).toEqual(
      Array.from({ length: 20 }, (_, i) => 20 - i),
    );
    expect(third.nextBefore).toBeNull();
    expect(third.places).toEqual(first.places);
    expect(third.stones).toEqual(first.stones);
    expect(first.stones!.map((s) => s.number)).toEqual(
      Array.from({ length: 120 }, (_, i) => i + 1),
    );
    const all = [...first.tiles, ...second.tiles, ...third.tiles];
    expect(new Set(all.map((t) => `${t.at.x},${t.at.y}`)).size).toBe(120);
    for (const wrong of ["x", "-1", "1.5"])
      expect(
        (await h.call(maya!, "GET", `/crews/${crewId}/tiles?before=${wrong}`))
          .status,
      ).toBe(400);
  }, 60_000);
});
