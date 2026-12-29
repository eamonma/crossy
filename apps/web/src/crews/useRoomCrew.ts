// The crew a room is of, as it is now: a puzzle joins a crew and leaves one while people solve it or look at its
// finish, by their own press or somebody else's (PROTOCOL.md section 12d). The room says so in its own view,
// with when each person came, which tells who was there for the solve.
import { useCallback, useEffect, useRef, useState } from "react";
import type { RoomCrew } from "@crossy/protocol";
import { authedFetch } from "../net/authedFetch";
import type { Bearer } from "../net/authedFetch";
import { pageMoments } from "../net/moments";

interface Said {
  readonly crew: RoomCrew | null;
  readonly members: readonly {
    readonly userId: string;
    readonly joinedAt: string;
  }[];
}

export function useRoomCrew({
  apiBase,
  bearer,
  gameId,
  first,
  firstIsOver,
  over,
}: {
  apiBase: string;
  bearer: Bearer;
  gameId: string;
  /** What the room said as it was opened. */
  first: Said;
  /** It was over then, so what it said still holds. */
  firstIsOver: boolean;
  /** The finish is on screen, for an account with crews. Before that nothing is asked. */
  over: boolean;
}): Said & {
  readonly crewIs: (crew: RoomCrew | null) => void;
  /** Ask the room again, for a panel that has just been opened. */
  readonly readAgain: () => void;
} {
  const [said, setSaid] = useState(first);
  // An answer from before a press here does not undo what the press did.
  const turn = useRef(0);
  const crewIs = useCallback((crew: RoomCrew | null): void => {
    turn.current += 1;
    setSaid((was) => ({ ...was, crew }));
  }, []);
  const read = useCallback(async (): Promise<void> => {
    const mine = ++turn.current;
    try {
      const answer = await authedFetch(bearer, `${apiBase}/games/${gameId}`);
      if (!answer.ok) return;
      const view = (await answer.json()) as Partial<Said>;
      if (mine === turn.current && Array.isArray(view.members))
        setSaid({ crew: view.crew ?? null, members: view.members });
    } catch {
      // What is on screen stands, and the next moment asks again.
    }
  }, [apiBase, bearer, gameId]);
  // An answer for a room that is no longer this one is nobody's.
  useEffect(() => () => void (turn.current += 1), [read]);
  useEffect(() => {
    if (!over) return;
    if (!firstIsOver) void read();
    return pageMoments((moment) => {
      if (moment !== "tick") void read();
    });
  }, [read, firstIsOver, over]);
  const readAgain = useCallback((): void => void read(), [read]);
  return { ...said, crewIs, readAgain };
}
