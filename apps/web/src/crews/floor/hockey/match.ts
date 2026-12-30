// A match (design/crews/AIR-HOCKEY.md): first to five, whoever let the goal in serves, and seven seconds in one half
// give the glass to the other. Nothing is on a clock, and nothing moves until somebody serves. The physics and the
// animals are packages/air-hockey's, in steps of one length, and what is drawn is between two of them. Each half of the
// ice is told nothing of the other but the glass as it crosses the line. The twin of the iPhone's HockeyMatch. Pure.
import {
  Glass,
  Mallet,
  Mind,
  NUMBERS,
  Rink,
  WAYS,
  long,
  minus,
  noKnocks,
  plus,
  reach,
  times,
  xy,
} from "@crossy/air-hockey";
import type { KeptMind, Side, WayName, XY } from "@crossy/air-hockey";
import { clamp } from "../math";

const { match: M } = NUMBERS;

export interface Score {
  readonly mine: number;
  readonly theirs: number;
}
const NONE: Score = { mine: 0, theirs: 0 };

/** `force` is 0 to 1. */
export type MatchTold =
  | { readonly what: "hit"; readonly force: number; readonly side: Side }
  /** -1 the left wall, 1 the right one, 0 an end. */
  | { readonly what: "wall"; readonly force: number; readonly side: number }
  | { readonly what: "post"; readonly force: number }
  /** Into the goal at this end. */
  | { readonly what: "goal"; readonly side: Side }
  /** It has been too long in one half, and goes over. */
  | { readonly what: "over" };

/** What is drawn. The glass is `z` up, which is less than nothing on its way down into a goal. */
export interface Shown {
  readonly glass: XY & { readonly z: number };
  readonly mine: XY;
  readonly theirs: XY;
}

/** All of a match, as it is written down. */
export interface KeptMatch {
  readonly score: Score;
  readonly winner: Side | null;
  readonly glass: {
    readonly at: XY;
    readonly speed: XY;
    readonly goal: Side | null;
  };
  readonly owner: Side;
  readonly time: number;
  readonly hasBegun: boolean;
  readonly mine: { readonly at: XY; readonly was: XY; readonly speed: XY };
  readonly mind: KeptMind;
  readonly isToServe: boolean;
  readonly serves: Side;
  readonly waits: number;
  readonly aim: XY;
  readonly left: number;
  readonly before: XY;
  readonly half: Side;
  readonly since: number;
}

/** A match with whoever it is against, by the title their animal stands for, or null for a mallet by itself. */
export interface Stopped {
  readonly kind: string | null;
  readonly match: Match;
}

export class Match {
  score: Score = NONE;
  /** Whoever has five. The next hit begins again. */
  winner: Side | null = null;
  glass: Glass;
  /** Somebody has hit it since the match began. */
  hasBegun = false;
  shown: Shown;
  isHandDown = true;
  /** Whose half the glass is in. */
  private owner: Side = "near";
  /** Seconds of play so far. */
  private time = 0;
  private mine: Mallet;
  private mind: Mind;
  /** The glass lies there to be served, and has not been. */
  private isToServe = true;
  private serves: Side = "near";
  /** Seconds until the glass is there again. */
  private waits = 0;
  private aim: XY;
  private left = 0;
  private before: XY;
  private half: Side = "near";
  private since = 0;
  /** Seconds with no hand on it. */
  private alone = 0;
  private told: MatchTold[] = [];

  constructor(way: WayName, seed: number) {
    this.mind = new Mind(way, seed);
    this.mine = new Mallet(xy(Rink.middle.x, Rink.bottom - M.near));
    this.glass = new Glass(Rink.serve("near"));
    this.aim = this.mine.at;
    this.before = this.glass.at;
    this.shown = {
      glass: { ...this.glass.at, z: 0 },
      mine: this.mine.at,
      theirs: this.mind.mallet.at,
    };
  }

  get way(): WayName {
    return this.mind.name;
  }
  get isBetween(): boolean {
    return this.waits > 0;
  }
  /** The glass lies still until the reader hits it. */
  get isWaiting(): boolean {
    return this.isToServe && this.waits <= 0 && this.serves === "near";
  }
  /** The glass lies still, or as good as. */
  get isStill(): boolean {
    return this.waits <= 0 && long(this.glass.speed) < 30;
  }
  /** Whether somebody else may have the far end now: between two points, or while the reader is to serve. */
  get canSeat(): boolean {
    return this.isBetween || this.isWaiting;
  }
  /**
   * An animal that plays like this has the far end from here, in a match of its own that the reader serves. False in
   * the middle of a point. The mallet stays where it is.
   */
  seat(way: WayName): boolean {
    if (!this.canSeat) return false;
    const seed = Math.floor(this.time / Rink.step) * 7919 + 17;
    this.mind = new Mind(way, seed, this.mind.mallet.at);
    this.score = NONE;
    this.winner = null;
    this.hasBegun = false;
    this.serves = "near";
    return true;
  }
  /** The page has gone away: nothing moves until there is a hand on it again. */
  stop(): void {
    this.alone = M.rests;
  }

  // Under a hand

  /** The mallet is to be here, and is there at the next step. */
  point(p: XY): void {
    this.aim = Rink.keep(p, "near");
  }
  /** It is put down here, and hits nothing on the way. */
  place(p: XY): void {
    this.point(p);
    this.mine = new Mallet(this.aim);
    this.shown = { ...this.shown, mine: this.aim };
  }
  takeEvents(): readonly MatchTold[] {
    if (this.told.length === 0) return this.told;
    const { told } = this;
    this.told = [];
    return told;
  }
  /** The glass is here and goes like this. */
  start(at: XY, speed: XY): void {
    this.put(new Glass(at, speed), at.y > Rink.middle.y ? "near" : "far");
    this.isToServe = false;
    this.waits = this.since = 0;
    this.hasBegun = true;
    this.shown = { ...this.shown, glass: { ...at, z: 0 } };
  }
  private put(glass: Glass, side: Side): void {
    this.glass = glass;
    this.owner = this.half = side;
    this.before = glass.at;
  }

  // Time

  /** So much time goes by. False when nothing has moved, and there is nothing more to draw. */
  advance(seconds: number): boolean {
    this.alone =
      this.isHandDown || (this.isWaiting && this.alone < M.rests)
        ? 0
        : this.alone + seconds;
    if (this.alone >= M.rests) return false;
    this.left += Math.min(seconds, 0.05);
    const n = Math.floor(this.left / Rink.step + 1e-9);
    this.left -= n * Rink.step;
    const was = this.shown;
    const from = this.mine.at;
    const way = minus(this.aim, from);
    let moves = false;
    for (let i = 1; i <= n; i += 1) {
      this.mine.move(plus(from, way, i / n), Rink.step);
      moves = this.tick() || moves;
    }
    this.show();
    return moves || !same(was, this.shown);
  }

  /** One step. Whether anything goes on by itself. */
  private tick(): boolean {
    const dt = Rink.step;
    const { mind, glass, owner } = this;
    this.time += dt;
    this.before = glass.at;
    mind.ahead = this.score.theirs - this.score.mine;
    if (this.waits > 0) {
      this.waits -= dt;
      mind.wait(dt);
      if (this.waits <= 0) this.serve();
      return true;
    }
    let moves = false;
    if (this.isWaiting) moves = mind.wait(dt);
    else mind.step(glass, dt);
    const knocks = noKnocks();
    glass.step([owner === "near" ? this.mine : mind.mallet], dt, knocks);
    const away = owner === "near" ? -1 : 1;
    // What goes over the line is all the other half is told.
    if (
      glass.goal === null &&
      (glass.at.y - Rink.middle.y) * away > 0 &&
      glass.speed.y * away > 0
    )
      this.owner = owner === "near" ? "far" : "near";
    this.tell(knocks, owner);
    if (glass.goal !== null) return this.into(glass.goal);
    if (this.isWaiting)
      return moves || long(this.mine.speed) > 1 || long(glass.speed) > 0;
    this.timeHalf(dt);
    return true;
  }
  private tell(knocks: ReturnType<typeof noKnocks>, side: Side): void {
    const force = (v: number): number => Math.min(1, v / 1700 / Rink.pace);
    if (knocks.mallet > 0 && this.isToServe) {
      this.isToServe = false;
      this.hasBegun = true;
      this.since = 0;
      if (this.winner !== null) {
        this.winner = null;
        this.score = NONE;
      }
    }
    if (knocks.mallet > 25)
      this.told.push({ what: "hit", force: force(knocks.mallet), side });
    if (knocks.wall > 25)
      this.told.push({
        what: "wall",
        force: force(knocks.wall),
        side: knocks.side,
      });
    if (knocks.post > 25)
      this.told.push({ what: "post", force: force(knocks.post) });
  }
  private into(goal: Side): boolean {
    const { mine, theirs } = this.score;
    this.score =
      goal === "far"
        ? { mine: mine + 1, theirs }
        : { mine, theirs: theirs + 1 };
    this.waits = M.between;
    this.serves = goal;
    this.told.push({ what: "goal", side: goal });
    if (Math.max(this.score.mine, this.score.theirs) >= M.wins) {
      this.winner = goal === "far" ? "near" : "far";
      // The reader hits it when they want another.
      this.serves = "near";
    }
    return true;
  }
  private timeHalf(dt: number): void {
    const now: Side = this.glass.at.y > Rink.middle.y ? "near" : "far";
    if (now !== this.half) [this.half, this.since] = [now, 0];
    this.since += dt;
    if (this.since <= M.tooLong) return;
    this.waits = M.between;
    this.serves = now === "near" ? "far" : "near";
    this.told.push({ what: "over" });
  }
  private serve(): void {
    let at = Rink.serve(this.serves);
    // Never under a mallet that is there already.
    const room = reach + 4;
    for (const mallet of [this.mine, this.mind.mallet])
      if (long(minus(at, mallet.at)) < room)
        at = xy(
          mallet.at.x + (mallet.at.x > Rink.middle.x ? -room - 8 : room + 8),
          at.y,
        );
    this.put(new Glass(at), this.serves);
    this.isToServe = true;
    this.waits = this.since = this.alone = 0;
  }

  private show(): void {
    const mine = this.mine.at;
    const theirs = this.mind.mallet.at;
    if (this.waits > 0) {
      this.shown = { glass: this.between(), mine, theirs };
      return;
    }
    let at = plus(
      this.before,
      minus(this.glass.at, this.before),
      this.left / Rink.step,
    );
    // A mallet is drawn where the hand is, and the glass never in it.
    for (const mallet of [mine, theirs]) {
      const off = minus(at, mallet);
      const far = long(off);
      if (far < reach && far > 0.01) at = plus(mallet, times(off, reach / far));
    }
    this.shown = { glass: { ...at, z: 0 }, mine, theirs };
  }
  /** Down in the middle of the goal, or where it lies, and up again to be served. */
  private between(): Shown["glass"] {
    const gone = M.between - this.waits;
    if (gone >= M.falls) {
      const up = Math.max(0, 1 - this.waits / M.comes);
      return {
        ...Rink.serve(this.serves),
        z: -M.deep * (1 - up * up * (3 - 2 * up)),
      };
    }
    const along = gone / M.falls;
    let { x, y } = this.glass.at;
    const { goal, speed } = this.glass;
    if (goal !== null) {
      const k = Math.min(1, along * 2.5);
      const end = goal === "far" ? Rink.top - M.past : Rink.bottom + M.past;
      y += (end - y) * k;
      const mid = Rink.middle.x;
      x += (clamp(x + speed.x * 0.04, mid - 56, mid + 56) - x) * k;
    }
    return { x, y, z: -M.deep * along * along };
  }

  // Written down

  keep(): KeptMatch {
    const { at, speed, goal } = this.glass;
    const { mine } = this;
    return {
      score: this.score,
      winner: this.winner,
      glass: { at, speed, goal },
      owner: this.owner,
      time: this.time,
      hasBegun: this.hasBegun,
      mine: { at: mine.at, was: mine.was, speed: mine.speed },
      mind: this.mind.keep(),
      isToServe: this.isToServe,
      serves: this.serves,
      waits: this.waits,
      aim: this.aim,
      left: this.left,
      before: this.before,
      half: this.half,
      since: this.since,
    };
  }
  /** What was written down, or null where this build cannot read it. */
  static from(kept: unknown): Match | null {
    if (!isKept(kept)) return null;
    const { glass, mine, mind, ...as } = kept;
    const match = Object.assign(new Match(mind.way, mind.rest), as);
    match.mind = Mind.from(mind);
    match.glass = Object.assign(new Glass(glass.at, glass.speed), {
      goal: glass.goal,
    });
    match.mine = Object.assign(new Mallet(mine.at), mine);
    match.show();
    return match;
  }
}

const same = (a: Shown, b: Shown): boolean =>
  a.glass.x === b.glass.x &&
  a.glass.y === b.glass.y &&
  a.glass.z === b.glass.z &&
  a.mine.x === b.mine.x &&
  a.mine.y === b.mine.y &&
  a.theirs.x === b.theirs.x &&
  a.theirs.y === b.theirs.y;

// Whatever is read back may be another build's, or anybody's.

const NOUGHT = { x: 0, y: 0 };
const SIDES = ["near", "far"];
/** A match with something everywhere, to hold another to. */
const LIKE = {
  ...new Match("steady", 1).keep(),
  winner: "near",
  glass: { at: NOUGHT, speed: NOUGHT, goal: "near" },
  mind: {
    ...new Mind("steady", 1).keep(),
    plan: { bank: 0, off: 0, hard: 0, stays: 0, isHitting: false, time: 0 },
  },
};
const NULL_TOO = ["winner", "goal", "plan"];
function isLike(got: unknown, like: unknown): boolean {
  if (typeof like === "number") return Number.isFinite(got);
  if (typeof like !== "object" || like === null)
    return typeof got === typeof like;
  if (typeof got !== "object" || got === null) return false;
  const all = got as Record<string, unknown>;
  return Object.entries(like).every(([key, one]) =>
    all[key] === null ? NULL_TOO.includes(key) : isLike(all[key], one),
  );
}
function isKept(got: unknown): got is KeptMatch {
  if (!isLike(got, LIKE)) return false;
  const { owner, serves, half, winner, glass, mind } = got as KeptMatch;
  return (
    [owner, serves, half].every((side) => SIDES.includes(side)) &&
    [winner, glass.goal].every(
      (side) => side === null || SIDES.includes(side),
    ) &&
    Object.hasOwn(WAYS, mind.way)
  );
}
