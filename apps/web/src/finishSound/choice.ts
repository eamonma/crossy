// Whether this browser makes a sound when a puzzle is finished. Off until somebody turns it on in Settings, and
// remembered here. A party TV has a switch of its own (party/sound/soundPref.ts) and never reads this one.
import { useSyncExternalStore } from "react";

export const FINISH_SOUND_KEY = "crossy:finish-sound";

const listeners = new Set<() => void>();
/** What was chosen on this page, for a browser that keeps nothing. */
let chosen: boolean | null = null;

export function readFinishSound(): boolean {
  try {
    const kept = window.localStorage.getItem(FINISH_SOUND_KEY);
    if (kept !== null) return kept === "on";
  } catch {
    // Private mode or blocked storage.
  }
  return chosen ?? false;
}

export function keepFinishSound(on: boolean): void {
  chosen = on;
  try {
    window.localStorage.setItem(FINISH_SOUND_KEY, on ? "on" : "off");
  } catch {
    // It holds for as long as the page does.
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  // Settings may be open in another tab than the room.
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

export const useFinishSoundOn = (): boolean =>
  useSyncExternalStore(subscribe, readFinishSound, () => false);
