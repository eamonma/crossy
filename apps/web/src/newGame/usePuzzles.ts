// The reader's whole library, for New game and the Puzzles page, as it comes. The first page is enough to
// show; the rest follows behind it, so a long library never keeps anybody waiting for what they are not
// looking at.
import { useCallback, useEffect, useRef, useState } from "react";
import type { Bearer } from "../net/authedFetch";
import { withDevLoadingHold } from "../ui/devLoadingHold";
import type { PuzzleSummary } from "../ui/homeData";
import { PAGE, eachPuzzlePage, newestPuzzles } from "./library";

export interface Puzzles {
  readonly phase: "loading" | "error" | "ready";
  /** What has come, newest first. */
  readonly puzzles: readonly PuzzleSummary[];
  /** What is not in `puzzles` yet. */
  readonly rest: "loading" | "failed" | "done";
  /** Ask again for whatever did not come. */
  readonly retry: () => void;
  /** Read the newest again until these puzzles, which were added a moment ago, are here. */
  readonly bring: (puzzleIds: readonly string[]) => Promise<void>;
}

export function usePuzzles(apiBase: string, bearer: Bearer): Puzzles {
  const [puzzles, setPuzzles] = useState<readonly PuzzleSummary[]>([]);
  const [phase, setPhase] = useState<Puzzles["phase"]>("loading");
  const [rest, setRest] = useState<Puzzles["rest"]>("loading");
  const [tries, setTries] = useState(0);

  const take = useCallback((page: readonly PuzzleSummary[]): void => {
    setPuzzles((before) => {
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
    const newest = (): Promise<PuzzleSummary[]> =>
      newestPuzzles(apiBase, bearer);
    const load = import.meta.env.DEV ? withDevLoadingHold(newest) : newest;
    void (async () => {
      try {
        const first = await load();
        if (!live) return;
        take(first);
        setPhase("ready");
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
        // A library already on screen stays there.
        setPhase((was) => (was === "ready" ? was : "error"));
        setRest("failed");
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
  const latest = useRef(puzzles);
  latest.current = puzzles;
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

  return { phase, puzzles, rest, retry, bring };
}
