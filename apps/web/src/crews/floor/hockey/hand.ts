// Whose the reader's mallet is. A finger has it while it is down, as on a phone, and it is 46 points ahead of that. A
// mouse has it from its first move until the rink goes down, with no button to hold: a match is minutes long, and a
// trackpad that is held down can neither be lifted and set down again nor hit with. Pure.
import { NUMBERS } from "@crossy/air-hockey";

export type PointerKind = "mouse" | "pen" | "touch";

/** A finger would be over its mallet. A mouse and a pen hide nothing. */
export const aheadOf = (kind: PointerKind): number =>
  kind === "touch" ? NUMBERS.door.ahead : 0;

/** Seconds after its last move that a mouse is still somebody's. A hand on one is never quite still. */
const LIES = 0.5;

/** Where the mallet is to be, on the screen. `isFirst`: it is put down there, and hits nothing on the way. */
export interface Aim {
  readonly x: number;
  readonly y: number;
  readonly isFirst: boolean;
}

export class Hand {
  /** Fingers that are down, the one that has the mallet first. */
  private readonly down = new Set<number>();
  private has: number | null = null;
  /** When the mouse last moved over the page, or null while it is not there. */
  private moved: number | null = null;

  /** Whether there is a hand on it at all, at so many seconds. */
  isThere(now: number): boolean {
    return (
      this.down.size > 0 || (this.moved !== null && now - this.moved < LIES)
    );
  }
  /** A pointer that is down already has it from here. */
  holds(id: number, kind: PointerKind): void {
    if (kind === "mouse") return;
    this.down.add(id);
    this.has = id;
  }
  /** A finger is down on something else, and is a hand all the same. */
  rests(id: number): void {
    this.down.add(id);
  }
  /** Nobody has anything. */
  letGo(): void {
    this.down.clear();
    this.has = this.moved = null;
  }
  /** The mouse has left the window. */
  leaves(): void {
    this.moved = null;
  }

  /** What each of these gives back is where the mallet is to be, or null for a finger that has nothing. */
  comes(
    id: number,
    kind: PointerKind,
    x: number,
    y: number,
    now: number,
  ): Aim | null {
    if (kind === "mouse") return this.moves(id, kind, x, y, now);
    this.down.add(id);
    if (this.has !== null) return null;
    this.has = id;
    return { x, y: y - aheadOf(kind), isFirst: true };
  }
  moves(
    id: number,
    kind: PointerKind,
    x: number,
    y: number,
    now: number,
  ): Aim | null {
    if (kind === "mouse") {
      const isFirst = this.moved === null;
      this.moved = now;
      return { x, y, isFirst };
    }
    if (this.has !== id) return null;
    return { x, y: y - aheadOf(kind), isFirst: false };
  }
  goes(id: number, kind: PointerKind): void {
    if (kind === "mouse") return;
    this.down.delete(id);
    if (this.has === id) this.has = null;
  }
}
