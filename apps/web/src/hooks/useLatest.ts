import { useRef } from "react";
import type { RefObject } from "react";

/** What a value was at the last render, for a listener or a timer that outlives one. */
export function useLatest<T>(value: T): RefObject<T> {
  const latest = useRef(value);
  latest.current = value;
  return latest;
}
