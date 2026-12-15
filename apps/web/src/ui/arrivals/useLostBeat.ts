// The Lost Plinth's clock: a beat every LOST_BEAT_MS while motion is allowed and the page is in
// view, starting over when the failure changes. Under Reduce Motion it never ticks.
import { useEffect, useState } from "react";
import { LOST_BEAT_MS } from "./arrivals";
import type { LostKind } from "./arrivals";

export function useLostBeat(kind: LostKind, reduce: boolean): number {
  const [beat, setBeat] = useState(0);
  const [beatKind, setBeatKind] = useState(kind);
  if (beatKind !== kind) {
    setBeatKind(kind);
    setBeat(0);
  }

  useEffect(() => {
    if (reduce) return;
    let id: number | null = null;
    const start = (): void => {
      if (id === null && !document.hidden) {
        id = window.setInterval(() => setBeat((b) => b + 1), LOST_BEAT_MS);
      }
    };
    const stop = (): void => {
      if (id !== null) window.clearInterval(id);
      id = null;
    };
    const onVisibility = (): void => {
      if (document.hidden) stop();
      else start();
    };
    start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [reduce, kind]);

  return beat;
}
