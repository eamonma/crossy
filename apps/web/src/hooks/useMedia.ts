import { useMemo, useSyncExternalStore } from "react";

function subscribeTo(query: string) {
  return (onChange: () => void): (() => void) => {
    const m = window.matchMedia(query);
    m.addEventListener("change", onChange);
    return () => m.removeEventListener("change", onChange);
  };
}

/** A media query, live. False where there is no window (a static render). */
export function useMedia(query: string): boolean {
  const subscribe = useMemo(() => subscribeTo(query), [query]);
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  );
}
