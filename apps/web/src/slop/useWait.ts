import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { SlopWait } from "@crossy/protocol";
import { pageMoments } from "../net/moments";
import type { SlopApi } from "./api";
import { BOUT_MS } from "./act";
import { hasNext, heard, step } from "./patterns";
import type { Played } from "./patterns";
import { WaitStore } from "./waitStore";
import type { WaitState } from "./waitStore";

/** A waiting room, asked for while this is on a page that can be seen. */
export function useWait(
  api: SlopApi,
  roomId: string,
  you: string,
): readonly [WaitStore, WaitState] {
  const store = useMemo(
    () =>
      new WaitStore({
        api,
        roomId,
        you,
        moments: pageMoments,
        seen: () => document.visibilityState === "visible",
      }),
    [api, roomId, you],
  );
  useEffect(() => store.start(), [store]);
  return [store, useSyncExternalStore(store.subscribe, store.getSnapshot)];
}

/** How long a pattern stays before the next one, and with less motion. */
const PACE_MS = 900;
const STILL_PACE_MS = 2_000;

/** The patterns tried, one after another. */
export function usePlayed(wait: SlopWait, still: boolean): Played {
  const [played, setPlayed] = useState<Played>(() => heard(null, wait.ask));
  const now = heard(played, wait.ask);
  // Taken in during the render that brings it, so nothing shows a pattern late.
  if (now !== played) setPlayed(now);
  const more = hasNext(now);
  useEffect(() => {
    if (!more) return;
    const timer = setInterval(
      () => setPlayed((was) => step(was)),
      still ? STILL_PACE_MS : PACE_MS,
    );
    return () => clearInterval(timer);
  }, [more, still]);
  return now;
}

/** How long he cheers over a pattern that works. */
const CHEER_MS = 2_600;

/** Whether the pattern settled a moment ago, on this screen, and how many bouts of writing since. */
export function useSince(settled: boolean): {
  readonly cheering: boolean;
  readonly bout: number;
} {
  const arrived = useRef(settled);
  const [cheering, setCheering] = useState(false);
  const [bout, setBout] = useState(0);
  useEffect(() => {
    if (!settled) {
      arrived.current = false;
      return;
    }
    // Someone who comes in later finds the pattern done.
    const watched = !arrived.current;
    setCheering(watched);
    setBout(0);
    const over = setTimeout(() => setCheering(false), CHEER_MS);
    const bouts = setInterval(() => setBout((n) => n + 1), BOUT_MS);
    return () => {
      clearTimeout(over);
      clearInterval(bouts);
    };
  }, [settled]);
  return { cheering, bout };
}

/** Whether this screen itself has watched the ask for longer than puzzles usually take. It counts what it
 * saw and compares no clocks, so it never says so wrongly. */
export function useLong(wait: SlopWait): boolean {
  const { askId, usuallySeconds } = wait.ask;
  const [long, setLong] = useState<string | null>(null);
  useEffect(() => {
    if (usuallySeconds === null) return;
    const timer = setTimeout(
      () => setLong(askId),
      usuallySeconds * 1.25 * 1000,
    );
    return () => clearTimeout(timer);
  }, [askId, usuallySeconds]);
  return long === askId;
}
