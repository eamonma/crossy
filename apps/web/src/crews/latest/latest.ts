// The puzzles a crew solved last, for the row on its page: the page's own list has the first of them at once,
// and the floor's answer has their colours and goes on past that list's end. Pure.
import type { CrewGames, CrewTile } from "@crossy/protocol";

export const LATEST = 16;

type Face = Pick<
  CrewTile,
  | "gameId"
  | "title"
  | "rows"
  | "cols"
  | "mask"
  | "completedAt"
  | "by"
  | "others"
  | "open"
>;
export interface LatestPuzzle extends Face {
  /** Its colours. Null until they have come. */
  readonly tile: CrewTile | null;
}

const when = (one: Face): number => Date.parse(one.completedAt);

/**
 * By the day solved, and by id between two at one moment, as the server orders them. What a crew has is as its page
 * says, which is read again the most often: a puzzle its list would hold and does not was taken out.
 */
export function latestOf(
  { games, nextBefore }: CrewGames,
  tiles: readonly CrewTile[],
): readonly LatestPuzzle[] {
  const colours = new Map(tiles.map((tile) => [tile.gameId, tile]));
  const listed = new Set(games.map((game) => game.gameId));
  const last = games.at(-1);
  const ends =
    nextBefore === null || last === undefined ? -Infinity : when(last);
  return [
    ...games.map((game) => ({
      ...game,
      tile: colours.get(game.gameId) ?? null,
    })),
    ...tiles
      .filter((tile) => !listed.has(tile.gameId) && when(tile) <= ends)
      .map((tile) => ({ ...tile, tile })),
  ]
    .sort((a, b) => when(b) - when(a) || (a.gameId < b.gameId ? 1 : -1))
    .slice(0, LATEST);
}
