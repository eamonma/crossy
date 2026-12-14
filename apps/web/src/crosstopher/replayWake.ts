// The finish wake in the endgame's replay. When playback arrives at the finish by playing (the frame
// the last square lands), the same wake as a live finish plays on the replay's board: the black
// square beside that square opens its eyes, looks at it, holds and closes. Only the first time this
// device watches that game through, never on a scrub or a step, never under Reduce Motion, and
// never when the live wake already ran for the game in this session (the room just finished in
// front of you). wakeChooser.ts still picks the block and the look; this decides when.
import { finishWake } from "./wakeChooser";
import type { Wake, WakeBoard } from "./wakeChooser";

/** One frame of the replay, as the endgame's player draws it (endgame/player.ts `Frame`). */
export interface ReplayMoment {
  /** Play is running on its clock: not a drag, a glide, a step or Story. */
  readonly playing: boolean;
  /** At rest on the finish play itself arrived at: the final hold, never one stepped onto. */
  readonly finish: boolean;
  /** Keystrokes landed. */
  readonly pos: number;
}

/**
 * Reads the replay frame by frame for the one edge that counts: play, running short of the
 * finish, lands the last square. A scrub, a step, a pause's glide forward or a key's landing can
 * all reach the finish too, but none of them is play, so none arrives.
 */
export class FinishArrival {
  private short = false;
  constructor(private readonly count: number) {}

  /** True on the frame playback arrives at the finish by playing. */
  see(m: ReplayMoment): boolean {
    const there = this.count > 0 && m.pos >= this.count - 1e-6;
    // A frame can end play and settle at rest in one tick: the final hold is play's own arrival.
    const arrived = this.short && there && (m.playing || m.finish);
    this.short = m.playing && !there;
    return arrived;
  }
}

/** A string store: localStorage or sessionStorage in a browser, a map in tests. Either call may
 * throw (storage can be denied by private modes or policy). */
export interface KeyValue {
  get(key: string): string | null;
  set(key: string, value: string): void;
}

/** The games something has happened for, on this device. */
export interface WakeMemory {
  has(gameId: string): boolean;
  add(gameId: string): void;
}

/**
 * Game ids kept under `prefix` in `store`. The page remembers them too, so where storage is
 * denied every watch is treated as the first, and still only once a page.
 */
export function wakeMemory(store: KeyValue, prefix: string): WakeMemory {
  const page = new Set<string>();
  return {
    has: (gameId) => {
      if (page.has(gameId)) return true;
      try {
        return store.get(prefix + gameId) !== null;
      } catch {
        return false;
      }
    },
    add: (gameId) => {
      page.add(gameId);
      try {
        store.set(prefix + gameId, "1");
      } catch {
        // Denied: the page's own memory stands in.
      }
    },
  };
}

function browserStore(pick: () => Storage): KeyValue {
  return {
    get: (key) => pick().getItem(key),
    set: (key, value) => pick().setItem(key, value),
  };
}

/** The games this device has watched through to the finish, in any session. */
export const replaySeen: WakeMemory = wakeMemory(
  browserStore(() => window.localStorage),
  "crossy:replay-wake:",
);

/** The games the live finish wake ran for in this tab's session. */
export const liveWoke: WakeMemory = wakeMemory(
  browserStore(() => window.sessionStorage),
  "crossy:live-wake:",
);

export interface ReplayWakeInput {
  /** FinishArrival said so on this frame. */
  readonly arrived: boolean;
  readonly reduce: boolean;
  readonly gameId: string;
  /** The last square filled: the log's last keystroke's square. */
  readonly finalCell: number | null;
  readonly board: WakeBoard;
  readonly seen: WakeMemory;
  readonly live: WakeMemory;
}

/**
 * Whether he wakes now, and where. An arrival is the device's watch of that game through to the
 * finish, so it is remembered whether or not he wakes for it; under Reduce Motion it is not spent.
 */
export function replayWake(input: ReplayWakeInput): Wake | null {
  if (!input.arrived || input.reduce) return null;
  const first = !input.seen.has(input.gameId);
  input.seen.add(input.gameId);
  if (!first || input.live.has(input.gameId)) return null;
  return finishWake({
    bloom: true,
    finalCell: input.finalCell,
    reduce: input.reduce,
    board: input.board,
  });
}
