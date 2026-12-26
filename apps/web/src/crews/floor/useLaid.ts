// Every solved puzzle of a crew, page by page, and the newest again when the crew solves another.
import { useEffect, useRef, useState } from "react";
import type { CrewsApi } from "../api";
import { NONE, pageAfter, withPage } from "./pages";
import type { LaidPuzzles } from "./pages";

export function useLaid(
  api: CrewsApi,
  crewId: string,
  /** Changes when the crew's solved puzzles may have. */
  epoch: string,
): { readonly laid: LaidPuzzles; readonly failed: boolean } {
  const [laid, setLaid] = useState(NONE);
  const [failed, setFailed] = useState(false);
  const held = useRef(NONE);
  useEffect(() => {
    let live = true;
    void (async () => {
      let before: number | null = null;
      do {
        const answer = await api.tiles(crewId, before);
        if (!live) return;
        if (!answer.ok) return setFailed(true);
        held.current = withPage(held.current, answer.value);
        setLaid(held.current);
        before = pageAfter(held.current, answer.value);
      } while (live && before !== null);
      if (live) setFailed(false);
    })();
    return () => {
      live = false;
    };
  }, [api, crewId, epoch]);
  return { laid, failed: failed && laid.places.length === 0 };
}
