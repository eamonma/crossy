// Live prefers-reduced-motion: re-renders when the person flips the OS setting, so the route
// diagram drops its playback and Replay without a reload. False wherever there is no window.
import { useSyncExternalStore } from "react";

const QUERY = "(prefers-reduced-motion: reduce)";

function media(): MediaQueryList | null {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function")
    return null;
  return window.matchMedia(QUERY);
}

function subscribe(cb: () => void): () => void {
  const m = media();
  if (m === null) return () => {};
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
}

export function useReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => media()?.matches ?? false,
    () => false,
  );
}
