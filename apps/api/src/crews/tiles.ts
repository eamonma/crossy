// A crew's solved puzzles laid out round its table, for everyone in it (PROTOCOL.md section 12d, "Puzzles
// laid out"). A puzzle is laid the first time anyone asks after it is solved: its place is chosen, who
// placed each square is worked out from the room's log, and both are kept (`crew_tiles`). So a
// page reads fifty rows, and a crew that opens its page for the first time with a year behind it waits
// once.
//
// A place is kept twice: as one square of a grid, for apps from before stones, and as a stone of the
// puzzle's own size. One laid before there were stones is given its own the next time anyone asks.
//
// The stored number is the order laid, with a gap where a puzzle was taken out of the crew. What is sent
// counts the puzzles in the order they were solved, from 1 with none left out: every app, the ones already
// installed too, takes the highest for the last one solved.
//
// The rarest title of each room comes from its stored picks (archive/picks.ts), which are chosen once too.
//
// INV-6: most of these people had no seat in some of these rooms. What is kept and what is sent are
// numbers for people, squares and an order. No letter reaches either.
import {
  assignRoomSlots,
  inOrderSolved,
  layStones,
  nextPlace,
  paintingFor,
  paintingOf,
  withLead,
} from "@crossy/protocol";
import type { CrewTile, CrewTiles, Stone, TilePlace } from "@crossy/protocol";
import { firstPlaced } from "../archive/painting";
import { rarestTitles } from "../archive/picks";
import type { AppDeps } from "../context";
import type { Db } from "../db/client";
import {
  addTiles,
  chairsIn,
  lockCrew,
  placesLaid,
  seatsOf,
  setStones,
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
  const places = inOrderSolved(await layWhatIsNew(deps.db, crewId));
  /** Each puzzle's number as it is sent. */
  const sent = new Map(places.map((one, i) => [one.gameId, i + 1]));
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
  ].sort((a, b) => sent.get(b.face.gameId)! - sent.get(a.face.gameId)!);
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
      return {
        ...tile.face,
        ...solveOf(chairs, tile),
        ...paintingFor(painting, crew),
        number: sent.get(tile.face.gameId)!,
        at: tile.at,
        stone: tile.stone,
        completedAt: tile.completedAt,
        open: tile.open,
        lead,
      };
    }),
    places: places.map(placeOf),
    stones: places.map((one, i) => ({ number: i + 1, ...stoneOf(one) })),
    nextBefore: from > 0 ? from + 1 : null,
  };
}

const placeOf = ({ x, y }: TilePlace): TilePlace => ({ x, y });
/** A laid puzzle as a stone. Every one has its own once `layWhatIsNew` has run. */
const stoneOf = ({ stone, size }: Laid): Stone => ({ ...stone!, ...size });

/**
 * Lay what has been solved since anyone last asked, and give a stone to what was laid before there were any.
 * The logs are read before the crew is held. Everything that is laid is answered, in the order laid.
 */
async function layWhatIsNew(db: Db, crewId: string): Promise<readonly Laid[]> {
  const [waiting, before] = await Promise.all([
    unlaidOf(db, crewId),
    placesLaid(db, crewId),
  ]);
  if (waiting.length === 0 && before.every((one) => one.stone !== null))
    return before;
  const placed = await placedIn(db, waiting);
  return db.transaction(async (tx) => {
    if ((await lockCrew(tx, crewId)) === null) return [];
    // Somebody else may have done some of this while the logs were read.
    const there = await placesLaid(tx, crewId);
    const laid: TilePlace[] = there.map(placeOf);
    let last = there.at(-1)?.number ?? 0;
    const bare = there.filter((one) => one.stone === null);
    const rooms = (await unlaidOf(tx, crewId)).filter((room) =>
      placed.has(room.gameId),
    );
    // The old ones first and in their own order, as they would have been laid.
    const stones = layStones(
      crewId,
      there.filter((one) => one.stone !== null).map(stoneOf),
      [...bare, ...rooms].map((one) => one.size),
    );
    await setStones(
      tx,
      bare.map(({ gameId }, i) => ({ gameId, ...placeOf(stones[i]!) })),
    );
    const tiles: NewTile[] = [];
    // Colours are read with the crew held: a change of colour holds it too, so one that was let through as
    // the puzzle was being solved is written by now, and none comes after (games/colours.ts).
    const seats = await seatsOf(
      tx,
      rooms.map((room) => room.gameId),
    );
    for (const [i, room] of rooms.entries()) {
      const { gameId, size } = room;
      const at = nextPlace(crewId, laid);
      laid.push(at);
      tiles.push({
        gameId,
        number: (last += 1),
        ...at,
        stone: placeOf(stones[bare.length + i]!),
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
    return placesLaid(tx, crewId);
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
