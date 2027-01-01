// A puzzle with a strip of boards (PROTOCOL.md section 12, "A strip of boards"), in every answer the API gives.
//
// INV-6: until the game is completed nobody may learn what comes after the first board, nor that anything does.
// So three puzzles that look alike while they are solved, one that ends with nothing and two that end
// differently, are put in one room in turn, and every route is asked for all it says of each. Alike means byte
// for byte, headers too, so that no size and no count tells them apart either.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { ServerPuzzle } from "@crossy/protocol";
import { BOOT_TIMEOUT_MS, startHarness } from "../crews/testing";
import type { Harness, Person } from "../crews/testing";
import { dressPuzzle } from "./dressing";
import { drawGif } from "./drawn";
import { createHash } from "node:crypto";

const FILM = drawGif(4, 4);
const hash = createHash("sha256").update(FILM).digest("hex");
const frame = { x: 0, y: 0, w: 3, h: 3 };
const river = {
  box: [0, 0, 300, 300],
  paths: ["M0 0 L100 0 L100 100 L0 100 Z"],
  marks: [{ path: 0, size: [1, 3] }],
};
const first = {
  things: {
    river: {
      shown: 1,
      frame,
      colors: { day: ["#14657a", "#c0ffee"], night: ["#0f4b60", "#c0ffee"] },
    },
  },
};
/** The same first board, and nothing after it, a little, or a lot. */
const STRIPS = {
  nothing: { things: [{ id: "river", drawing: river }], boards: [first, {}] },
  little: {
    things: [{ id: "river", drawing: river }],
    boards: [first, { things: { river: { state: 1 } } }],
  },
  lot: {
    things: [
      { id: "river", drawing: river },
      { id: "heron", picture: hash, over: "letters" },
      ...Array.from({ length: 12 }, (_, i) => ({
        id: `t${i}`,
        drawing: river,
      })),
    ],
    boards: [
      first,
      {
        things: {
          heron: { shown: 1, frame, alt: "A heron lands" },
          river: { state: 1 },
        },
        lit: { cells: [0, 1], line: "HERON" },
      },
      { dark: { to: 1 }, gone: { cells: [3] } },
    ],
  },
} as const;
type Ends = keyof typeof STRIPS;
/** Asking every route as everybody is thousands of requests, each to a new server. */
const EVERY_ROUTE_MS = 60_000;

let h: Harness;
beforeAll(async () => {
  h = await startHarness();
}, BOOT_TIMEOUT_MS);
afterAll(() => h?.stop(), 60_000);

interface Room {
  readonly gameId: string;
  readonly puzzleId: string;
  readonly crewId: string;
  readonly inviteCode: string;
  readonly people: readonly Person[];
  readonly seat: string;
}
/** A crew's room with a puzzle of the host's own in it, two people, and a TV. */
async function roomOf(): Promise<Room> {
  const people = await h.people("Ada", "Bo");
  const [ada, bo] = people as [Person, Person];
  const puzzleId = await h.puzzle();
  await h.rows("update puzzles set created_by = $2 where puzzle_id = $1", [
    puzzleId,
    ada.id,
  ]);
  await h.admin.query(
    "insert into puzzle_pictures (hash, bytes) values ($1, $2) on conflict do nothing",
    [hash, FILM],
  );
  const { crewId } = await h.crew(ada, bo);
  const { gameId, inviteCode } = await h.start(ada, crewId, puzzleId);
  await h.seat(gameId, bo);
  const { pairingId, pollSecret, code } = await h.ok<Record<string, string>>(
    null,
    "POST",
    "/screens",
  );
  await h.ok(ada, "POST", `/games/${gameId}/screens`, { code });
  const { token } = await h.ok<{ token: string }>(
    null,
    "POST",
    `/screens/${pairingId}/poll`,
    { pollSecret },
  );
  return { gameId, puzzleId, crewId, inviteCode, people, seat: token };
}
/** Dress the room's puzzle so, in the library and in the game's own copy. */
async function dress({ gameId, puzzleId }: Room, ends: Ends): Promise<void> {
  const [row] = await h.rows("select data from puzzles where puzzle_id = $1", [
    puzzleId,
  ]);
  const dressed = dressPuzzle(row!["data"] as ServerPuzzle, STRIPS[ends]);
  if (!dressed.ok) throw new Error(dressed.refused.join());
  const data = JSON.stringify(dressed.puzzle);
  await h.rows("update puzzles set data = $2 where puzzle_id = $1", [
    puzzleId,
    data,
  ]);
  await h.rows("update games set puzzle_snapshot = $2 where game_id = $1", [
    gameId,
    data,
  ]);
}

const told = async (res: Response): Promise<string> =>
  JSON.stringify({
    status: res.status,
    headers: Object.fromEntries(res.headers),
    body: Buffer.from(await res.arrayBuffer()).toString("latin1"),
  });
/** What every route says to everybody: each person of the room, its TV, a stranger with the link, and nobody. */
async function everyAnswer(
  { gameId, puzzleId, crewId, inviteCode, people, seat }: Room,
  stranger: Person,
): Promise<ReadonlyMap<string, string>> {
  const app = h.makeApp();
  const paths = new Set(
    app.routes
      .filter(({ method, path }) => method === "GET" && path !== "/*")
      .flatMap(({ path }) =>
        [gameId, puzzleId, inviteCode, crewId].map((id) =>
          path
            .replace(":hash", hash)
            .replace(/:[A-Za-z]+/g, id)
            .replace("*", "x"),
        ),
      ),
  );
  const askers: Record<string, string | null> = {
    ...Object.fromEntries(people.map((p) => [p.name, `Bearer ${p.token}`])),
    stranger: `Bearer ${stranger.token}`,
    tv: `Seat ${seat}`,
    nobody: null,
  };
  const answers = new Map<string, string>();
  for (const [name, authorization] of Object.entries(askers))
    for (const path of paths) {
      // Each from a new server, which has counted nobody's requests yet.
      const res = await h.makeApp().request(path, {
        headers: authorization === null ? {} : { authorization },
      });
      expect(res.status, `${name} ${path}`).not.toBe(429);
      answers.set(`${name} ${path}`, await told(res));
    }
  return answers;
}
const everyEnd = async (room: Room, stranger: Person) => {
  // What a first visit leaves behind, such as the seat's first use, is there before anything is compared.
  await everyAnswer(room, stranger);
  const said: Partial<Record<Ends, ReadonlyMap<string, string>>> = {};
  for (const ends of Object.keys(STRIPS) as Ends[]) {
    await dress(room, ends);
    said[ends] = await everyAnswer(room, stranger);
  }
  return said as Record<Ends, ReadonlyMap<string, string>>;
};
const differing = (
  a: ReadonlyMap<string, string>,
  b: ReadonlyMap<string, string>,
): string[] =>
  [...a].filter(([path, said]) => b.get(path) !== said).map(([p]) => p);

describe("a puzzle with a strip of boards, in every answer (INV-6)", () => {
  it("is told whole once the game is completed, and its pictures are read then", async () => {
    const room = await roomOf();
    await dress(room, "lot");
    const [ada] = room.people as [Person];
    const ending = `/games/${room.gameId}/ending`;
    const picture = `/games/${room.gameId}/pictures/${hash}`;
    const ask = async (path: string) => told(await h.call(ada, "GET", path));
    const [noEnding, noPicture] = [await ask(ending), await ask(picture)];
    expect(JSON.parse(noEnding)).toMatchObject({
      status: 404,
      headers: { "cache-control": "no-store" },
    });
    expect(noEnding).toContain("ENDING_NOT_FOUND");
    expect(noPicture).toBe(
      await ask(`/games/${room.gameId}/pictures/${"0".repeat(64)}`),
    );

    await h.solve(room.gameId);
    const res = await h.call(ada, "GET", ending);
    expect(res.headers.get("cache-control")).toBe("private, no-cache");
    const body = (await res.json()) as { art: unknown; strip: unknown };
    expect(Object.keys(body).sort()).toEqual(["art", "strip"]);
    expect(body.art).toEqual([]);
    const [row] = await h.rows(
      "select puzzle_snapshot -> 'ending' -> 'strip' as strip from games where game_id = $1",
      [room.gameId],
    );
    expect(body.strip).toEqual(row!["strip"]);
    expect(JSON.parse(await ask(picture))).toMatchObject({ status: 200 });
    for (const path of [ending, picture]) {
      const tv = await h.call(null, "GET", path, undefined, {
        authorization: `Seat ${room.seat}`,
      });
      expect(tv.status).toBe(200);
    }
  });

  it(
    "before the solve no answer to anybody differs by what it ends with, nor after it is given up: every route is asked",
    async () => {
      const room = await roomOf();
      const stranger = await h.person("Cy");
      const view = `Ada /games/${room.gameId}`;

      const solving = await everyEnd(room, stranger);
      expect(solving.nothing.size).toBeGreaterThan(100);
      expect(JSON.parse(solving.lot.get(view)!)).toMatchObject({ status: 200 });
      expect(solving.lot.get(view)).toContain("#14657a");
      // One color of the two is on no board yet.
      for (const said of Object.values(solving))
        for (const [path, one] of said)
          expect(one, path).not.toMatch(
            /c0ffee|heron|\\"(ending|strip|boards)\\"/i,
          );
      expect(differing(solving.nothing, solving.little)).toEqual([]);
      expect(differing(solving.nothing, solving.lot)).toEqual([]);

      await h.close(room.gameId);
      await everyAnswer(room, stranger);
      const givenUp = await everyEnd(room, stranger);
      expect(differing(givenUp.nothing, givenUp.little)).toEqual([]);
      expect(differing(givenUp.nothing, givenUp.lot)).toEqual([]);
    },
    EVERY_ROUTE_MS,
  );

  it(
    "after the solve the room's own people and its TV are told of it, by the ending and its picture and by nothing else",
    async () => {
      const room = await roomOf();
      await h.solve(room.gameId);
      const { nothing, lot } = await everyEnd(room, await h.person("Cy"));
      const shows = [`ending`, `pictures/${hash}`].flatMap((what) =>
        ["Ada", "Bo", "tv"].map(
          (who) => `${who} /games/${room.gameId}/${what}`,
        ),
      );
      expect(differing(nothing, lot).sort()).toEqual(shows.sort());
    },
    EVERY_ROUTE_MS,
  );

  it("starting a room from it says no more than starting one from a puzzle that ends with nothing", async () => {
    const room = await roomOf();
    const [ada] = room.people as [Person];
    const said: string[] = [];
    for (const ends of Object.keys(STRIPS) as Ends[]) {
      await dress(room, ends);
      const res = await h.call(ada, "POST", "/games", {
        puzzleId: room.puzzleId,
      });
      expect(res.status).toBe(201);
      said.push(
        (await told(res))
          .replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, "an id")
          .replace(/(inviteCode\\":\\")[2-9A-Z]{8}/g, "$1a code")
          .replace(/\/[2-9A-Z]{8}\\"/g, '/a code"'),
      );
    }
    expect(new Set(said).size).toBe(1);
  });
});
