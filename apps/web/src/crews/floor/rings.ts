// The months of a floor. At rest nothing says when a puzzle was solved. Under a slow hand the lights go down on every
// puzzle but those of one month: the one of the puzzle under the crystal, or the one the table's rim stands at. Only
// light tells them apart, and only how much of it there is: no line, and no colour that is not the puzzles' own. The
// twin of the iPhone's FloorRings, with its numbers. Pure.
import { clamp, mix } from "./math";
import { ease } from "./motion";

interface Pair {
  readonly day: number;
  readonly night: number;
}
const at = ({ day, night }: Pair, dark: boolean): number =>
  dark ? night : day;

export const NUMBERS = {
  /** The crystal goes slower than this, in pixels a second, for so many seconds, and its month shows. A hand that has
   * come down and has not moved rests for longer, since it may only be pressing something. */
  slow: 150,
  slowFor: 0.16,
  rest: 0.42,
  /** Faster than this it is thrown, and there is none at once. */
  fast: 620,
  /** The same for the rim, in turns a second. It is turned to look back, so nearly any turning is slow. */
  rimSlow: 1.1,
  rimFast: 2.2,
  /** Seconds another month is under the hand before that one shows, so that none flickers past. */
  changes: 0.1,
  /** Seconds a month stays once the hand has gone. */
  lingers: 0.5,
  /** Seconds the light takes to go down and to come back. Twice as quick for a hand that is about something else. */
  comes: 0.2,
  goes: 0.3,
  /** How much light the other puzzles keep, how much the ground and the table do, and how much more the month has. */
  others: { day: 0.24, night: 0.3 },
  ground: { day: 0.62, night: 0.7 },
  month: { day: 1, night: 1.35 },
  /** The light the month has besides, of no colour and the same at every place: by night the lamp is far from most. */
  even: { day: 0.12, night: 0.3 },
  /** For whoever has never seen a month: how much faster still counts as slow, and how much longer it stays. */
  firstSlow: 1.5,
  firstLingers: 2.5,
} as const;

/** The least of a window's two sides at which a mouse goes faster than a thumb does, and the most by which. */
const WINDOW = 620;
const MOST = 2.4;
/**
 * How much faster a hand goes that is as slow as a thumb on a phone. A finger goes so on any screen. A mouse goes from
 * puzzle to puzzle, and those are larger in a window. Counted on this floor with made-up hands: one that goes over the
 * next of forty puzzles each four tenths of a second has a month for nine tenths of that time on a phone, and in a
 * laptop's window at the phone's 150 pixels a second it has none at all. At this pace it has one for 75 to 93 parts of
 * a hundred in windows from 1024 by 768 to 2560 by 1440, and no hand that throws the glass, or takes it straight to a
 * puzzle far off, has one on the way. The most is still slower than the softest throw, 420 (crystal.ts, `LEAVES`).
 */
export const paceIn = (
  { w, h }: { readonly w: number; readonly h: number },
  pointer: string,
): number =>
  pointer === "mouse" ? clamp(Math.min(w, h) / WINDOW, 1, MOST) : 1;

/** What a hand is at now. */
export type RingHand =
  | { readonly on: "nothing" }
  /** It is for something else, or the crystal is thrown: whatever shows goes at once. */
  | { readonly on: "other" }
  /** On the crystal, over a puzzle of this month, going at so many pixels a second. `isBusy` while an animal gets up on
   * it. */
  | {
      readonly on: "crystal";
      readonly month: number | null;
      readonly speed: number;
      readonly isBusy: boolean;
    }
  /** On the table, which stands at this month, and its rim goes at so many turns a second. */
  | {
      readonly on: "table";
      readonly month: number | null;
      readonly speed: number;
    };

/** The light of a month, for what paints it: what a puzzle has, what one of the month has over that, and what that has
 * besides; and what the ground has, with all that stands there. */
export interface MonthLight {
  readonly others: number;
  readonly more: number;
  readonly even: number;
  readonly ground: number;
}

export class Rings {
  /** Which month each puzzle was solved in, the first of them first. Null while that is not known. */
  months: readonly (number | null)[] = [];
  /** The one that has the light. Null from the moment it begins to go. */
  month: number | null = null;
  /** How far the light is down, 0 to 1. */
  down = 0;
  /** Shown for somebody with no hand on it. */
  asked: number | null = null;

  /** How much each puzzle is of the month, 0 to 1. */
  private share: number[] = [];
  private isSettled = true;
  /** There is more than one to be told apart. */
  private areMany = false;

  /** How long the hand that is there now has been slow, which other month is under it and for how long, how long the
   * month still stays, and how fast the rim goes, evened out: a pointer is not told of at every step. */
  private hasMoved = false;
  private pace = 1;
  private slowly = 0;
  private next: { readonly month: number; since: number } | null = null;
  private stays = 0;
  rim = 0;
  /** It goes at once. */
  private isCut = false;

  /** `isNew` until whoever this is has seen a month come and go. */
  constructor(public isNew: boolean) {}

  set(months: readonly (number | null)[]): void {
    this.months = months;
    this.share = months.map(
      (one, i) => this.share[i] ?? (one === this.month ? 1 : 0),
    );
    this.areMany = new Set(months.filter((one) => one !== null)).size > 1;
    this.isSettled = false;
    if (this.areMany) return;
    this.month = this.asked = this.next = null;
    this.down = 0;
  }
  show(month: number | null): void {
    this.asked = this.areMany ? month : null;
    if (this.asked === null) this.stays = 0;
  }
  /** A hand comes. What it does from here on is its own. */
  handComes(pace = 1): void {
    this.pace = pace;
    this.hasMoved = false;
    this.asked = null;
    this.slowly = this.rim = 0;
  }
  handMoves(): void {
    // It rested before it went, which says nothing of how it goes.
    if (!this.hasMoved && this.month === null) this.slowly = 0;
    this.hasMoved = true;
  }
  turns(radians: number, dt: number): void {
    const speed = Math.abs(radians) / (2 * Math.PI) / dt;
    this.rim = ease(this.rim, speed, 20, dt);
  }

  /** Whether anything of it still moves, or is waited for. */
  step(dt: number, hand: RingHand): boolean {
    if (!this.areMany) return false;
    const N = NUMBERS;
    let waits = false;
    switch (hand.on) {
      case "other":
        this.leave(true);
        break;
      case "nothing":
        this.slowly = 0;
        this.next = null;
        if (this.asked !== null) {
          if (this.month !== this.asked) this.lights(this.asked);
        } else if (this.month !== null) {
          this.stays -= dt;
          waits = this.stays > 0;
          if (!waits) this.leave(false);
        }
        break;
      case "crystal": {
        const slow = N.slow * this.pace * (this.isNew ? N.firstSlow : 1);
        const on = hand.isBusy && this.month === null ? null : hand.month;
        waits = this.follow(on, hand.speed, slow, N.fast * this.pace, dt);
        break;
      }
      case "table":
        waits = this.follow(hand.month, hand.speed, N.rimSlow, N.rimFast, dt);
    }
    return this.fade(dt) || waits;
  }

  /** Under a hand that is on this month. Whether another may still come of it if it only keeps still. */
  private follow(
    on: number | null,
    speed: number,
    slow: number,
    fast: number,
    dt: number,
  ): boolean {
    const N = NUMBERS;
    if (speed > fast) {
      this.leave(true);
      return false;
    }
    this.stays = this.isNew ? N.firstLingers : N.lingers;
    if (this.month === null) {
      this.slowly = speed < slow && on !== null ? this.slowly + dt : 0;
      if (on === null || this.slowly < (this.hasMoved ? N.slowFor : N.rest))
        return this.slowly > 0;
      this.lights(on);
      return false;
    }
    // Between two puzzles it keeps the one it had.
    if (on === null || on === this.month) {
      this.next = null;
      return false;
    }
    if (this.next?.month !== on) this.next = { month: on, since: 0 };
    this.next.since += dt;
    if (this.next.since < N.changes) return true;
    this.lights(on);
    return false;
  }
  private lights(month: number): void {
    this.month = month;
    this.next = null;
    this.isCut = this.isSettled = false;
    if (this.down === 0)
      this.share = this.months.map((one) => (one === month ? 1 : 0));
  }
  private leave(atOnce: boolean): void {
    this.slowly = this.stays = 0;
    this.next = null;
    this.isCut ||= atOnce;
    if (this.month === null) return;
    this.month = null;
    // One that was only beginning has not been seen.
    if (this.down > 0.9) this.isNew = false;
  }
  /** Three times a rate is as good as all the way there, so each of the seconds is three of them. */
  private fade(dt: number): boolean {
    const { comes, goes } = NUMBERS;
    const near = (v: number, to: number, takes: number): number => {
      const next = ease(v, to, 3 / takes, dt);
      return Math.abs(next - to) < 0.004 ? to : next;
    };
    const to = this.month === null ? 0 : 1;
    if (this.down !== to)
      this.down = near(
        ...([this.down, to] as const),
        to === 1 ? comes : goes * (this.isCut ? 0.5 : 1),
      );
    if (this.month !== null && !this.isSettled) {
      this.isSettled = true;
      this.months.forEach((one, i) => {
        const its = one === this.month ? 1 : 0;
        const has = this.share[i]!;
        if (has === its) return;
        this.share[i] = near(has, its, comes);
        if (this.share[i] !== its) this.isSettled = false;
      });
    }
    return this.down !== to || (this.month !== null && !this.isSettled);
  }

  // What is seen of it

  /** How much a puzzle is lit for being of the month, 0 to 1: it shows so much more of its own colour too. */
  own(i: number): number {
    return this.down === 0 ? 0 : this.down * (this.share[i] ?? 0);
  }
  /** Null at rest, when everything has the light it always has. */
  lit(dark: boolean): MonthLight | null {
    if (this.down === 0) return null;
    const N = NUMBERS;
    const others = at(N.others, dark);
    return {
      others: mix(1, others, this.down),
      more: at(N.month, dark) - others,
      even: at(N.even, dark),
      ground: mix(1, at(N.ground, dark), this.down),
    };
  }
  /** How much light a puzzle has, against what it has at rest. */
  light(i: number, dark: boolean): number {
    const lit = this.lit(dark);
    return lit === null ? 1 : lit.others + lit.more * this.own(i);
  }
}
