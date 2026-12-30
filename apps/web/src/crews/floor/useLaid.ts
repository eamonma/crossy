// Every solved puzzle of a crew, page by page, and the newest again when the crew solves another.
import { useEffect, useRef, useState } from "react";
import type { CrewsApi } from "../api";
import { NONE, pageAfter, tookOneOut, withPage } from "./pages";
import type { LaidPuzzles } from "./pages";

/** What of them has come. */
export interface Laid {
  readonly laid: LaidPuzzles;
  readonly failed: boolean;
  /** How often a puzzle was taken out. What is drawn knows each by its number, and is then drawn anew. */
  readonly gone: number;
}

export function useLaid(
  api: CrewsApi,
  crewId: string,
  /** Changes when the crew's solved puzzles may have. Null while there are none to ask for. */
  epoch: string | null,
  /** All of them, and not the first page alone. */
  whole = true,
): Laid {
  const [gone, setGone] = useState(0);
  const [laid, setLaid] = useState(NONE);
  const [failed, setFailed] = useState(false);
  const held = useRef(NONE);
  useEffect(() => {
    if (epoch === null) return;
    let live = true;
    void (async () => {
      let before: number | null = null;
      do {
        const answer = await api.tiles(crewId, before);
        if (!live) return;
        if (answer.ok && tookOneOut(held.current, answer.value))
          setGone((n) => n + 1);
        const next = answer.ok ? withPage(held.current, answer.value) : null;
        if (!answer.ok || next === null) return setFailed(true);
        held.current = next;
        if (!whole) return setLaid(next);
        setLaid(next);
        before = pageAfter(next, answer.value);
      } while (live && before !== null);
      if (live) setFailed(false);
    })();
    return () => {
      live = false;
    };
  }, [api, crewId, epoch, whole]);
  return { laid, failed: failed && laid.stones.length === 0, gone };
}
