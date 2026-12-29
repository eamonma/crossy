// A crew's solved puzzles as pages of them arrive and the first is read again. Pure.
import type { CrewGames } from "@crossy/protocol";

/**
 * The newest page over what is already listed. Whatever the page holds is as the server says it now;
 * what lies past the page's last puzzle was read by "Show older puzzles" and stays.
 */
export function readAgain(newest: CrewGames, listed: CrewGames): CrewGames {
  const last = newest.games.at(-1);
  if (newest.nextBefore === null || last === undefined) return newest;
  const inPage = new Set(newest.games.map((game) => game.gameId));
  const older = listed.games.filter(
    (game) =>
      !inPage.has(game.gameId) &&
      Date.parse(game.completedAt) <= Date.parse(last.completedAt),
  );
  return older.length === 0
    ? newest
    : {
        games: [...newest.games, ...older],
        nextBefore: listed.nextBefore,
      };
}

/** What is listed once a puzzle was taken out of the crew. A page read again would leave it, past its end. */
export const without = (listed: CrewGames, gameId: string): CrewGames => ({
  games: listed.games.filter((game) => game.gameId !== gameId),
  nextBefore: listed.nextBefore,
});

/** An older page under what is listed. */
export function withOlder(listed: CrewGames, older: CrewGames): CrewGames {
  const there = new Set(listed.games.map((game) => game.gameId));
  return {
    games: [
      ...listed.games,
      ...older.games.filter((game) => !there.has(game.gameId)),
    ],
    nextBefore: older.nextBefore,
  };
}
