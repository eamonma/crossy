// A crew's laid puzzles as their pages come. Pure.
import type { CrewStone, CrewTile, CrewTiles } from "@crossy/protocol";
import { lotOf } from "./ground";

export interface LaidPuzzles {
  /** Where each one lies and how large it is, those whose page has not come too. */
  readonly stones: readonly CrewStone[];
  /** The last solved first. */
  readonly tiles: readonly CrewTile[];
}

export const NONE: LaidPuzzles = { stones: [], tiles: [] };

const lies = ({ x, y }: { readonly x: number; readonly y: number }): string =>
  `${x},${y}`;

/**
 * Whether a puzzle that was read still lies here. Puzzles of one size take each other's places, so the game says,
 * and from a server that does not say which puzzle a stone is, the place alone.
 */
const holds = (tile: CrewTile, stone: CrewStone | undefined): boolean =>
  stone !== undefined &&
  tile.stone !== null &&
  lies(tile.stone) === lies(stone) &&
  (stone.gameId === null || stone.gameId === tile.gameId);

const byNumber = (
  stones: readonly CrewStone[],
): ReadonlyMap<number, CrewStone> =>
  new Map(stones.map((stone) => [stone.number, stone]));

/** A number that was here is another puzzle's now, or nobody's: one was taken out of the crew, or one solved
 * before some of these was added to it, and those solved after it are counted and laid again. */
export function renumbered(have: LaidPuzzles, page: CrewTiles): boolean {
  if (page.stones === null) return false;
  const now = byNumber(page.stones);
  return have.stones.some((was) => {
    const is = now.get(was.number);
    return (
      is === undefined ||
      lies(is) !== lies(was) ||
      (is.gameId ?? was.gameId) !== (was.gameId ?? is.gameId)
    );
  });
}

/**
 * One more page. What it holds is as the server says it now, and what was held stays while it still lies under
 * its number. Null where nobody has said where they lie.
 */
export function withPage(
  have: LaidPuzzles,
  page: CrewTiles,
): LaidPuzzles | null {
  if (page.stones === null) return null;
  const now = byNumber(page.stones);
  const here = new Map(
    have.tiles
      .filter((tile) => holds(tile, now.get(tile.number)))
      .map((tile) => [tile.gameId, tile]),
  );
  for (const tile of page.tiles) here.set(tile.gameId, tile);
  return {
    stones: page.stones,
    tiles: [...here.values()].sort((a, b) => b.number - a.number),
  };
}

/** The page to ask for next, or null when there is a puzzle for every stone. */
export const pageAfter = (have: LaidPuzzles, page: CrewTiles): number | null =>
  have.tiles.length < have.stones.length ? page.nextBefore : null;

/**
 * The puzzle in this direction from one: the nearest that way, and not far aside. Null at the edge. For the
 * arrow keys.
 */
export function beside(
  { stones, tiles }: LaidPuzzles,
  from: CrewTile,
  [dx, dy]: readonly [number, number],
): CrewTile | null {
  const tileOf = new Map(tiles.map((tile) => [tile.number, tile]));
  const mine = stones.find((stone) => stone.number === from.number);
  if (mine === undefined) return null;
  const here = lotOf(mine);
  let best: CrewTile | null = null;
  let least = Infinity;
  for (const stone of stones) {
    const tile = tileOf.get(stone.number);
    if (tile === undefined || stone === mine) continue;
    const lot = lotOf(stone);
    const [x, y] = [lot.x - here.x, lot.y - here.y];
    const along = x * dx + y * dy;
    const aside = Math.abs(x * dy - y * dx);
    const far = along + aside * 2.2;
    // Mostly that way, so that a key never seems to go somewhere else.
    if (along > 0 && aside < along * 1.6 && far < least)
      [best, least] = [tile, far];
  }
  return best;
}
