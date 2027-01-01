// The sounds of a show on the website. A page is silent until somebody turns them on with the switch beside Skip
// ending, and this device remembers what they chose. It is not the finish's switch, which is in Settings
// (finishSound/), but both sound through the page's one speaker. While this one is off nothing is fetched, made or
// opened for it. With a TV in the room every other screen is quiet, and has no switch.
//
// A browser lets a page sound only from a press, and some let it begin in no other way. Where the sounds are on, the
// first press in a room opens the speaker and puts it to sleep again, whatever its puzzle ends with, so the page
// tells nothing by it (INV-6). Where it still may not sound, the show is silent and nothing is said of it.
import { useEffect, useState, useSyncExternalStore } from "react";
import { holdSpeaker, readySpeaker } from "../../../finishSound/speaker";
import type { Player } from "../../../party/sound/player";
import { useEnding } from "../EndingProvider";
import { useShowSound } from "./useShowSound";

export const ENDING_SOUND_KEY = "crossy:ending-sound";
const listeners = new Set<() => void>();
const tell = (): void => listeners.forEach((listener) => listener());
/** What was chosen on this page, for a browser that keeps nothing. */
let chosen: boolean | null = null;
/** A TV in the room plays them for everybody. */
let isTvs = false;

function isOn(): boolean {
  if (chosen !== null) return chosen;
  try {
    return window.localStorage.getItem(ENDING_SOUND_KEY) === "1";
  } catch {
    return false;
  }
}
export function setSoundOn(on: boolean): void {
  chosen = on;
  try {
    window.localStorage.setItem(ENDING_SOUND_KEY, on ? "1" : "0");
  } catch {
    // Private mode or blocked storage.
  }
  // While the press lasts: it may be the only time that the browser allows it.
  if (on) void readySpeaker(false);
  tell();
}

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const use = <T>(read: () => T, server: T): T =>
  useSyncExternalStore(subscribe, read, () => server);
/** How the switch stands, or null where there is none. */
export const useSoundSwitch = (): boolean | null =>
  use(() => (isTvs ? null : isOn()), null);

/** How long the last chord rings. */
const RINGS_MS = 4500;

/** Mounted once in a room, from its first moment. */
export function useEndingSound(tvInRoom: boolean): void {
  const on = use(isOn, false) && !tvInRoom;
  const { shows, staged } = useEnding();
  const isPlaying = shows === "playing" && staged !== null && !staged.held;
  const [player, setPlayer] = useState<Player | null>(null);

  useEffect(() => {
    isTvs = tvInRoom;
    tell();
    return () => {
      isTvs = false;
    };
  }, [tvInRoom]);

  useEffect(() => {
    if (!on) return;
    let isReady = false;
    const onPress = (): void => {
      if (isReady) return;
      void readySpeaker(false).then((allowed) => (isReady ||= allowed));
    };
    const presses = ["pointerup", "keydown"] as const;
    for (const press of presses)
      window.addEventListener(press, onPress, { capture: true, passive: true });
    return () => {
      for (const press of presses)
        window.removeEventListener(press, onPress, { capture: true });
    };
  }, [on]);

  // Awake from when there is a show until it has rung out, and only while the page is seen.
  const [hasRung, setHasRung] = useState(false);
  useEffect(() => {
    if (isPlaying) return setHasRung(false);
    if (staged === null) return;
    const timer = setTimeout(() => setHasRung(true), RINGS_MS);
    return () => clearTimeout(timer);
  }, [isPlaying, staged]);
  const isAwake = on && staged !== null && !hasRung;
  useEffect(() => {
    if (!isAwake) return;
    let held = document.hidden ? null : holdSpeaker();
    let made: Player | null = null;
    let gone = false;
    void import("../../../party/sound/player").then(
      ({ Player }) => {
        if (gone || held === null) return;
        made = new Player(held.ctx, {});
        setPlayer(made);
      },
      () => {},
    );
    const onSeen = (): void => {
      if (document.hidden) {
        made?.cut();
        held?.letGo();
        held = null;
      } else held ??= holdSpeaker();
    };
    document.addEventListener("visibilitychange", onSeen);
    return () => {
      gone = true;
      document.removeEventListener("visibilitychange", onSeen);
      made?.setMuted(true);
      held?.letGo();
      setPlayer(null);
    };
  }, [isAwake]);
  useShowSound(player);
}
