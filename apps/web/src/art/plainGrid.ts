// Plain grid: this person's own screen draws no picture on any puzzle's board. Kept on this browser and
// sent to nobody. Storage that fails costs only the keeping (as useNavPrefs).
import { useSyncExternalStore } from "react";

export const PLAIN_GRID_KEY = "crossy:plain-grid";
const listeners = new Set<() => void>();
/** What was chosen on this page, for a browser that keeps nothing. */
let chosen: boolean | null = null;

function read(): boolean {
  if (chosen !== null) return chosen;
  try {
    return window.localStorage.getItem(PLAIN_GRID_KEY) === "1";
  } catch {
    return false;
  }
}

export function setPlainGrid(on: boolean): void {
  chosen = on;
  try {
    window.localStorage.setItem(PLAIN_GRID_KEY, on ? "1" : "0");
  } catch {
    // Private mode or blocked storage.
  }
  listeners.forEach((listener) => listener());
}

/** Another tab chose. */
const onStorage = (event: StorageEvent): void => {
  if (event.key !== PLAIN_GRID_KEY && event.key !== null) return;
  chosen = null;
  listeners.forEach((listener) => listener());
};
function subscribe(listener: () => void): () => void {
  if (listeners.size === 0) window.addEventListener("storage", onStorage);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener("storage", onStorage);
  };
}

export const usePlainGrid = (): boolean =>
  useSyncExternalStore(subscribe, read, () => false);
