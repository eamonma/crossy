// What waits for the reader in the room that is open (design/solve/ASKING.md A14, A15): read right after
// every welcome, renewed by the `asked` notice, and gone with the game. Nobody else is ever sent any of it.
import { useCallback, useEffect, useRef, useState } from "react";
import type { AskedNotice, ClueAsk } from "@crossy/protocol";
import type { Clue, Puzzle } from "../domain/types";
import type { GameStore } from "../store/gameStore";
import type { AsksApi } from "./api";
import { useNotDismissed } from "./dismissals";
import { clueKey, latestVisit, notVisited, putAsk, readOver } from "./marks";
import type { ClueKey } from "./marks";

const NONE: readonly ClueAsk[] = [];

/** A clue the reader has been on, and the last ask about it that they had. */
interface Visit {
  readonly clue: Clue;
  readonly askedAt: string;
}

/** The notice says who by id; the room knows the rest of them. */
function askOf(notice: AskedNotice, clue: Clue, store: GameStore): ClueAsk {
  const by = store.participants.find((p) => p.userId === notice.by);
  return {
    clue: { ...notice.clue, text: clue.text ?? "" },
    by: {
      userId: notice.by,
      name: by?.displayName ?? null,
      avatarUrl: by?.avatarUrl ?? null,
      slot: null,
    },
    askedAt: notice.askedAt,
    wasFilled: notice.wasFilled,
  };
}

export function useRoomAsks({
  store,
  puzzle,
  api,
  gameId,
  ongoing,
  onAsked,
}: {
  store: GameStore;
  puzzle: Pick<Puzzle, "acrossClues" | "downClues">;
  api: AsksApi;
  gameId: string;
  ongoing: boolean;
  /** Somebody asks now, while the room is open. */
  onAsked: (clue: Clue, ask: ClueAsk) => void;
}) {
  const [all, setAsks] = useState(NONE);
  const asks = useNotDismissed(gameId, all);
  /** The reader's own switch for the room, null until it is known. */
  const [muted, setMuted] = useState<boolean | null>(null);
  const told = useRef(onAsked);
  told.current = onAsked;
  const held = useRef(all);
  held.current = all;
  // The clues the reader has been on, and those of them the server has not answered for (A13).
  const visits = useRef(new Map<ClueKey, string>());
  const unsent = useRef(new Map<ClueKey, Visit>());
  const visit = useCallback(
    async (one: Visit): Promise<void> => {
      unsent.current.set(clueKey(one.clue), one);
      const answer = await api.visited(gameId, one.clue, one.askedAt);
      if (
        (answer.ok || (answer.why !== "offline" && answer.why !== "busy")) &&
        unsent.current.get(clueKey(one.clue)) === one
      )
        unsent.current.delete(clueKey(one.clue));
    },
    [api, gameId],
  );
  /** The reader's cursor has left a clue, or they have left the room from it. */
  const leave = useCallback(
    (clue: Clue): void => {
      if (store.status !== "ongoing") return;
      const askedAt = latestVisit(held.current, clue);
      if (askedAt === null) return;
      visits.current.set(clueKey(clue), askedAt);
      held.current = notVisited(held.current, visits.current);
      setAsks(held.current);
      void visit({ clue, askedAt });
    },
    [store, visit],
  );

  useEffect(() => {
    if (!ongoing) {
      setAsks(NONE);
      return;
    }
    let live = true;
    let turn = 0;
    // The notices since the last read was sent, which its answer may not have.
    let heard: ClueAsk[] = [];
    const read = (): void => {
      const mine = ++turn;
      heard = [];
      void api.room(gameId).then((answer) => {
        if (!live || mine !== turn || !answer.ok) return;
        setAsks(notVisited(readOver(answer.value.asks, heard), visits.current));
        setMuted(answer.value.muted);
      });
    };
    const offWelcome = store.subscribeWelcome(() => {
      // Once more, and no more than once.
      const again = [...unsent.current.values()];
      unsent.current.clear();
      for (const { clue, askedAt } of again)
        void api.visited(gameId, clue, askedAt);
      read();
    });
    const offAsked = store.subscribeAsked((notice) => {
      const key = clueKey(notice.clue);
      const clue = [...puzzle.acrossClues, ...puzzle.downClues].find(
        (one) => clueKey(one) === key,
      );
      if (clue === undefined) return;
      const ask = askOf(notice, clue, store);
      heard.push(ask);
      setAsks((was) => putAsk(was, ask));
      told.current(clue, ask);
    });
    if (store.sync !== "connecting") read();
    return () => {
      live = false;
      offWelcome();
      offAsked();
    };
  }, [store, puzzle, api, gameId, ongoing]);

  /** Whether it was done. */
  const mute = useCallback(
    async (to: boolean): Promise<boolean> => {
      setMuted(to);
      const answer = await api.mute(gameId, to);
      if (!answer.ok) setMuted(!to);
      return answer.ok;
    },
    [api, gameId],
  );
  return { asks: ongoing ? asks : NONE, muted, mute, leave };
}
