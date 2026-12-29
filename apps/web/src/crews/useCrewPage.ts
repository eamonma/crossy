// A crew's page as the server last said it, read again while somebody looks at it: a chair pulls up
// within half a minute of its person coming into the room.
import { useCallback, useEffect, useRef, useState } from "react";
import type { Crew, CrewPage } from "@crossy/protocol";
import { NEW_CREW } from "../nav";
import { pageMoments } from "../net/moments";
import type { WhyNot } from "./api";
import type { CrewsDesk } from "./desk";
import { readAgain, withOlder, without } from "./together";

export type CrewPageState =
  | { readonly phase: "loading" }
  /** No such crew, or the reader is not in it. The server does not say which. */
  | { readonly phase: "missing" }
  | { readonly phase: "failed"; readonly why: WhyNot }
  | { readonly phase: "ready"; readonly page: CrewPage };

export interface CrewPageDesk {
  readonly state: CrewPageState;
  /** Read again now, after a change. */
  readonly refresh: () => void;
  /** Read from the start, after a failure. */
  readonly retry: () => void;
  /** Show a page that has just been read. */
  readonly show: (page: CrewPage) => void;
  /** Show what the server has just answered, or what it is about to. */
  readonly patch: (change: { crew?: Partial<Crew>; link?: string }) => void;
  /** A solved puzzle was taken out of the crew. */
  readonly drop: (gameId: string) => void;
  /** Ten more solved puzzles. Resolves to why not, or null. */
  readonly older: () => Promise<WhyNot | null>;
}

export function useCrewPage(
  api: CrewsDesk["api"],
  crewId: string,
  /** Shown for the crew that is not made yet, which nothing is read about. */
  newCrew: Crew,
): CrewPageDesk {
  const unkept = crewId === NEW_CREW;
  const [state, setState] = useState<CrewPageState>(
    unkept
      ? {
          phase: "ready",
          page: { crew: newCrew, link: "", games: [], nextBefore: null },
        }
      : { phase: "loading" },
  );
  // Answers come back in any order; only the last one asked for is shown.
  const asked = useRef(0);

  const refresh = useCallback(() => {
    const mine = ++asked.current;
    void api.page(crewId).then((answer) => {
      if (mine !== asked.current) return;
      setState((was) => {
        if (answer.ok) {
          const page = answer.value;
          return {
            phase: "ready",
            page:
              was.phase === "ready"
                ? { ...page, ...readAgain(page, was.page) }
                : page,
          };
        }
        if (answer.why === "CREW_NOT_FOUND") return { phase: "missing" };
        // What is on screen is better than a page that says the network is down.
        return was.phase === "ready" ? was : { phase: "failed", why: answer };
      });
    });
  }, [api, crewId]);

  useEffect(() => {
    if (unkept) return;
    // A new crew that has just been made stays on the page until its own is read.
    setState((was) =>
      was.phase === "ready" && [crewId, NEW_CREW].includes(was.page.crew.crewId)
        ? was
        : { phase: "loading" },
    );
    refresh();
    const stop = pageMoments(refresh);
    return () => {
      stop();
      asked.current += 1;
    };
  }, [refresh, crewId, unkept]);

  return {
    state,
    refresh,
    retry: () => {
      setState({ phase: "loading" });
      refresh();
    },
    show: (page) => setState({ phase: "ready", page }),
    patch: ({ crew, link }) =>
      setState((was) =>
        was.phase === "ready"
          ? {
              phase: "ready",
              page: {
                ...was.page,
                crew: { ...was.page.crew, ...crew },
                link: link ?? was.page.link,
              },
            }
          : was,
      ),
    drop: (gameId) =>
      setState((was) =>
        was.phase === "ready"
          ? { ...was, page: { ...was.page, ...without(was.page, gameId) } }
          : was,
      ),
    older: async () => {
      if (state.phase !== "ready" || state.page.nextBefore === null)
        return null;
      const answer = await api.olderGames(crewId, state.page.nextBefore);
      if (!answer.ok) return answer;
      setState((was) =>
        was.phase === "ready"
          ? {
              phase: "ready",
              page: { ...was.page, ...withOlder(was.page, answer.value) },
            }
          : was,
      );
      return null;
    },
  };
}
