// The room's lamp: the header mark's gold cell. Crosstopher watches the gold, someone else's move;
// while the room is reconnecting there is no one's move to watch, so the cell goes grey, and it
// relights when the room is back. He stays asleep throughout. Never on a page's first connect: the
// lamp goes out only in a room this page has seen live.
//
// LiveApp feeds the room's sync state; the mark (ui/primitives.tsx, AsleepMark) reads the store.
// Small and dependency free, since the mark is in the main bundle.
import type { SyncState } from "../store/gameStore";

export type Lamp = "lit" | "out";

/** Whether this page has seen the room live, folded over its sync states. */
export function observeLamp(seenLive: boolean, sync: SyncState): boolean {
  return seenLive || sync === "live";
}

/** The lamp for a sync state. A resync over a live socket is catching up, not reconnecting. */
export function lampFor(seenLive: boolean, sync: SyncState): Lamp {
  return seenLive && sync === "reconnecting" ? "out" : "lit";
}

/** A drop shorter than this never reaches the lamp: an edge proxy cycle recovers in about 200 ms
 * (hooks/useDelayedFlag.ts), so the mark never blinks for one. */
export const LAMP_GRACE_MS = 600;

export interface RoomLamp {
  get(): Lamp;
  subscribe(listener: () => void): () => void;
  /** The room's sync state, every time it changes. */
  feed(sync: SyncState): void;
  /** The room is gone (unmounted, or another opened): lit, and the next room starts fresh. */
  leave(): void;
}

export function createRoomLamp(graceMs = LAMP_GRACE_MS): RoomLamp {
  let seen = false;
  let lamp: Lamp = "lit";
  let timer: ReturnType<typeof setTimeout> | undefined;
  const listeners = new Set<() => void>();
  const set = (next: Lamp): void => {
    if (next === lamp) return;
    lamp = next;
    for (const l of listeners) l();
  };
  const clear = (): void => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  };
  return {
    get: () => lamp,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    feed(sync) {
      seen = observeLamp(seen, sync);
      if (lampFor(seen, sync) === "lit") {
        clear();
        set("lit");
        return;
      }
      if (lamp === "out" || timer !== undefined) return;
      timer = setTimeout(() => {
        timer = undefined;
        set("out");
      }, graceMs);
    },
    leave() {
      clear();
      seen = false;
      set("lit");
    },
  };
}

/** The one the header reads. */
export const roomLamp = createRoomLamp();
