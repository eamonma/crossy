// The sounds of an ending on the website. A page is silent until somebody turns them on with the switch beside Skip
// ending, and this device remembers what they chose. While they are off nothing is fetched, made or opened.
//
// A browser lets a page sound only from a press, and some let it begin in no other way. Where the sounds are on, the
// first press in a room opens the speaker and puts it to sleep again, whatever its puzzle ends with, so the page
// tells nothing by it (INV-6). Where it still may not sound, the show is silent and nothing is said of it.
import { useEffect, useState, useSyncExternalStore } from "react";
import type { Player } from "../../../party/sound/player";
import { useEnding } from "../EndingProvider";
import { useShowSound } from "./useShowSound";

export const ENDING_SOUND_KEY = "crossy:ending-sound";
const listeners = new Set<() => void>();
/** What was chosen on this page, for a browser that keeps nothing. */
let chosen: boolean | null = null;

function isOn(): boolean {
  if (chosen !== null) return chosen;
  try {
    return window.localStorage.getItem(ENDING_SOUND_KEY) === "1";
  } catch {
    return false;
  }
}
const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
export const useSoundOn = (): boolean =>
  useSyncExternalStore(subscribe, isOn, () => false);

export function setSoundOn(on: boolean): void {
  chosen = on;
  try {
    window.localStorage.setItem(ENDING_SOUND_KEY, on ? "1" : "0");
  } catch {
    // Private mode or blocked storage.
  }
  if (on) void wake();
  listeners.forEach((listener) => listener());
}

/** One to a page: a browser has only so many. */
let speaker: AudioContext | null = null;
async function wake(): Promise<void> {
  if (typeof AudioContext === "undefined") return;
  if (speaker === null) {
    // A phone keeps what else it plays, and its silent switch is obeyed.
    const session = (navigator as { audioSession?: { type: string } })
      .audioSession;
    if (session !== undefined) session.type = "ambient";
    speaker = new AudioContext({ latencyHint: "interactive" });
  }
  await speaker.resume().catch(() => {});
}
const sleep = (): Promise<void> | undefined =>
  speaker?.suspend().catch(() => {});

/** How long the last chord rings. */
const RINGS_MS = 4500;

/** Mounted once in a room, from its first moment. */
export function useEndingSound(): void {
  const on = useSoundOn();
  const { shows, staged } = useEnding();
  const [player, setPlayer] = useState<Player | null>(null);
  const isPlaying = shows === "playing" && staged !== null;
  const isAwake = on && isPlaying;

  useEffect(() => {
    if (!on) return;
    const onPress = (): void => {
      const opened = speaker === null;
      if (opened || isAwake)
        void wake().then(() => {
          if (opened && !isAwake) void sleep();
        });
    };
    const presses = ["pointerup", "keydown"] as const;
    for (const press of presses)
      window.addEventListener(press, onPress, { capture: true, passive: true });
    return () => {
      for (const press of presses)
        window.removeEventListener(press, onPress, { capture: true });
    };
  }, [on, isAwake]);

  // Awake from when there is a show until it has rung out, and only while the page is seen.
  const isNear = on && staged !== null;
  useEffect(() => {
    if (!isNear) return;
    void wake();
    let gone = false;
    void import("../../../party/sound/player").then(
      ({ Player }) => {
        if (!gone && speaker !== null)
          setPlayer((was) => was ?? new Player(speaker!, {}));
      },
      () => {},
    );
    return () => {
      gone = true;
    };
  }, [isNear]);
  useEffect(() => {
    if (!isAwake) return;
    void wake();
    const onSeen = (): void => void (document.hidden ? sleep() : wake());
    document.addEventListener("visibilitychange", onSeen);
    return () => {
      document.removeEventListener("visibilitychange", onSeen);
    };
  }, [isAwake]);
  useEffect(() => {
    if (!isNear || isPlaying) return;
    const timer = setTimeout(() => void sleep(), RINGS_MS);
    return () => clearTimeout(timer);
  }, [isNear, isPlaying]);

  useEffect(() => {
    player?.setMuted(!on);
  }, [player, on]);
  useShowSound(on ? player : null);
}
