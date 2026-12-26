// How many times somebody has come back to this page, for a read that should happen again when they do.
import { useEffect, useRef, useState } from "react";
import { pageMoments } from "../net/moments";

/** One return is two events, and going to and fro between windows is many. */
const APART_MS = 10_000;

export function useReturns(): number {
  const [returns, setReturns] = useState(0);
  const last = useRef(-Infinity);
  useEffect(
    () =>
      pageMoments((moment) => {
        if (moment === "tick") return;
        const now = Date.now();
        if (moment === "look" && now - last.current < APART_MS) return;
        last.current = now;
        setReturns((n) => n + 1);
      }),
    [],
  );
  return returns;
}
