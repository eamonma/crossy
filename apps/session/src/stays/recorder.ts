// When people were in a room (DESIGN.md §9, D41): one stay for each time somebody was there, from their
// first socket in to their last one out. The actor holds one recorder, tells it who came, who was heard
// from and who went, and writes what it says is waiting. Pure: times arrive as data (epoch ms), no clock,
// no IO.
//
// One rule decides the rest: a stay never reads as longer than what was seen. So it ends at the last
// moment its person was heard from, not when the server noticed that they were gone, which is up to 45
// seconds later. Two stays with a gap between them are never joined here. And a stay the server never
// got to end says when its person was last seen.

import { REACTION_WINDOW_MS } from "../reactions/recorder";

/** How often a stay that goes on says again when its person was last seen: what a crash can lose. */
export const STAY_SEEN_EVERY_MS = 60_000;

/** The most stays kept of one person in one actor's life, so opening a socket over and over fills nothing. */
export const STAYS_PER_PERSON = 300;

/** The most ended stays held in memory while the database takes none. Past it the oldest is let go. */
export const STAYS_WAITING_MAX = 500;

/** One stay as it is written. Epoch milliseconds. */
export interface Stay {
  readonly userId: string;
  readonly cameAt: number;
  /** The last moment the person was heard from, as far as has been written. */
  readonly seenAt: number;
  /** When they went, or null while they are there. */
  readonly wentAt: number | null;
  /**
   * How far their clock was from UTC as they came, in minutes, ahead positive (PROTOCOL.md §2), from the
   * device they came in on. Null when it did not say.
   */
  readonly utcOffsetMinutes: number | null;
}

interface Kept {
  readonly userId: string;
  readonly cameAt: number;
  readonly utcOffsetMinutes: number | null;
  seenAt: number;
  gone: boolean;
  /** `seenAt` as last written; null before the first write. */
  writtenSeenAt: number | null;
}

/**
 * When a room's stays stop being kept: the limit reactions have (PROTOCOL.md §9). Never while the puzzle
 * is being solved, ten minutes after the finish, and at once in an abandoned game.
 */
export function stayWindowEnds(
  status: "ongoing" | "completed" | "abandoned",
  completedAtMs: number | null,
): number {
  if (status === "ongoing") return Infinity;
  if (status === "completed" && completedAtMs !== null) {
    return completedAtMs + REACTION_WINDOW_MS;
  }
  return -Infinity;
}

export class StayRecorder {
  /** The stay each person in the room is on. */
  private readonly here = new Map<string, Kept>();
  /** Ended and not yet written as ended, oldest first. */
  private ended: Kept[] = [];
  /** How many stays each person has had, and when the last one began. */
  private readonly had = new Map<string, { n: number; cameAt: number }>();

  /** `until` is `stayWindowEnds`. */
  constructor(private until: number) {}

  /** Whether anything is open or waiting to be written. */
  get busy(): boolean {
    return this.here.size > 0 || this.ended.length > 0;
  }

  /** Somebody's first socket opened, on a device whose clock is this far from UTC. */
  come(
    userId: string,
    at: number,
    utcOffsetMinutes: number | null = null,
  ): void {
    if (at >= this.until || this.here.has(userId)) return;
    const had = this.had.get(userId) ?? { n: 0, cameAt: -Infinity };
    if (had.n >= STAYS_PER_PERSON) return;
    // A stay is known by its person and when it began, so no two of one person begin together.
    const cameAt = Math.max(at, had.cameAt + 1);
    this.had.set(userId, { n: had.n + 1, cameAt });
    this.here.set(userId, {
      userId,
      cameAt,
      utcOffsetMinutes,
      seenAt: cameAt,
      gone: false,
      writtenSeenAt: null,
    });
  }

  /** A frame arrived on one of their sockets. */
  heard(userId: string, at: number): void {
    const stay = this.here.get(userId);
    if (stay === undefined) return;
    stay.seenAt = Math.max(stay.seenAt, Math.min(at, this.until));
  }

  /** Their last socket closed. */
  go(userId: string): void {
    const stay = this.here.get(userId);
    if (stay === undefined) return;
    this.here.delete(userId);
    stay.gone = true;
    this.ended.push(stay);
    if (this.ended.length > STAYS_WAITING_MAX) this.ended.shift();
  }

  /** The game finished or was abandoned: nothing after `until` is kept. It only ever moves earlier. */
  closesAt(until: number): void {
    this.until = Math.min(this.until, until);
  }

  /** End every stay once the window is over. */
  endIfOver(now: number): void {
    if (now < this.until) return;
    for (const userId of [...this.here.keys()]) this.go(userId);
  }

  /** The server is stopping: end every stay where it was last heard, and open no more. */
  shut(): void {
    this.closesAt(-Infinity);
    this.endIfOver(Infinity);
  }

  /**
   * What is to be written: every stay not written before, every one that has ended, and every one whose
   * person was last seen a minute or more after it says. Call `wrote` once it has been. A batch whose
   * write failed is simply not marked, so the next one has the same stays as they are by then.
   */
  waiting(): { readonly stays: readonly Stay[]; readonly wrote: () => void } {
    const kept = [...this.ended, ...this.here.values()].filter(
      (s) =>
        s.gone ||
        s.writtenSeenAt === null ||
        s.seenAt - s.writtenSeenAt >= STAY_SEEN_EVERY_MS,
    );
    const stays = kept.map((s) => ({
      userId: s.userId,
      cameAt: s.cameAt,
      seenAt: s.seenAt,
      wentAt: s.gone ? s.seenAt : null,
      utcOffsetMinutes: s.utcOffsetMinutes,
    }));
    return {
      stays,
      wrote: () => {
        const ended = new Set<Kept>();
        stays.forEach((written, i) => {
          kept[i]!.writtenSeenAt = written.seenAt;
          if (written.wentAt !== null) ended.add(kept[i]!);
        });
        this.ended = this.ended.filter((s) => !ended.has(s));
      },
    };
  }
}
