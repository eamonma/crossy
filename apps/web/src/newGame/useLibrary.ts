// The reader's whole library, as it comes. The first page is enough to show the page; the rest follows
// behind it, so a long library never keeps anybody waiting for what they are not looking at.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Bearer } from "../net/authedFetch";
import { withDevLoadingHold } from "../ui/devLoadingHold";
import type { GameSummary, PuzzleSummary } from "../ui/homeData";
import type { Resource } from "../ui/useResource";
import {
  PAGE,
  eachPuzzlePage,
  everyGame,
  inOrder,
  newestPuzzles,
} from "./library";
import type { Item } from "./library";

/** How many rooms GET /games sends when nobody says. With this many there may be more. */
const GAMES_SENT = 50;

export interface Library {
  readonly phase: "loading" | "error" | "ready";
  readonly items: readonly Item[];
  /** What is after the first page. */
  readonly rest: "loading" | "failed" | "done";
  /** Ask again for whatever did not come. */
  readonly retry: () => void;
  /** Read the newest again until these puzzles, which were added a moment ago, are here. */
  readonly bring: (puzzleIds: readonly string[]) => Promise<void>;
}

export function useLibrary(
  apiBase: string,
  bearer: Bearer,
  games: Resource<GameSummary[]> | undefined,
): Library {
  const [known, setKnown] = useState<readonly PuzzleSummary[]>([]);
  const [phase, setPhase] = useState<Library["phase"]>("loading");
  const [rest, setRest] = useState<Library["rest"]>("loading");
  const [tries, setTries] = useState(0);

  const take = useCallback((page: readonly PuzzleSummary[]): void => {
    setKnown((before) => {
      const here = new Set(before.map((one) => one.puzzleId));
      const more = page.filter((one) => !here.has(one.puzzleId));
      return more.length === 0
        ? before
        : [...before, ...more].sort((a, b) =>
            a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0,
          );
    });
  }, []);

  useEffect(() => {
    let live = true;
    let shown = false;
    const newest = (): Promise<PuzzleSummary[]> =>
      newestPuzzles(apiBase, bearer);
    const load = import.meta.env.DEV ? withDevLoadingHold(newest) : newest;
    void (async () => {
      try {
        const first = await load();
        if (!live) return;
        take(first);
        setPhase("ready");
        shown = true;
        if (first.length === PAGE)
          await eachPuzzlePage(
            apiBase,
            bearer,
            (page) => {
              if (live) take(page);
              return live;
            },
            first.at(-1)!.createdAt,
          );
        if (live) setRest("done");
      } catch {
        if (!live) return;
        if (shown) setRest("failed");
        // A library already on screen stays there.
        else setPhase((was) => (was === "ready" ? was : "error"));
      }
    })();
    return () => {
      live = false;
    };
  }, [apiBase, bearer, take, tries]);

  const retry = useCallback((): void => {
    setPhase((was) => (was === "error" ? "loading" : was));
    setRest("loading");
    setTries((n) => n + 1);
  }, []);
  const latest = useRef(known);
  latest.current = known;
  const bring = useCallback(
    async (puzzleIds: readonly string[]): Promise<void> => {
      const awaited = new Set(puzzleIds);
      for (const { puzzleId } of latest.current) awaited.delete(puzzleId);
      if (awaited.size === 0) return;
      await eachPuzzlePage(apiBase, bearer, (page) => {
        take(page);
        for (const { puzzleId } of page) awaited.delete(puzzleId);
        return awaited.size > 0;
      });
    },
    [apiBase, bearer, take],
  );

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
    return inOrder(known, [
      ...(sent ?? []),
      ...older.filter((game) => !here.has(game.gameId)),
    ]);
  }, [known, sent, older]);

  return { phase, items, rest, retry, bring };
}
