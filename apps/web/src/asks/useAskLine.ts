// When the line about an ask shows (design/solve/ASKING.md A14). It counts only the time it can be seen: a
// call to the room is gone sooner and goes first, and a page that is hidden or covered keeps the line for
// when its person is back. The mark is on the clue all the while.
import { useCallback, useEffect, useRef, useState } from "react";
import type { ClueAsk } from "@crossy/protocol";
import type { Direction } from "@crossy/engine";
import type { Clue } from "../domain/types";
import { clueKey } from "./marks";

export const ASK_LINE_MS = 5000;
const FADE_MS = 300;
const FADE_REDUCED_MS = 150;
/** How long the way back stays after going, as FLARE.md F12 has it. */
const BACK_MS = 4000;
/** A line that comes back from behind a call stays at least this long. */
const LEAST_MS = 1500;

type Cursor = { readonly cell: number; readonly direction: Direction };

export interface AskShown {
  readonly clue: Clue;
  /** Whoever asked about the clue while the line shows, the latest first. */
  readonly asks: readonly ClueAsk[];
  readonly went: {
    readonly from: Cursor;
    readonly word: Pick<Clue, "number" | "direction"> | null;
  } | null;
  readonly phase: "on" | "fading";
  /** How long it stays as it is. */
  readonly ms: number;
}

export function useAskLine({
  clear,
  reduced,
}: {
  /** Nothing is over the line's place, and the page can be seen. */
  clear: boolean;
  reduced: boolean;
}) {
  const [shown, setShown] = useState<AskShown | null>(null);
  // What is left of the line showing. A line that says something else starts over.
  const clock = useRef<{ of: AskShown | null; ms: number }>({
    of: null,
    ms: 0,
  });

  useEffect(() => {
    if (shown === null || !clear) return;
    if (clock.current.of !== shown) clock.current = { of: shown, ms: shown.ms };
    const fading = shown.phase === "fading";
    const started = Date.now();
    const { ms } = clock.current;
    const timer = setTimeout(
      () =>
        setShown(
          fading
            ? null
            : {
                ...shown,
                phase: "fading",
                ms: reduced ? FADE_REDUCED_MS : FADE_MS,
              },
        ),
      ms,
    );
    return () => {
      clearTimeout(timer);
      clock.current = {
        of: shown,
        ms: Math.max(LEAST_MS, ms - (Date.now() - started)),
      };
    };
  }, [shown, clear, reduced]);

  const hear = useCallback(
    (clue: Clue, ask: ClueAsk): void =>
      setShown((was) => ({
        clue,
        asks: [
          ask,
          ...(was !== null && clueKey(was.clue) === clueKey(clue)
            ? was.asks.filter((one) => one.by.userId !== ask.by.userId)
            : []),
        ],
        went: null,
        phase: "on",
        ms: ASK_LINE_MS,
      })),
    [],
  );
  const go = useCallback(
    (from: Cursor, word: Pick<Clue, "number" | "direction"> | null): void =>
      setShown((was) =>
        was === null
          ? null
          : { ...was, went: { from, word }, phase: "on", ms: BACK_MS },
      ),
    [],
  );
  const dismiss = useCallback(() => setShown(null), []);
  return { shown, hear, go, dismiss };
}
