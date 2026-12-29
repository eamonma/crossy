// When the line about an ask shows, and as what (design/solve/ASKING.md A14, A25). It counts only the time it
// can be seen: a call to the room is gone sooner and goes first, and a page that is hidden or covered keeps
// the line for when its person is back. The mark is on the clue all the while.
import { useCallback, useEffect, useRef, useState } from "react";
import type { ClueAsk } from "@crossy/protocol";
import type { Direction } from "@crossy/engine";
import type { Clue } from "../domain/types";
import {
  arrivedOn,
  heard,
  keptTo,
  NO_LINE,
  opened,
  settled,
  touched,
  wentTo,
} from "./lineStays";
import type { AskLineState } from "./lineStays";
import { clueKey } from "./marks";
import type { ClueKey } from "./marks";

export const ASK_LINE_MS = 5000;
const FADE_MS = 300;
const FADE_REDUCED_MS = 150;
/** How long the way back stays after going, as FLARE.md F12 has it. */
const BACK_MS = 4000;
/** A line that comes back from behind a call stays at least this long. */
const LEAST_MS = 1500;

type Cursor = { readonly cell: number; readonly direction: Direction };
type Word = Pick<Clue, "number" | "direction">;

/** The reader has gone to the clue, and may go back. */
interface Went {
  readonly key: ClueKey;
  readonly asks: readonly ClueAsk[];
  readonly from: Cursor;
  readonly word: Word | null;
  readonly phase: "on" | "fading";
}

export interface AskShown {
  readonly key: ClueKey;
  /** Whoever asked about the clue, the latest first. */
  readonly asks: readonly ClueAsk[];
  readonly small: boolean;
  /** How many other clues the small one stands for. */
  readonly more: number;
  readonly went: Went | null;
}

/** Calls `done` once `of` has been seen for `ms`. Another `of` starts over, and null is nothing to wait
 * for. */
function useSeenFor(
  of: unknown,
  ms: number,
  clear: boolean,
  done: () => void,
): void {
  const left = useRef<{ of: unknown; ms: number }>({ of: null, ms: 0 });
  const end = useRef(done);
  end.current = done;
  useEffect(() => {
    if (of === null || !clear) return;
    if (left.current.of !== of) left.current = { of, ms };
    const started = Date.now();
    const wait = left.current.ms;
    const timer = setTimeout(() => end.current(), wait);
    return () => {
      clearTimeout(timer);
      left.current = {
        of,
        ms: Math.max(LEAST_MS, wait - (Date.now() - started)),
      };
    };
  }, [of, ms, clear]);
}

export function useAskLine({
  clear,
  reduced,
  waiting,
  on,
}: {
  /** Nothing is over the line's place, and the page can be seen. */
  readonly clear: boolean;
  readonly reduced: boolean;
  /** What waits, by clue. A line goes with it. */
  readonly waiting: ReadonlyMap<ClueKey, readonly ClueAsk[]>;
  /** The clue the cursor is on. */
  readonly on: ClueKey | null;
}) {
  const [held, setLine] = useState<AskLineState>(NO_LINE);
  /** Another for each ask, so the 5 seconds start over. */
  const [turn, setTurn] = useState<object | null>(null);
  const [went, setWent] = useState<Went | null>(null);
  const line = keptTo(held, (key) => waiting.has(key));
  useEffect(() => {
    if (line !== held) setLine(line);
  }, [line, held]);

  const whole = line.keys.length > 0 && !line.small && went === null;
  useSeenFor(whole && !line.settled ? turn : null, ASK_LINE_MS, clear, () =>
    setLine(settled),
  );
  const fade = reduced ? FADE_REDUCED_MS : FADE_MS;
  useSeenFor(went, went?.phase === "fading" ? fade : BACK_MS, clear, () =>
    setWent((was) =>
      was?.phase === "on" ? { ...was, phase: "fading" } : null,
    ),
  );
  useEffect(() => {
    if (on !== null) setLine((was) => arrivedOn(was, on));
  }, [on]);

  const hear = useCallback((clue: Word): void => {
    setWent(null);
    setTurn({});
    setLine((was) => heard(was, clueKey(clue)));
  }, []);
  const seen = clear && went === null;
  const touch = useCallback((): void => {
    if (seen) setLine((was) => touched(was, on));
  }, [seen, on]);
  const open = useCallback(() => setLine(opened), []);
  const go = useCallback(
    (shown: AskShown, from: Cursor, word: Word | null): void => {
      setWent({
        key: shown.key,
        asks: shown.asks,
        from,
        word,
        phase: "on",
      });
      setLine((was) => ({ ...wentTo(was, shown.key), small: true }));
    },
    [],
  );
  /** The way back was taken, or is not wanted. */
  const back = useCallback(() => setWent(null), []);

  const key = went?.key ?? line.keys[0];
  const shown: AskShown | null =
    key === undefined
      ? null
      : {
          key,
          asks: waiting.get(key) ?? went?.asks ?? [],
          small: went === null && line.small,
          more: line.keys.length - 1,
          went,
        };
  return { shown, hear, touch, open, go, back };
}
