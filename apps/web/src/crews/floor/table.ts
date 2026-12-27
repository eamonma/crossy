// The crew's table as a thing to turn. Turned to the left it takes the floor back, twelve puzzles a turn; it is
// heavy, runs on when let go fast, and then winds itself forward to today. Past today, and before the first
// puzzle, there is nothing, so it leans that far and no more. Pure.
//
// A puzzle is there or it is not. How many are there follows the turn with some give in it, so that a finger
// resting between two never has one come and go.
import { clamp, mix } from "./math";
import { spring } from "./motion";

const TAU = Math.PI * 2;
/** Puzzles in one turn. */
export const PER_TURN = 12;
/** How far of the way to the one before a puzzle goes, and comes back. */
const GOES = 0.65;
const COMES = 0.35;
/** How far it leans where there is nothing more, in radians. */
const LEANS = 0.5;
/** Seconds it waits, once still, before it winds forward. */
const WAITS = 0.7;
/** Seconds it has to be still for what stands on the floor to take that for how things are, and how still. */
const MOMENT = 0.6;
const STILL = 0.03;
/** How it slows by itself: in proportion, and in radians a second each second. */
const DRAGS = 0.9;
const RUBS = 1.6;
/** Showing that it turns: how far back, and the seconds until it is there and until it goes home. */
const NUDGE = 0.45;
const NUDGED = [0.6, 0.95] as const;

/** From nought to one, at rest at both ends. */
const swept = (t: number): number => t * t * t * (10 - 15 * t + 6 * t * t);

export class Table {
  /** Radians from today: less than nothing is back. */
  turn = 0;
  speed = 0;
  /** Whose hand is on it. */
  hand: string | null = null;
  /** How many puzzles are there. */
  there = 0;
  /** Where the hand has taken it, the leaning not counted. */
  private taken = 0;
  private from = 0;
  private rest = 0;
  private wants: number | null = null;
  /** Winding forward: from how far back, how long it takes, and how much of that is over. */
  private sweep: { from: number; takes: number; t: number } | null = null;
  private shows: number | null = null;
  private quietAt = 0;
  private quietFor = MOMENT;

  /** How many puzzles there are. */
  constructor(private count: () => number) {}

  /** The crew has solved another. */
  recount(): void {
    if (this.turn === 0) this.there = this.count();
  }
  private get least(): number {
    return (-this.count() / PER_TURN) * TAU;
  }
  /** It is turned back, or on its way. */
  get away(): boolean {
    return this.there < this.count();
  }
  /** It has not been turned for a moment. */
  get quiet(): boolean {
    return this.quietFor >= MOMENT;
  }
  /** It turns by itself to show that it does. */
  get nudging(): boolean {
    return this.shows !== null;
  }

  /** A hand on it, at this angle from its middle. False when it is in another. */
  take(hand: string, angle: number): boolean {
    if (this.hand !== null && this.hand !== "keys") return false;
    this.hand = hand;
    this.wants = this.sweep = this.shows = null;
    this.from = angle;
    this.taken = this.turn;
    this.speed = 0;
    return true;
  }
  /** `give` is how far a finger may stray that is only resting: it pulls the table as by a string that long. */
  drag(angle: number, give = 0): void {
    const way = angle - this.from;
    // The short way round.
    const far = way - TAU * Math.round(way / TAU);
    if (Math.abs(far) <= give + 1e-9) return;
    const by = far - Math.sign(far) * give;
    this.from += by;
    this.taken += by;
    const [t, least] = [this.taken, this.least];
    const lean = (past: number): number => LEANS * (1 - Math.exp(-past / 0.9));
    this.turn = t > 0 ? lean(t) : t < least ? least - lean(least - t) : t;
    this.follow();
  }
  /** Let go, still turning at `speed` radians a second. */
  letGo(speed: number): void {
    this.hand = null;
    this.wants = this.sweep = null;
    this.rest = 0;
    this.speed = clamp(speed, -26, 26);
  }
  /** Held by the keyboard where `shown` puzzles are, until `letGo`. */
  hold(shown: number): void {
    this.hand = "keys";
    this.speed = 0;
    this.sweep = this.shows = null;
    this.wants = ((shown - this.count()) / PER_TURN) * TAU;
  }
  /** Back a little by itself, so that one puzzle goes, and home again. */
  nudge(): void {
    if (this.hand === null && this.turn === 0) this.shows = 0;
  }

  /** The puzzles go and come one at a time, each some way after the turn has passed it. */
  private follow(): void {
    const all = this.count();
    const at = clamp(all + (this.turn / TAU) * PER_TURN, 0, all);
    while (this.there > 0 && this.there - at >= GOES) this.there -= 1;
    while (this.there < all && this.there + 1 - at <= COMES) this.there += 1;
  }

  /** Whether it still moves, or will. */
  step(dt: number, still: boolean): boolean {
    const moves = this.turns(dt, still);
    this.follow();
    if (Math.abs(this.turn - this.quietAt) > STILL) {
      this.quietAt = this.turn;
      this.quietFor = 0;
    }
    const waits = this.quietFor < MOMENT;
    this.quietFor += dt;
    return moves || waits;
  }
  private turns(dt: number, still: boolean): boolean {
    if (this.wants !== null) {
      const by = this.wants - this.turn;
      this.turn += by * (still ? 1 : 1 - Math.exp(-dt * 7));
      return Math.abs(by) > 0.001;
    }
    if (this.hand !== null) return false;
    if (this.shows !== null) return this.showsItself(dt);
    if (this.turn === 0 && this.speed === 0) return false;
    if (this.speed !== 0 && !still) {
      this.runsOn(dt);
      return true;
    }
    this.speed = 0;
    if (this.turn > 0) {
      this.turn = this.turn < 0.003 ? 0 : this.turn * Math.exp(-dt * 9);
      return true;
    }
    this.rest += dt;
    if (this.rest < WAITS) return true;
    this.sweep ??= {
      from: this.turn,
      takes: clamp(0.8 + 0.3 * Math.sqrt(-this.turn), 0.8, 4),
      t: 0,
    };
    const { sweep } = this;
    sweep.t = Math.min(1, sweep.t + dt / sweep.takes);
    this.turn = sweep.t === 1 ? 0 : sweep.from * (1 - swept(sweep.t));
    if (sweep.t === 1) this.sweep = null;
    return true;
  }
  /** Thrown, it slows evenly until it stops. At either end there is something to run into. */
  private runsOn(dt: number): void {
    const way = Math.sign(this.speed);
    const slower = Math.abs(this.speed) * (1 - DRAGS * dt) - RUBS * dt;
    this.speed = way * Math.max(0, slower);
    this.turn += this.speed * dt;
    if (this.turn > 0) {
      this.speed *= Math.exp(-dt * 14);
      if (this.speed < 0.6) this.speed = 0;
    }
    if (this.turn < this.least) {
      this.turn = this.least;
      this.speed = 0;
    }
    this.rest = 0;
  }
  private showsItself(dt: number): boolean {
    const was = this.shows!;
    this.shows = was + dt;
    const [there, back] = NUDGED;
    if (was < back) {
      this.turn = mix(0, -NUDGE, swept(Math.min(1, this.shows / there)));
      return true;
    }
    [this.turn, this.speed] = spring(this.turn, this.speed, 0, 1.1, 0.6, dt);
    if (Math.abs(this.turn) + Math.abs(this.speed) > 0.004) return true;
    this.turn = this.speed = 0;
    this.shows = null;
    return true;
  }
}
