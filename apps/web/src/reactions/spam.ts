// The finish spam (PROTOCOL.md §9 render guidance; DESIGN.md D34): on a completed board a tap on a
// reaction sends one sticker, and a press held on it streams frames whose `count` ramps with the
// hold. The wire's limit is frames, not stickers (5 a second), so a long hold reaches nearly 100
// stickers a second while the room's sockets carry five small frames.
//
// Pure ramp, plus a small stream that ticks it. The stream fires its first frame at once, so a tap
// is that frame and nothing more, and stops on any release anywhere: the button it started on may
// be gone by then (a fan closes on its first send), so it listens on the window, not the element.

/** One frame of a hold, just under the 5-a-second limit so timer jitter never trips it. */
export const HOLD_FRAME_MS = 210;

/** The most stickers one frame carries (PROTOCOL.md §9, `REACT_COUNT_MAX`). */
export const HOLD_COUNT_MAX = 20;

/**
 * The count frame `i` of a hold sends, from 0: `min(20, round(1.5^i))`, so 1, 2, 2, 3, 5, 8, 11,
 * 17, then 20 for as long as the hold lasts. Every platform ramps alike (PROTOCOL.md §9).
 */
export function holdCount(frame: number): number {
  return Math.min(HOLD_COUNT_MAX, Math.round(1.5 ** Math.max(0, frame)));
}

/** The clock a stream ticks on: the window's in the app, a fake in tests. */
export interface StreamTimers {
  setInterval(fn: () => void, ms: number): number;
  clearInterval(id: number): void;
}

/** Where a stream hears a release: the window in the app, a fake in tests. */
export interface ReleaseTarget {
  addEventListener(
    type: string,
    fn: (e?: { target?: unknown }) => void,
    capture?: boolean,
  ): void;
  removeEventListener(
    type: string,
    fn: (e?: { target?: unknown }) => void,
    capture?: boolean,
  ): void;
}

const RELEASES = ["pointerup", "pointercancel", "blur"] as const;

/**
 * One held reaction: `fire(count)` on start and then every HOLD_FRAME_MS with the ramp, until a
 * release anywhere or `stop()`. `fire` returns false when nothing went out (the model's own rate
 * cap); the ramp then waits for the next frame that does, so a dropped tick never skips a step.
 */
export class HoldStream {
  private frame = 0;
  private timer: number | null = null;
  // A blur heard in the capture phase may be any element's (a fan's button unmounting takes its
  // focus with it): only the window's own blur, the page losing focus, ends a hold.
  private readonly release = (e?: {
    type?: string;
    target?: unknown;
  }): void => {
    if (e?.type === "blur" && e.target !== this.target) return;
    this.stop();
  };

  constructor(
    private readonly fire: (count: number) => boolean,
    private readonly timers: StreamTimers = window,
    private readonly target: ReleaseTarget | null = typeof window ===
    "undefined"
      ? null
      : window,
  ) {}

  get running(): boolean {
    return this.timer !== null;
  }

  start(): void {
    if (this.timer !== null) return;
    this.frame = 0;
    this.tick();
    this.timer = this.timers.setInterval(() => this.tick(), HOLD_FRAME_MS);
    for (const type of RELEASES)
      this.target?.addEventListener(type, this.release, true);
  }

  stop(): void {
    if (this.timer === null) return;
    this.timers.clearInterval(this.timer);
    this.timer = null;
    for (const type of RELEASES)
      this.target?.removeEventListener(type, this.release, true);
  }

  private tick(): void {
    if (this.fire(holdCount(this.frame))) this.frame += 1;
  }
}
