// What waits for the reader in the room that is open (design/solve/ASKING.md A14, A15): read right after
// every welcome, renewed by the `asked` notice, and gone with the game. Nobody else is ever sent any of it.
import { useCallback, useEffect, useRef, useState } from "react";
import type { AskedNotice, ClueAsk } from "@crossy/protocol";
import type { Clue, Puzzle } from "../domain/types";
import type { GameStore } from "../store/gameStore";
import type { AsksApi } from "./api";
import { clueKey, putAsk, readOver } from "./marks";

const NONE: readonly ClueAsk[] = [];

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
  const [asks, setAsks] = useState(NONE);
  /** The reader's own switch for the room, null until it is known. */
  const [muted, setMuted] = useState<boolean | null>(null);
  const told = useRef(onAsked);
  told.current = onAsked;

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
        setAsks(readOver(answer.value.asks, heard));
        setMuted(answer.value.muted);
      });
    };
    const offWelcome = store.subscribeWelcome(read);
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
  return { asks: ongoing ? asks : NONE, muted, mute };
}
