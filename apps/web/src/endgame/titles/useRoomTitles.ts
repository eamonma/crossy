// A finished room's titles, read once from the picks route with a member's bearer once the room is
// solved: for a member's own party projector (`?party=1`), which plays the reveal big as a paired
// TV does but has no screening to carry them. None until the answer lands, and none for a room
// without them.
import { useEffect, useState, useSyncExternalStore } from "react";
import type { GameStore } from "../../store/gameStore";
import type { EndgameSource } from "../useEndgameData";
import { fetchPicks } from "../wire";
import type { WireTitle } from "./reader";

const NONE: readonly WireTitle[] = [];
const NO_SUBSCRIBE = (): (() => void) => () => {};

export function useRoomTitles(
  source: EndgameSource | null,
  store: GameStore | null,
): readonly WireTitle[] {
  const solved = useSyncExternalStore(
    store?.subscribe ?? NO_SUBSCRIBE,
    () => store?.status === "completed",
    () => false,
  );
  const [titles, setTitles] = useState<readonly WireTitle[]>(NONE);
  const apiBase = source?.apiBase;
  const gameId = source?.gameId;
  const bearer = source?.bearer;
  useEffect(() => {
    if (!solved || !apiBase || !gameId || !bearer) return;
    const signal = { aborted: false };
    void fetchPicks(apiBase, gameId, bearer, { signal }).then((r) => {
      if (!signal.aborted && r.status === "ok") setTitles(r.data.titles);
    });
    return () => {
      signal.aborted = true;
    };
  }, [solved, apiBase, gameId, bearer]);
  return solved ? titles : NONE;
}
