// A crew's solved puzzles laid out round its table, for everyone in it (PROTOCOL.md section 12d, "Puzzles
// laid out"). A puzzle is laid the first time anyone asks after it is solved: its place is chosen, who
// placed each square is worked out from the room's log, and both are kept (`crew_tiles`). So a
// page reads fifty rows, and a crew that opens its page for the first time with a year behind it waits
// once.
//
// The stones are always what `layAsSolved` gives for the crew's solved puzzles. So one solved before others that
// joins late has each of those laid again after it, and one taken out lets the later ones close up. The stored
// number is a puzzle's place in the order solved when its stone was last laid: from the first in that order whose
// number is not its place, or that has no stone, everything is laid again. That is also what puts right a
// floor an older server laid.
//
// A place is kept a second time, as one square of a grid, for apps from before stones. That one never moves.
//
// The rarest title of each room comes from its stored picks (archive/picks.ts), which are chosen once too.
//
// INV-6: most of these people had no seat in some of these rooms. What is kept and what is sent are
// numbers for people, squares and an order. No letter reaches either.
import {
  assignRoomSlots,
  inOrderSolved,
  layAsSolved,
  nextPlace,
  paintingFor,
  paintingOf,
  withLead,
} from "@crossy/protocol";
import type { CrewTile, CrewTiles, TilePlace } from "@crossy/protocol";
import { firstPlaced } from "../archive/painting";
import { rarestTitles } from "../archive/picks";
import type { AppDeps } from "../context";
import type { Db } from "../db/client";
import {
  addTiles,
  chairsIn,
  lockCrew,
  moveTiles,
  placesLaid,
  seatsOf,
  tilesOf,
  unlaidOf,
} from "./repository";
import type { Laid, NewTile, Unlaid } from "./repository";
import { solveOf } from "./view";

const TILES_A_PAGE = 50;
type Placed = Awaited<ReturnType<typeof firstPlaced>>;

/** Logs read at once, so one crew's first look leaves the pool to everyone else. */
const AT_ONCE = 3;

/** A page of a crew's tiles, or null for someone who is not in it, for whom nothing is laid. */
export async function crewTiles(
  deps: AppDeps,
  viewer: string,
  crewId: string,
  before: number | null,
): Promise<CrewTiles | null> {
  const chairs = await chairsIn(deps.db, crewId);
  if (!chairs.some((c) => c.userId === viewer && c.joinedAt !== null))
    return null;
  const places = await laidByNow(deps.db, crewId);
  const laid = new Map(places.map((one) => [one.gameId, one]));
  // The page is these numbers, the last first. Past the last there is nothing to leave out.
  const to = Math.min(Math.max(before ?? Infinity, 1) - 1, places.length);
  const from = Math.max(to - TILES_A_PAGE, 0);
  // One laid since `places` was read waits for the next look.
  const page = [
    ...(await tilesOf(
      deps.db,
      crewId,
      viewer,
      places.slice(from, to).map((one) => one.gameId),
    )),
  ].sort(
    (a, b) => laid.get(b.face.gameId)!.number - laid.get(a.face.gameId)!.number,
  );
  const crew = chairs.map((chair) => chair.userId);
  const titles = await rarestTitles(
    deps.db,
    page.map((tile) => tile.face.gameId),
    AT_ONCE,
  );
  return {
    tiles: page.map((tile): CrewTile => {
      const { painting, lead } = withLead(
        tile.painting,
        titles.get(tile.face.gameId) ?? null,
      );
      // As `places` has it, and not as the tile is by now: the stones may have been laid again since.
      const { number, stone } = laid.get(tile.face.gameId)!;
      return {
        ...tile.face,
        ...solveOf(chairs, tile),
        ...paintingFor(painting, crew),
        number,
        at: tile.at,
        stone,
        completedAt: tile.completedAt,
        open: tile.open,
        lead,
      };
    }),
    places: places.map(placeOf),
    stones: places.map(({ number, gameId, stone, size }) => ({
      number,
      gameId,
      ...stone,
      ...size,
    })),
    nextBefore: from > 0 ? from + 1 : null,
  };
}

const placeOf = ({ x, y }: TilePlace): TilePlace => ({ x, y });
/** A puzzle whose stone is where it should be, under the number it is sent with. */
type Lies = Laid & { readonly stone: TilePlace };

/** As much of a floor as is right, in the order solved: the first is number 1, and each has a stone. */
function rightOf(laid: readonly Laid[]): readonly Lies[] {
  const right: Lies[] = [];
  for (const one of inOrderSolved(laid)) {
    const { stone } = one;
    if (stone === null || one.number !== right.length + 1) break;
    right.push({ ...one, stone });
  }
  return right;
}

/**
 * Everything the crew has solved, laid, in the order solved. What was solved since anyone last asked is laid now,
 * and what lies wrong is laid again. The logs are read before the crew is held, and the stones worked out: a long
 * floor takes a while, and nobody else should wait for that. Under the lock only what differs is worked out again.
 */
async function laidByNow(db: Db, crewId: string): Promise<readonly Lies[]> {
  const [waiting, before] = await Promise.all([
    unlaidOf(db, crewId),
    placesLaid(db, crewId),
  ]);
  const right = rightOf(before);
  if (waiting.length === 0 && right.length === before.length) return right;
  const placed = await placedIn(db, waiting);
  const ahead = layAsSolved(crewId, [...before, ...waiting], right);
  return db.transaction(async (tx) => {
    if ((await lockCrew(tx, crewId)) === null) return [];
    // Somebody else may have done some of this while the logs were read.
    const there = new Map(
      (await placesLaid(tx, crewId)).map((one) => [one.gameId, one]),
    );
    const rooms = (await unlaidOf(tx, crewId)).filter((room) =>
      placed.has(room.gameId),
    );
    const floor = layAsSolved(crewId, [...there.values(), ...rooms], ahead).map(
      (one, i) => ({ ...one, number: i + 1 }),
    );
    await moveTiles(
      tx,
      floor.filter(({ gameId, number, stone }) => {
        const was = there.get(gameId);
        return (
          was !== undefined &&
          (was.number !== number ||
            was.stone?.x !== stone.x ||
            was.stone.y !== stone.y)
        );
      }),
    );
    const lies = new Map(floor.map((one) => [one.gameId, one]));
    const places: TilePlace[] = [...there.values()].map(placeOf);
    const tiles: NewTile[] = [];
    // Colours are read with the crew held: a change of colour holds it too, so one that was let through as
    // the puzzle was being solved is written by now, and none comes after (games/colours.ts).
    const seats = await seatsOf(
      tx,
      rooms.map((room) => room.gameId),
    );
    for (const room of rooms) {
      const { gameId, size } = room;
      const at = nextPlace(crewId, places);
      places.push(at);
      const { number, stone } = lies.get(gameId)!;
      tiles.push({
        gameId,
        number,
        ...at,
        stone,
        painting: paintingOf(size.cols * size.rows, placed.get(gameId)!, {
          // Someone whose account is gone has no seat left, and is remembered where the crew's colours
          // were given.
          ...room.crewSlots,
          ...Object.fromEntries(
            assignRoomSlots(seats.get(gameId)!, room.crewSlots),
          ),
        }),
      });
    }
    await addTiles(tx, crewId, tiles);
    return rightOf(await placesLaid(tx, crewId));
  });
}

/** Who placed each square of each room first, from the rooms' logs. */
async function placedIn(
  db: Db,
  rooms: readonly Unlaid[],
): Promise<ReadonlyMap<string, Placed>> {
  const placed = new Map<string, Placed>();
  for (let i = 0; i < rooms.length; i += AT_ONCE)
    await Promise.all(
      rooms.slice(i, i + AT_ONCE).map(async ({ gameId }) => {
        placed.set(gameId, await firstPlaced(db, gameId));
      }),
    );
  return placed;
}
