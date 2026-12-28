// Asking, and the one line it leaves (design/solve/ASKING.md A6, A8, A9, A10, A22): a press is one request,
// and one quiet line when the server has answered. Nothing is held about whoever was asked but when, so
// the line for asking too soon can name them.
import { useCallback, useEffect, useRef } from "react";
import { dismissToast, toast } from "@/components/ui/sonner";
import type { Clue } from "../domain/types";
import { QUIET_LINE_MS, SENT_TOAST } from "../flare/useLiveFlare";
import { sentLine } from "../flare/lines";
import type { AsksApi } from "./api";
import { CalledLine } from "./CalledLine";
import type { Askable } from "./people";
import { askOutcomeLine } from "./words";

const MINUTE_MS = 60_000;
/** The line with faces (A8). */
export const CALLED_MS = 6000;
/** It stays this long after a pointer that kept it has gone. */
const AFTER_HOLD_MS = 1000;

export function useAsking(api: AsksApi, gameId: string) {
  const lately = useRef(new Map<string, number>());
  const ask = useCallback(
    async (person: Askable, clue: Clue, filled: boolean): Promise<void> => {
      const before = lately.current.get(person.userId);
      const soon = before !== undefined && Date.now() - before < MINUTE_MS;
      const answer = await api.ask(gameId, person.userId, clue, filled);
      if (answer.ok) {
        lately.current.set(person.userId, Date.now());
        if ("vibrate" in navigator) navigator.vibrate(10);
      }
      toast({
        id: "ask",
        tone: "neutral",
        message: askOutcomeLine(answer, person.name, clue, soon),
        duration: answer.ok ? QUIET_LINE_MS : 4000,
      });
    },
    [api, gameId],
  );

  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(
    () => () => {
      if (timer.current === undefined) return;
      clearTimeout(timer.current);
      dismissToast(SENT_TOAST);
    },
    [],
  );
  /** The line after a call, with these faces. */
  const called = useCallback(
    (
      clue: Clue,
      people: readonly Askable[],
      /** By the board as it stands when a face is pressed. */
      isFilled: () => boolean,
    ): void => {
      const away = (): void => {
        clearTimeout(timer.current);
        timer.current = undefined;
      };
      away();
      const until = Date.now() + CALLED_MS;
      const leaveIn = (ms: number): void => {
        clearTimeout(timer.current);
        timer.current = setTimeout(() => dismissToast(SENT_TOAST), ms);
      };
      toast({
        id: SENT_TOAST,
        tone: "neutral",
        message: sentLine(clue),
        body: (
          <CalledLine
            clue={clue}
            people={people}
            onAsk={(person) => {
              away();
              dismissToast(SENT_TOAST);
              void ask(person, clue, isFilled());
            }}
          />
        ),
        stands: {
          leavesKeyboard: true,
          onHold: (held) =>
            held
              ? clearTimeout(timer.current)
              : leaveIn(Math.max(AFTER_HOLD_MS, until - Date.now())),
          onAway: away,
        },
      });
      leaveIn(CALLED_MS);
    },
    [ask],
  );
  return { ask, called };
}
