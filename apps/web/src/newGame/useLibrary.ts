// The puzzles New game chooses from, each with what has become of it.
import { useEffect, useMemo, useState } from "react";
import type { Bearer } from "../net/authedFetch";
import type { GameSummary } from "../ui/homeData";
import type { Resource } from "../ui/useResource";
import { everyGame, inOrder } from "./library";
import type { Item } from "./library";
import { usePuzzles } from "./usePuzzles";
import type { Puzzles } from "./usePuzzles";

/** How many rooms GET /games sends when nobody says. With this many there may be more. */
const GAMES_SENT = 50;

export interface Library extends Omit<Puzzles, "puzzles"> {
  readonly items: readonly Item[];
}

export function useLibrary(
  apiBase: string,
  bearer: Bearer,
  games: Resource<GameSummary[]> | undefined,
): Library {
  const { puzzles, ...reading } = usePuzzles(apiBase, bearer);

  // The rooms say what has become of each puzzle. Somebody with many has older ones past the first page,
  // and a puzzle solved long ago is not one nobody has started.
  const sent = games?.phase === "ready" ? games.data : null;
  const [older, setOlder] = useState<readonly GameSummary[]>([]);
  const many = (sent?.length ?? 0) >= GAMES_SENT;
  useEffect(() => {
    if (!many) return;
    let live = true;
    everyGame(apiBase, bearer).then(
      (all) => live && setOlder(all),
      // The puzzles are still there to choose from.
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [apiBase, bearer, many]);
  const items = useMemo(() => {
    const here = new Set(sent?.map((game) => game.gameId));
    return inOrder(puzzles, [
      ...(sent ?? []),
      ...older.filter((game) => !here.has(game.gameId)),
    ]);
  }, [puzzles, sent, older]);

  return { ...reading, items };
}
