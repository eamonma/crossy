// The header's join blink: when another person joins the room, the header mark opens his eyes,
// blinks once and closes again, about a second (the owner's ruling of 2026-12-14; brand.md, "a
// blink on a real event"). This decides when; MarkEyes.tsx draws it, loaded only on the first one.
//
// A join is a presence notice (GameStore.subscribePresence), never a snapshot's roster, so the
// roster you arrive to and the one your own reconnect brings back blink nothing. Not you, not a
// friend's reconnect (a drop shorter than RECONNECT_MS), and joins close together make one blink.
// Nothing under Reduce Motion or in a hidden tab. Small and dependency free: the mark is in the
// main bundle.
import type { PresenceNotice } from "../store/gameStore";

/** A friend back within this long of their drop is reconnecting, not arriving. */
export const RECONNECT_MS = 30_000;
/** A join this close after the last one folds into its blink. */
export const COALESCE_MS = 2_500;
/** The whole beat: his eyes open, blink once and close (markBeat.ts). */
export const JOIN_BEAT_MS = 1_000;

export interface JoinContext {
  /** You: your own notice is never a join. */
  readonly self: string | null;
  /** Now, in ms on any steady clock. */
  readonly at: number;
  /** Reduce Motion, or a hidden tab: nobody to blink for. */
  readonly quiet: boolean;
}

/** Reads a room's presence notices, in order, for the joins that blink the mark. */
export class JoinWatch {
  private readonly dropped = new Map<string, number>();
  private lastJoin: number | null = null;

  /** True when this notice blinks the mark now. */
  see(p: PresenceNotice, c: JoinContext): boolean {
    if (p.userId === c.self) return false;
    if (p.kind === "disconnected") {
      this.dropped.set(p.userId, c.at);
      return false;
    }
    const drop = this.dropped.get(p.userId);
    this.dropped.delete(p.userId);
    if (drop !== undefined && c.at - drop < RECONNECT_MS) return false;
    const near = this.lastJoin !== null && c.at - this.lastJoin < COALESCE_MS;
    this.lastJoin = c.at;
    return !near && !c.quiet;
  }
}

/** The beat every header mark plays: a count of blinks, read with useSyncExternalStore. */
export interface HeaderBlink {
  get(): number;
  /** The last beat a finish cut short (0 for none): a mark stops playing it. */
  cutBeat(): number;
  subscribe(listener: () => void): () => void;
  fire(): void;
  /** A finish wake arrived: the beat playing now ends here (spotlight.ts). */
  cut(): void;
}

export function createHeaderBlink(): HeaderBlink {
  let beat = 0;
  let cutAt = 0;
  const listeners = new Set<() => void>();
  const notify = (): void => {
    for (const l of listeners) l();
  };
  return {
    get: () => beat,
    cutBeat: () => cutAt,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    fire() {
      beat += 1;
      notify();
    },
    cut() {
      cutAt = beat;
      notify();
    },
  };
}

/** The one the header reads. */
export const headerBlink = createHeaderBlink();
