// Whether this page saw its room finish, or found it finished (INV-3): the first has the handover and the bloom,
// the second opens at rest. iOS's CelebrationGate.
import { useRef } from "react";
import type { GameStatus } from "@crossy/protocol";

export interface FinishSeen {
  /** The board has been live and ongoing on this page. */
  readonly liveOngoing: boolean;
  readonly finished: boolean;
}

export const NOTHING_SEEN: FinishSeen = {
  liveOngoing: false,
  finished: false,
};

/**
 * A fold over what the page is told. A finish is seen where a board that was live and ongoing here completes, and
 * once seen it stays. It reads `live` because status alone cannot tell the two apart: every room opens ongoing and
 * connecting, and the first welcome of a finished one says completed.
 */
export function observeFinish(
  seen: FinishSeen,
  status: GameStatus,
  live: boolean,
): FinishSeen {
  if (status === "ongoing")
    return live && !seen.liveOngoing ? { ...seen, liveOngoing: true } : seen;
  return status === "completed" && seen.liveOngoing && !seen.finished
    ? { ...seen, finished: true }
    : seen;
}

/** For the room itself, which is there on both sides of the finish. */
export function useFinishSeen(status: GameStatus, live: boolean): boolean {
  const seen = useRef(NOTHING_SEEN);
  seen.current = observeFinish(seen.current, status, live);
  return seen.current.finished;
}
