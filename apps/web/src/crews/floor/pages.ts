// A crew's laid puzzles as their pages come. Pure.
import type { CrewTile, CrewTiles, TilePlace } from "@crossy/protocol";

export interface LaidPuzzles {
  /** Where each one lies, those whose page has not come too. */
  readonly places: readonly TilePlace[];
  /** The last laid first. */
  readonly tiles: readonly CrewTile[];
}

export const NONE: LaidPuzzles = { places: [], tiles: [] };

/** One more page. What it holds is as the server says it now. */
export function withPage(have: LaidPuzzles, page: CrewTiles): LaidPuzzles {
  const here = new Map(have.tiles.map((tile) => [tile.gameId, tile]));
  for (const tile of page.tiles) here.set(tile.gameId, tile);
  return {
    places: page.places,
    tiles: [...here.values()].sort((a, b) => b.number - a.number),
  };
}

/** The page to ask for next, or null when there is a colour for every place. */
export const pageAfter = (have: LaidPuzzles, page: CrewTiles): number | null =>
  have.tiles.length < have.places.length ? page.nextBefore : null;

/**
 * The puzzle in this direction from one: the nearest that way, and not far aside. Null at the edge. For the
 * arrow keys.
 */
export function beside(
  tiles: readonly CrewTile[],
  from: CrewTile,
  [dx, dy]: readonly [number, number],
): CrewTile | null {
  let best: CrewTile | null = null;
  let least = Infinity;
  for (const tile of tiles) {
    const [x, y] = [tile.at.x - from.at.x, tile.at.y - from.at.y];
    const along = x * dx + y * dy;
    const far = along + Math.abs(x * dy - y * dx) * 2.2;
    if (along > 0 && far < least) [best, least] = [tile, far];
  }
  return best;
}
