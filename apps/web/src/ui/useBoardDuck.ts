// The board's duck kept on the clock (duck.ts; design/solve/FLARE.md F9, F17). A feature asks with
// `request`; the board reads `phase` and `keep` and paints (CrosswordGrid's `duck`). Under reduced
// motion a request does nothing: no duck animation and no dip.
import { useCallback, useEffect, useState } from "react";
import { duckDeadline, duckPhase, startDuck } from "./duck";
import type { Duck, DuckPhase, DuckRequest } from "./duck";

export interface BoardDuckControl {
  /** Where the running duck stands, or null when the board is at rest. */
  readonly phase: DuckPhase | null;
  /** The squares the running duck keeps forward, or null. */
  readonly keep: ReadonlySet<number> | null;
  /** Ask the board to step back around `keep`; replaces any duck running. */
  request(request: DuckRequest): void;
}

export function useBoardDuck(reduced: boolean): BoardDuckControl {
  const [duck, setDuck] = useState<Duck | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const request = useCallback(
    (req: DuckRequest) => {
      if (reduced) return;
      const at = Date.now();
      setDuck((previous) => startDuck(previous, req, at));
      setNow(at);
    },
    [reduced],
  );

  useEffect(() => {
    if (duck === null) return;
    const next = duckDeadline(duck, now);
    if (next === null) {
      setDuck(null);
      return;
    }
    const id = setTimeout(() => setNow(Date.now()), Math.max(0, next - now));
    return () => clearTimeout(id);
  }, [duck, now]);

  // A switch to reduced motion mid-duck ends it.
  useEffect(() => {
    if (reduced) setDuck(null);
  }, [reduced]);

  const phase = duck === null ? null : duckPhase(duck, now);
  return {
    phase,
    keep: phase === null || duck === null ? null : duck.keep,
    request,
  };
}
