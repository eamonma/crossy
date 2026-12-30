// A crew's puzzles as heavy slabs of glazed clay. One tips when something lands on it and its neighbours
// rock; it can be taken up, played square by square and set down again (home.ts), where it lands once, softly.
// Nothing here waits for anything to finish, and no slab ever leaves its place. No canvas and no clock: a page
// steps it. Pure.
import type { CrewStone, CrewTile } from "@crossy/protocol";
import { Ground, awayFrom, grainOf, lotOf } from "./ground";
import { Herd } from "./herd";
import type { HerdTold, SpotOf } from "./herd";
import { Home, SOFTLY } from "./home";
import type { FromHand } from "./home";
import { clamp } from "./math";
import { ease, spring } from "./motion";
import { Table } from "./table";
import type { Slab, Under } from "./things";

/** Seconds it goes on after the last thing stops, so the last frame drawn is the one at rest. */
const LINGER = 0.05;
/** Seconds a puzzle takes to go when the table is turned back past it, and to come again. */
const GOES_IN = 0.25;
/** Held level, with its front to the reader and nothing pressing it. */
const FLAT = { turn: 0, turnV: 0, tip: 0, tipV: 0, effort: 0 };
/** How far off a slab's edge its neighbours are, in places. */
const NEXT_TO = 0.2;

/** What is heard and said. `force` is 0 to 1. */
export type Told =
  | {
      readonly what: "press" | "rock" | "land";
      readonly slab: Slab;
      readonly force: number;
    }
  | { readonly what: "lift"; readonly slab: Slab }
  /** The table has gone past a puzzle: how many are shown now. */
  | { readonly what: "night"; readonly shown: number }
  | HerdTold;

/** The same small number between -0.5 and 0.5 for one puzzle, always. */
const lot = (number: number, k: number): number => {
  const v = Math.sin(number * 12.9898 + k * 78.233) * 43758.5453;
  return v - Math.floor(v) - 0.5;
};

export class World implements Under {
  /** The far ones first. */
  slabs: Slab[] = [];
  /** The one that is up, or null. */
  up: Slab | null = null;
  /** The one on its way back to its place, and how it goes, or null. */
  falling: { readonly slab: Slab; readonly home: Home } | null = null;
  /** The last one solved. */
  newest: Slab | null = null;
  /** One whose colour stays up for as long as this says so. */
  kept: Slab | null = null;
  /** Less motion was asked for. */
  still = false;
  /** Something large is up over the floor, so that nothing may be. */
  covered = false;
  /** How much of its colour a slab shows when nothing is on it. */
  atRest = 1;
  grain = 1;
  readonly table: Table;
  readonly herd: Herd;
  /** Pixels a place, now. An animal is never too small to be made out. */
  scale = 100;
  private count = 0;
  private nights = 0;
  private byNumber = new Map<number, Slab>();
  private ground = new Ground<Slab>([]);
  private awake = LINGER;

  constructor(
    private readonly tell: (told: Told) => void = () => undefined,
    /** Where a puzzle's animal stands on it. With none given there are no animals. */
    spotOf: SpotOf = () => null,
  ) {
    this.table = new Table(() => this.count);
    this.herd = new Herd(this, spotOf, tell);
  }

  /**
   * What is laid now: every stone, and the puzzles whose pages have come. A stone that is new to a floor
   * already on screen comes down into its place. Everything else stays exactly as it stands, and a slab
   * that waited for its puzzle only takes its colours.
   */
  lay(stones: readonly CrewStone[], tiles: readonly CrewTile[]): void {
    const first = this.slabs.length === 0;
    const has = new Map(tiles.map((tile) => [tile.number, tile]));
    const was = this.byNumber;
    this.byNumber = new Map();
    for (const stone of stones) {
      let slab = was.get(stone.number);
      if (slab === undefined) {
        slab = newSlab(stone.number, lotOf(stone));
        // Under the table it comes as one does that was turned back past.
        if (!first && this.covered) slab.here = 0;
        else if (!first && !this.still)
          Object.assign(slab, { z: 1.1, falls: true });
      }
      slab.tile = has.get(stone.number) ?? slab.tile;
      this.byNumber.set(stone.number, slab);
    }
    this.slabs = [...this.byNumber.values()].sort(
      (a, b) => a.y - b.y || a.x - b.x,
    );
    this.ground = new Ground(this.slabs);
    this.grain = grainOf(stones);
    this.count = Math.max(0, ...this.byNumber.keys());
    this.table.recount();
    this.nights = this.table.there;
    this.newest = this.byNumber.get(this.count) ?? null;
    this.herd.gather(this.slabs);
    this.wake();
  }

  of(number: number): Slab | null {
    return this.byNumber.get(number) ?? null;
  }
  /** The slab at a point, unless the table is turned back to before it. */
  slabAt(x: number, y: number): Slab | null {
    const slab = this.ground.at(x, y);
    return slab === null || (slab.here < 0.5 && !slab.held) ? null : slab;
  }
  /** The slab at a point or the one nearest that. `wants` says which will do. */
  nearest(
    x: number,
    y: number,
    wants: (slab: Slab) => boolean = () => true,
  ): Slab | null {
    let best: Slab | null = null;
    let least = Infinity;
    for (const slab of this.slabs) {
      if (slab.here < 0.5 || !wants(slab)) continue;
      const far = awayFrom(slab, x, y);
      if (far < least) [best, least] = [slab, far];
    }
    return best;
  }
  beside(slab: Slab): Slab | null {
    return this.nearest(slab.x, slab.y, (one) => one !== slab && !one.held);
  }

  wake(): void {
    this.awake = LINGER;
  }

  /** Take a slab up off the floor. One on its way back to that turns round where it is. */
  take(slab: Slab): void {
    if (this.up === slab) return;
    this.setDown();
    if (this.falling?.slab === slab) this.falling = null;
    // There is one hand: whatever else was on its way is in its place.
    else this.lies();
    this.up = slab;
    slab.held = true;
    slab.player = null;
    slab.to = 1;
    this.tell({ what: "lift", slab });
    this.wake();
  }
  /** Back to its place. `turned` is how the hand has it, for whoever has it turned. */
  setDown(turned: Omit<FromHand, "up" | "upV" | "at" | "settle"> = FLAT): void {
    if (this.up === null) return;
    const slab = this.up;
    this.up = null;
    this.letPlay(slab);
    slab.held = false;
    const { up, upV, at, settle } = slab;
    this.falling = {
      slab,
      home: new Home({ ...turned, up, upV, at, settle }),
    };
    this.wake();
  }
  /** Whatever is up, or on its way down, is in its place at once. */
  putDown(): void {
    this.setDown();
    this.lies();
  }
  /** What was on its way to its place is there. */
  private lies(): void {
    if (this.falling === null) return;
    const { slab, home } = this.falling;
    this.falling = null;
    slab.up = slab.upV = 0;
    slab.at = slab.settle = 1;
    if (!home.touched) this.tell({ what: "land", slab, force: SOFTLY });
  }

  /** Show a slab's puzzle as far as `to`. */
  play(slab: Slab, player: string, to: number): void {
    slab.player = player;
    slab.to = clamp(to, 0, 1);
    this.wake();
  }
  /** Nobody plays it now: the rest of the squares come in by themselves. */
  letPlay(slab: Slab): void {
    slab.player = null;
    slab.to = 1;
    this.wake();
  }

  /** Bring a slab's colour up. */
  light(slab: Slab, wakes = true): void {
    lit(slab);
    if (wakes) this.wake();
  }

  /** Something lands on a slab here: it tips that way, and its neighbours rock. */
  strike(slab: Slab, x: number, y: number, force: number): void {
    this.light(slab);
    const k = this.still ? 0.2 : 1;
    slab.tiltVX += clamp(slab.y - y, -0.5, 0.5) * 7 * force * k;
    slab.tiltVY -= clamp(slab.x - x, -0.5, 0.5) * 7 * force * k;
    slab.zv -= 0.5 * force * k;
    this.tell({ what: "press", slab, force });
    this.rockRound(slab, 0.45 * force);
    this.wake();
  }
  /** Those next to it are knocked from its side, so that edge of each dips. */
  private rockRound(slab: Slab, force: number): void {
    const k = 1.4 * force * (this.still ? 0.2 : 1);
    const far = NEXT_TO + Math.hypot(slab.w, slab.h) / 2;
    for (const next of this.slabs) {
      const [dx, dy] = [next.x - slab.x, next.y - slab.y];
      if (
        next === slab ||
        next.held ||
        next.here < 0.5 ||
        awayFrom(next, slab.x, slab.y) > far
      )
        continue;
      const away = Math.hypot(dx, dy);
      next.tiltVX += (dy / away) * k;
      next.tiltVY -= (dx / away) * k;
    }
  }

  // Time

  /** Step by `dt` seconds. False once nothing moves, and then there is nothing to draw. */
  step(dt: number): boolean {
    const n = Math.max(1, Math.ceil(dt * 120));
    for (let i = 0; i < n; i += 1) this.tick(dt / n);
    return this.awake > 0;
  }

  private tick(dt: number): void {
    let busy = this.table.step(dt, this.still);
    this.counts();
    for (const slab of this.slabs) slab.wantsOnly = false;
    busy = this.herd.step(dt, this.scale) || busy;
    for (const slab of this.slabs) busy = this.settle(slab, dt) || busy;
    this.awake = busy ? LINGER : Math.max(0, this.awake - dt);
  }

  /** One word for each puzzle that has gone or come, whoever turned the table and however fast. */
  private counts(): void {
    const { there } = this.table;
    while (this.nights !== there) {
      this.nights += Math.sign(there - this.nights);
      this.tell({ what: "night", shown: this.nights });
    }
  }

  /** One slab, on its way to rest. Whether it is still on it. */
  private settle(slab: Slab, dt: number): boolean {
    let busy = this.rocks(slab, dt);
    busy = this.carries(slab, dt) || busy;
    busy = this.plays(slab, dt) || busy;
    return this.colours(slab, dt) || busy;
  }

  private rocks(slab: Slab, dt: number): boolean {
    const quiet =
      slab.tiltX === 0 &&
      slab.tiltY === 0 &&
      slab.tiltVX === 0 &&
      slab.tiltVY === 0 &&
      slab.z === 0 &&
      slab.zv === 0;
    if (quiet) return false;
    const damp = this.still ? 1 : 0.2;
    const before = Math.hypot(slab.tiltX, slab.tiltY);
    [slab.tiltX, slab.tiltVX] = spring(
      slab.tiltX,
      slab.tiltVX,
      0,
      2.7,
      damp,
      dt,
    );
    [slab.tiltY, slab.tiltVY] = spring(
      slab.tiltY,
      slab.tiltVY,
      0,
      2.7,
      damp,
      dt,
    );
    if (slab.falls && this.covered) {
      // The table is coming up over it, so it does the rest from below.
      slab.here = clamp(1 - slab.z / 1.1, 0, 1);
      Object.assign(slab, { falls: false, z: 0, zv: 0 });
    }
    if (slab.falls) {
      slab.zv -= 16 * dt;
      slab.z += slab.zv * dt;
      if (slab.z <= 0) {
        slab.falls = false;
        this.lands(slab, clamp(-slab.zv / 7, 0, 1));
        slab.z = slab.zv = 0;
      }
      return true;
    }
    [slab.z, slab.zv] = spring(slab.z, slab.zv, 0, 6, 0.8, dt);
    const tilt = Math.hypot(slab.tiltX, slab.tiltY);
    const speed = Math.hypot(slab.tiltVX, slab.tiltVY);
    if (!slab.held && tilt < 0.012 && before >= 0.012 && speed > 0.45)
      this.tell({ what: "rock", slab, force: clamp(speed / 3, 0, 1) });
    const moves =
      speed > 0.006 ||
      Math.abs(slab.tiltX) + Math.abs(slab.tiltY) > 0.0009 ||
      Math.abs(slab.zv) > 0.001;
    if (!moves)
      slab.tiltX =
        slab.tiltY =
        slab.tiltVX =
        slab.tiltVY =
        slab.z =
        slab.zv =
          0;
    return moves;
  }

  /** Up off the floor and into the hand, or on its way home. */
  private carries(slab: Slab, dt: number): boolean {
    if (this.falling?.slab === slab) {
      const { home } = this.falling;
      const touches = home.step(dt, this.still);
      slab.up = home.up;
      slab.upV = home.upV;
      slab.at = home.at;
      slab.settle = home.settle;
      // It is heard as it touches, which is before the last hair of the way.
      if (touches) this.tell({ what: "land", slab, force: SOFTLY });
      if (home.down) this.lies();
      return true;
    }
    if (!slab.held) return false;
    const damp = this.still ? 1 : 0.78;
    [slab.up, slab.upV] = spring(slab.up, slab.upV, 1, 3.2, damp, dt);
    return Math.abs(slab.upV) > 0.004 || Math.abs(slab.up - 1) > 0.002;
  }
  private lands(slab: Slab, force: number): void {
    this.tell({ what: "land", slab, force });
    this.rockRound(slab, 1.2 * force);
    if (this.still) return;
    slab.tiltVX += lot(slab.number, 7) * 5 * force;
    slab.tiltVY += lot(slab.number, 8) * 5 * force;
  }

  private plays(slab: Slab, dt: number): boolean {
    // On its way home its squares come on by the same clock as the rest of it.
    if (this.falling?.slab === slab) return true;
    if (slab.player !== null) {
      const goes = Math.abs(slab.to - slab.at) > 0.001 || slab.settle > 0.001;
      slab.at = ease(slab.at, slab.to, 26, dt);
      slab.settle = ease(slab.settle, 0, 16, dt);
      return goes;
    }
    if (slab.at < 1) {
      // The rest of the squares, quick at first and slower near the end.
      const rate = this.still ? 9 : 0.7 + (1 - slab.at) * 1.6;
      slab.at = Math.min(1, slab.at + dt * rate);
      return true;
    }
    if (slab.settle >= 1) return false;
    slab.settle = Math.min(1, slab.settle + dt * 2.4);
    return true;
  }

  private colours(slab: Slab, dt: number): boolean {
    let busy = false;
    const { tile } = slab;
    if (this.kept === slab || slab.held) lit(slab);
    else if (slab.glow > 0) {
      slab.keep -= dt;
      if (slab.keep < 0) slab.glow *= Math.exp(-dt * 1.25);
      // Once it shows no more than it would at rest there is nothing left to fade.
      if (slab.keep < 0 && slab.glow <= Math.max(0.01, this.atRest))
        slab.glow = 0;
      busy = true;
    }
    // It lifts away or settles by itself, in its own time and not the finger's.
    const here = slab.held || slab.number <= this.table.there ? 1 : 0;
    if (slab.here !== here) {
      const by = dt / GOES_IN;
      slab.here = clamp(slab.here + (here === 1 ? by : -by), 0, 1);
      busy = true;
    }
    const alone = slab.wantsOnly ? 1 : 0;
    if (Math.abs(alone - slab.alone) > 0.004) {
      slab.alone = ease(slab.alone, alone, 11, dt);
      busy = true;
    } else slab.alone = alone;
    const want = tile === null ? 0 : Math.max(this.atRest, slab.glow);
    if (Math.abs(want - slab.colour) > 0.002) {
      // The colours of a page that has just come take their time.
      slab.colour = ease(slab.colour, want, slab.colour < 0.5 ? 6 : 13, dt);
      busy = true;
    } else slab.colour = want;
    return busy;
  }
}

function lit(slab: Slab): void {
  slab.glow = 1;
  slab.keep = 0.5;
}

const newSlab = (
  number: number,
  { x, y, w, h }: ReturnType<typeof lotOf>,
): Slab => ({
  number,
  x,
  y,
  w,
  h,
  tile: null,
  levelX: lot(number, 1) * 0.016,
  levelY: lot(number, 2) * 0.016,
  yaw: lot(number, 3) * 0.018,
  tiltX: 0,
  tiltY: 0,
  tiltVX: 0,
  tiltVY: 0,
  z: 0,
  zv: 0,
  falls: false,
  at: 1,
  to: 1,
  settle: 1,
  player: null,
  glow: 0,
  keep: 0,
  colour: 0,
  held: false,
  up: 0,
  upV: 0,
  here: 1,
  only: 0,
  wantsOnly: false,
  alone: 0,
  ringed: false,
});

/** How many of a puzzle's squares are in at `at`. */
export const placedAt = (tile: CrewTile, at: number): number =>
  Math.round(clamp(at, 0, 1) * tile.order.length);
