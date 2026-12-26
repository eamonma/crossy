// A crew's solved puzzles laid out round its table, for everyone in it (PROTOCOL.md section 12d, "Puzzles
// laid out"). A puzzle is laid the first time anyone asks after it is solved: its place is chosen, who
// placed each square is worked out from the room's log, and both are kept for good (`crew_tiles`). So a
// page reads fifty rows, and a crew that opens its page for the first time with a year behind it waits
// once.
//
// The rarest title of each room comes from its stored picks (archive/picks.ts), which are chosen once too.
//
// INV-6: most of these people had no seat in some of these rooms. What is kept and what is sent are
// numbers for people, squares and an order. No letter reaches either.
import {
  assignRoomSlots,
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
  placesLaid,
  seatsOf,
  tilesOf,
  unlaidOf,
} from "./repository";
import type { NewTile, Unlaid } from "./repository";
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
  await layWhatIsNew(deps.db, crewId);
  const [places, laid] = await Promise.all([
    placesLaid(deps.db, crewId),
    // One more than a page, to know whether there is another.
    tilesOf(deps.db, crewId, viewer, before, TILES_A_PAGE + 1),
  ]);
  const page = laid.slice(0, TILES_A_PAGE);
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
        number: tile.number,
        at: tile.at,
        completedAt: tile.completedAt,
        open: tile.open,
        lead,
      };
    }),
    places: places.map(({ x, y }) => ({ x, y })),
    nextBefore: laid.length > TILES_A_PAGE ? page.at(-1)!.number : null,
  };
}

/** Lay what has been solved since anyone last asked. The logs are read before the crew is held. */
async function layWhatIsNew(db: Db, crewId: string): Promise<void> {
  const waiting = await unlaidOf(db, crewId);
  if (waiting.length === 0) return;
  const placed = await placedIn(db, waiting);
  await db.transaction(async (tx) => {
    if ((await lockCrew(tx, crewId)) === null) return;
    const laid: TilePlace[] = [];
    let last = 0;
    for (const { x, y, number } of await placesLaid(tx, crewId)) {
      laid.push({ x, y });
      last = Math.max(last, number);
    }
    const tiles: NewTile[] = [];
    // Somebody else may have laid some of them while the logs were read.
    const rooms = (await unlaidOf(tx, crewId)).filter((room) =>
      placed.has(room.gameId),
    );
    // Colours are read with the crew held: a change of colour holds it too, so one that was let through as
    // the puzzle was being solved is written by now, and none comes after (games/colours.ts).
    const seats = await seatsOf(
      tx,
      rooms.map((room) => room.gameId),
    );
    for (const room of rooms) {
      const { gameId } = room;
      const at = nextPlace(crewId, laid);
      laid.push(at);
      tiles.push({
        gameId,
        number: (last += 1),
        ...at,
        painting: paintingOf(room.squares, placed.get(gameId)!, {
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
