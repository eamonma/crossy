// The empty rooms list's wake, on a clock: a start opens his eyes, he settles on the gold, and
// only then does New game open, so the wake is seen. Under Reduce Motion it opens at once.
import { useCallback, useEffect, useRef, useState } from "react";
import { AWAKE_HOLD_MS, WAKE_BEAT_MS, nextEmptyPhase } from "./arrivals";
import type { EmptyEvent, EmptyPhase } from "./arrivals";

export function useEmptyWake(reduce: boolean, onStarted: () => void) {
  const [phase, setPhase] = useState<EmptyPhase>("sleeping");
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const started = useRef(onStarted);
  started.current = onStarted;
  const timers = useRef<number[]>([]);

  useEffect(
    () => () => {
      for (const id of timers.current) window.clearTimeout(id);
      timers.current = [];
    },
    [],
  );

  const send = useCallback(
    (event: EmptyEvent) => setPhase((p) => nextEmptyPhase(p, event, reduce)),
    [reduce],
  );
  const onIntent = useCallback(() => send("intent"), [send]);
  const onBlur = useCallback(() => send("blur"), [send]);

  const onStart = useCallback(() => {
    const before = phaseRef.current;
    const next = nextEmptyPhase(before, "start", reduce);
    if (next === before) return;
    phaseRef.current = next;
    setPhase(next);
    if (next === "awake") {
      started.current();
      return;
    }
    timers.current.push(
      window.setTimeout(() => send("settled"), WAKE_BEAT_MS),
      window.setTimeout(() => started.current(), WAKE_BEAT_MS + AWAKE_HOLD_MS),
    );
  }, [reduce, send]);

  return { phase, onIntent, onBlur, onStart };
}
