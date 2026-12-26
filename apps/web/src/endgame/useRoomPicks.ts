// A finished room's titles and what everyone was like, read once from the picks route with a member's
// bearer once the room is solved: for a page that draws no endgame of its own. A member's party projector
// (`?party=1`) plays them big as a paired TV does but has no screening to carry them, and a browser
// that opted out of the endgame still makes the share card. None of either until the answer lands.
import { useEffect, useState, useSyncExternalStore } from "react";
import type { GameStore } from "../store/gameStore";
import type { EndgameSource } from "./useEndgameData";
import { fetchPicks } from "./wire";
import type { PicksBody } from "./wire";

export type RoomPicks = Pick<PicksBody, "titles" | "personalities">;

const NONE: RoomPicks = { titles: [], personalities: [] };
const NO_SUBSCRIBE = (): (() => void) => () => {};

export function useRoomPicks(
  source: EndgameSource | null,
  store: GameStore | null,
): RoomPicks {
  const solved = useSyncExternalStore(
    store?.subscribe ?? NO_SUBSCRIBE,
    () => store?.status === "completed",
    () => false,
  );
  const [picks, setPicks] = useState<RoomPicks>(NONE);
  const apiBase = source?.apiBase;
  const gameId = source?.gameId;
  const bearer = source?.bearer;
  useEffect(() => {
    if (!solved || !apiBase || !gameId || !bearer) return;
    const signal = { aborted: false };
    void fetchPicks(apiBase, gameId, bearer, { signal }).then((r) => {
      if (!signal.aborted && r.status === "ok") setPicks(r.data);
    });
    return () => {
      signal.aborted = true;
      setPicks(NONE);
    };
  }, [solved, apiBase, gameId, bearer]);
  return solved ? picks : NONE;
}
