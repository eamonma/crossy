// The endgame's data hook: ask both routes once for a completed game and name the state their
// answers add up to (wire.ts `endgameData`, ENDGAME.md section 3). Both reads ride the
// authenticated seam with the room's own bearer. Nothing here surfaces an error: a route that
// does not answer leaves the finished board at rest, with no notice.
import { useEffect, useState } from "react";
import type { Bearer } from "../net/authedFetch";
import { endgameData, fetchKeystrokes, fetchPicks } from "./wire";
import type { EndgameData } from "./wire";

export interface EndgameSource {
  readonly apiBase: string;
  readonly gameId: string;
  readonly bearer: Bearer;
}

export const ENDGAME_LOADING: EndgameData = { kind: "loading" };

/**
 * `enabled` gates the reads to a completed game: an ongoing game has no endgame, and both
 * routes answer 404 for one. Re-keys on the game, and a late answer for a game the surface has
 * left is ignored.
 */
export function useEndgameData({
  source,
  enabled,
}: {
  source: EndgameSource;
  enabled: boolean;
}): EndgameData {
  const [data, setData] = useState<EndgameData>(ENDGAME_LOADING);
  const { apiBase, gameId, bearer } = source;

  useEffect(() => {
    setData(ENDGAME_LOADING);
    if (!enabled) return;
    const signal = { aborted: false };
    void Promise.all([
      fetchKeystrokes(apiBase, gameId, bearer, { signal }),
      fetchPicks(apiBase, gameId, bearer, { signal }),
    ]).then(([keystrokes, picks]) => {
      if (!signal.aborted) setData(endgameData(keystrokes, picks));
    });
    return () => {
      signal.aborted = true;
    };
  }, [enabled, apiBase, gameId, bearer]);

  return data;
}
