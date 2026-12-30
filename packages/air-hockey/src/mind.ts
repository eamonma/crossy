// Who plays the far end. It looks 22 times a second, takes a moment to see that a shot has been played, works out where
// the glass will cross by running the same physics on, walls and all, and is less sure the faster that comes. It sees
// nothing that is not on the ice, and it never shakes its aim to let anybody win.
import { Dice } from "./dice";
import { Glass, Mallet, noKnocks } from "./glass";
import { NUMBERS, WAYS } from "./numbers";
import type { Way, WayName } from "./numbers";
import { Rink, reach } from "./rink";
import { long, minus, plus, times, within, xy } from "./xy";
import type { XY } from "./xy";

const { rink: R, glass: G, mind: N } = NUMBERS;

interface Plan {
  readonly bank: number;
  off: number;
  hard: number;
  /** Seconds it stays out there after. */
  stays: number;
  isHitting: boolean;
  time: number;
}

/** All of one that changes, as it is written down. How it plays is a name: the numbers are this build's. */
export interface KeptMind {
  readonly way: WayName;
  readonly rest: number;
  readonly mallet: { readonly at: XY; readonly was: XY; readonly speed: XY };
  readonly ahead: number;
  readonly plan: Plan | null;
  readonly to: XY;
  readonly fast: number;
  readonly speed: XY;
  readonly looksIn: number;
  readonly sawAt: number;
  readonly was: number;
  readonly lean: number;
  readonly leansFor: number;
  readonly turn: number;
  readonly misreads: boolean;
  readonly out: number;
  readonly lies: number;
}

export class Mind {
  readonly mallet: Mallet;
  /** How many goals it is ahead, or behind when less than nothing. It eases a little when well ahead. */
  ahead = 0;
  private readonly way: Way;
  private readonly dice: Dice;
  private plan: Plan | null = null;
  private to: XY;
  private fast = 700;
  private speed = xy(0, 0);
  private looksIn = 0;
  private sawAt = 0;
  private was = 0;
  private lean = 0;
  private leansFor = 0;
  /** The wall it plays off next, when it takes turns. */
  private turn = 1;
  /** It has this shot wrong. */
  private misreads = false;
  private out = 0;
  private lies = 0;

  /** `at` is where the mallet is already, for one that takes another's place. */
  constructor(
    readonly name: WayName,
    seed: number,
    at: XY = xy(Rink.middle.x, Rink.top + NUMBERS.match.far),
  ) {
    this.way = WAYS[name];
    this.dice = new Dice(seed);
    this.mallet = new Mallet(at);
    this.to = this.mallet.at;
    if (this.way.takesTurns) this.turn = seed % 2 === 0 ? 1 : -1;
  }
  keep(): KeptMind {
    const { at, was, speed } = this.mallet;
    return {
      way: this.name,
      rest: this.dice.rest,
      mallet: { at, was, speed },
      ahead: this.ahead,
      plan: this.plan && { ...this.plan },
      to: this.to,
      fast: this.fast,
      speed: this.speed,
      looksIn: this.looksIn,
      sawAt: this.sawAt,
      was: this.was,
      lean: this.lean,
      leansFor: this.leansFor,
      turn: this.turn,
      misreads: this.misreads,
      out: this.out,
      lies: this.lies,
    };
  }
  static from({ way, rest, mallet, plan, ...as }: KeptMind): Mind {
    const mind = new Mind(way, rest, mallet.at);
    Object.assign(mind.mallet, { was: mallet.was, speed: mallet.speed });
    return Object.assign(mind, { ...as, plan: plan && { ...plan } });
  }

  private get home(): number {
    return Rink.top + this.way.home;
  }
  private get isSharp(): boolean {
    return this.ahead <= -N.eases.from;
  }
  /** How often it does the lesser thing now. */
  private slips(): boolean {
    const { from, over, most } = N.eases;
    const eased =
      this.ahead >= from
        ? Math.min(1, (this.ahead - from + 1) / over) * most
        : 0;
    const lesser = this.isSharp ? 0 : this.way.lesser + eased;
    return lesser > 0 && this.dice.next() < lesser;
  }

  step(glass: Glass, dt: number): void {
    const { way, dice } = this;
    this.looksIn -= dt;
    this.sawAt -= dt;
    this.leansFor -= dt;
    this.out -= dt;
    if (this.leansFor <= 0) {
      this.leansFor = dice.within(way.leansFor);
      const side = dice.next() < 0.5 ? -1 : 1;
      this.lean = (way.takesTurns ? this.turn : side) * dice.within(way.leans);
    }
    const toward = -N.toward * Rink.pace;
    if (glass.speed.y < toward && this.was >= toward) {
      this.sawAt =
        dice.within(way.notices) * (this.isSharp ? N.sharp.notices : 1);
      this.misreads = this.slips();
    }
    this.was = glass.speed.y;
    if (this.looksIn <= 0 && this.sawAt <= 0) {
      this.looksIn = N.looks;
      this.look(glass);
    }
    this.go(dt);
  }

  /** Somebody else is to serve. It goes to its place and stands still there. False once it does. */
  wait(dt: number): boolean {
    [this.plan, this.lies, this.out] = [null, 0, 0];
    [this.to, this.fast] = [xy(Rink.middle.x, this.home), N.waits];
    if (long(minus(this.to, this.mallet.at)) >= 0.05) {
      this.go(dt);
      return true;
    }
    this.speed = xy(0, 0);
    Object.assign(this.mallet, { was: this.mallet.at, speed: xy(0, 0) });
    return false;
  }

  private look(glass: Glass): void {
    const { way } = this;
    const { pace, middle } = Rink;
    const { at: p, speed: v } = glass;
    if (glass.goal || v.y > N.away * pace || p.y > middle.y + 10) {
      [this.plan, this.lies] = [null, 0];
      this.fast = way.homeward * pace;
      if (this.out > 0) {
        this.to = this.mallet.at;
        return;
      }
      const along = within(
        (p.x - middle.x) * way.follows.share,
        -way.follows.most,
        way.follows.most,
      );
      this.to = xy(middle.x + along + this.lean, this.home);
    } else if (p.y < this.mallet.at.y - 6) {
      // It has got past: round behind the glass, never through it.
      [this.plan, this.fast] = [null, N.round * pace];
      const room = reach + 10;
      let side = this.mallet.at.x >= p.x ? 1 : -1;
      if (Math.abs(p.x + side * room - middle.x) > R.halfWidth - 36)
        side = -side;
      this.to = xy(p.x + side * room, p.y - 30);
    } else if (
      long(v) > way.savesOver * pace &&
      v.y < -N.toward * pace &&
      this.save(glass)
    ) {
      [this.plan, this.fast] = [null, way.across * pace];
    } else if (p.y - Rink.top > way.reach && this.lies < way.patience) {
      // Further out than it likes to go. It goes along with it in front of its goal.
      [this.plan, this.fast] = [null, way.homeward * pace];
      this.lies += N.looks;
      this.to = xy(
        middle.x + within((p.x - middle.x) * 0.45, -70, 70),
        this.home,
      );
    } else this.strike(glass);
  }

  /** Across to where the glass will cross in front of its goal. False when it would rather go out and hit it. */
  private save(glass: Glass): boolean {
    const [run, knocks] = [new Glass(glass.at, glass.speed), noKnocks()];
    const line = this.home + G.radius;
    for (let k = 0; k < N.runs && run.at.y > line && !run.goal; k++)
      run.step([], 1 / N.runSteps, knocks);
    const isBanked = knocks.wall > 0 && knocks.side !== 0;
    let x = run.at.x;
    if (this.misreads) {
      if (!isBanked) return false;
      // As it would be with no wall there: to the side it set out for.
      x = glass.at.x + glass.speed.x * ((line - glass.at.y) / glass.speed.y);
    }
    const wrong =
      (isBanked ? this.way.wrong.banked : this.way.wrong.straight) *
      (this.isSharp ? N.sharp.wrong : 1);
    const [middle, most] = [Rink.middle.x, Rink.mouth / 2 + 4];
    this.to = xy(
      within(x, middle - most, middle + most) +
        ((this.dice.next() - 0.5) * wrong * long(glass.speed)) /
          1000 /
          Rink.pace +
        this.lean * 0.35,
      this.home - 8,
    );
    return true;
  }

  private strike(glass: Glass): void {
    const plan = this.plan ?? this.make();
    plan.time += N.looks;
    const at = plus(glass.at, glass.speed, N.sees);
    // Off a wall it aims at the goal as that is in the mirror.
    const aim = Rink.middle.x + plan.off;
    const x =
      plan.bank === 0
        ? aim
        : plan.bank > 0
          ? 2 * (2 * R.halfWidth - G.radius) - aim
          : 2 * G.radius - aim;
    const goal = minus(xy(x, Rink.bottom), at);
    const way = times(goal, 1 / Math.max(long(goal), 1e-9));
    const back = Rink.keep(plus(at, way, -(reach + N.draws)), "far");
    if (long(minus(this.mallet.at, back)) < 20 || plan.time > N.slowest)
      plan.isHitting = true;
    if (plan.isHitting) {
      this.to = plus(at, way, N.through);
      [this.fast, this.out] = [plan.hard * Rink.pace, plan.stays];
      if (plan.time > N.gives) {
        [this.plan, this.lies] = [null, 0];
        return;
      }
    } else [this.to, this.fast] = [back, this.way.behind * Rink.pace];
    this.plan = plan;
  }

  private make(): Plan {
    const { way, dice } = this;
    let bank = 0;
    if (way.takesTurns) [bank, this.turn] = [this.turn, -this.turn];
    else {
      const chance = dice.next();
      bank =
        chance < way.banks.left
          ? -1
          : chance < way.banks.left + way.banks.right
            ? 1
            : 0;
    }
    const side = dice.next() < 0.5 ? -1 : 1;
    const off = side * dice.within(way.aims);
    const hard = dice.within(way.hard);
    const plan: Plan = {
      bank,
      off,
      hard,
      stays: way.staysOut,
      isHitting: false,
      time: 0,
    };
    // A soft one up the middle, for want of anything better, and it looks after that a moment too long.
    if (this.slips()) {
      plan.off *= N.soft.aims;
      plan.hard *= N.soft.hard;
      plan.stays += N.soft.stays;
    }
    return plan;
  }

  private go(dt: number): void {
    const way = minus(Rink.keep(this.to, "far"), this.mallet.at);
    const far = long(way);
    const want =
      far > 0.01 ? times(way, Math.min(this.fast, far * 24) / far) : xy(0, 0);
    let push = minus(want, this.speed);
    const most = N.push * Rink.pace * dt;
    if (long(push) > most) push = times(push, most / long(push));
    this.speed = plus(this.speed, push);
    this.mallet.move(
      Rink.keep(plus(this.mallet.at, this.speed, dt), "far"),
      dt,
    );
  }
}
