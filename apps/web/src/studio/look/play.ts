// The ending's clock: play from one moment to another, stop, go to a moment. Anything can be done at any time, since
// what is drawn is worked out from the moment alone. It is read by whoever draws, and wakes nothing else.
import { createListeners } from "@crossy/studio-desk";
import type { Source } from "../../grid/source";

export interface Playing {
  /** Null while nothing of the ending is on. */
  readonly ms: number | null;
  readonly playing: boolean;
}
export interface Play extends Source<Playing> {
  play(from: number, to: number, onEnd?: () => void): void;
  stop(): void;
  seek(ms: number | null): void;
}

/** A page that was away does not jump. */
const LONGEST_FRAME = 64;

/** `still`: somebody asked for less motion, and has where it was going at once. */
export function createPlay(still: () => boolean): Play {
  const listeners = createListeners();
  let now: Playing = { ms: null, playing: false };
  let frame = 0;
  const set = (next: Playing): void => {
    if (next.ms === now.ms && next.playing === now.playing) return;
    now = next;
    listeners.tell();
  };
  const halt = (): void => cancelAnimationFrame(frame);
  return {
    read: () => now,
    subscribe: listeners.subscribe,
    play(from, to, onEnd) {
      halt();
      if (still() || from >= to) {
        set({ ms: to, playing: false });
        onEnd?.();
        return;
      }
      set({ ms: from, playing: true });
      let last = performance.now();
      const tick = (time: number): void => {
        const ms = Math.min(
          to,
          now.ms! + Math.min(LONGEST_FRAME, Math.max(0, time - last)),
        );
        last = time;
        set({ ms, playing: ms < to });
        if (ms >= to) onEnd?.();
        else frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    },
    stop() {
      halt();
      set({ ...now, playing: false });
    },
    seek(ms) {
      halt();
      set({ ms, playing: false });
    },
  };
}
