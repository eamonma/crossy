// The crystal: one heavy piece of glass whose place is the crew's table. Lifted off, it slides under a finger
// and on when it is let go, stops square on the puzzle it is nearest, shoves the animals it runs into and
// takes along one it comes upon gently. Sent to a puzzle it goes there and takes that up. How it is turned
// while it holds one is tilt.ts, and its light is glow.ts. Pure.
import { awayFrom } from "./ground";
import { clamp, mix, smooth } from "./math";
import { spring } from "./motion";
import type { Animal, Slab } from "./things";
import type { World } from "./world";

export type CrystalTold =
  /** It has come to the puzzle it was sent to. */
  | { readonly what: "takes"; readonly slab: Slab }
  /** It has been set back in its place, or has slid there. */
  | { readonly what: "home" }
  /** Another puzzle is under it. */
  | { readonly what: "over"; readonly slab: Slab }
  | { readonly what: "thud"; readonly force: number };

/** How large things are now, in places. */
export interface Sizes {
  /** The crystal's radius on the floor, and in its seat on the table. */
  readonly loose: number;
  readonly seat: number;
  /** The table's radius, and how high its top is. */
  readonly table: number;
  readonly top: number;
  /** How near its place it has to come to be back in it. */
  readonly near: number;
}

/** The fastest it goes, in places a second, and the fastest an animal can still get up on it. */
const FASTEST = 26;
const GENTLE = 5;
/** So fast in pixels a second it leaves its seat, and is not put back there. */
const LEAVES = 420;
/** Past the last puzzle by this much, the floor turns it back. */
const PAST = 0.5;

export class Crystal {
  x = 0;
  y = 0;
  vx = 0;
  vy = 0;
  /** How high it stands: on a slab, or on the table. */
  z = 0;
  /** In its place on the table. */
  home = true;
  /** 0 as large as its seat, 1 as large as it is on the floor. */
  private grown = 0;
  private zv = 0;
  private goal: { x: number; y: number; slab: Slab | null } | null = null;
  private hand: { dx: number; dy: number; x: number; y: number } | null = null;
  private last: Slab | null = null;
  /** Let go, and not yet come to rest. */
  private slidesOn = false;
  /**
   * What turns back one so large that has been flicked, in the place of the floor's own edge (hockey/). False where
   * that edge is the floor's.
   */
  edge: (size: number) => boolean = () => false;

  constructor(
    private readonly world: World,
    private readonly tell: (told: CrystalTold) => void,
  ) {}

  /** Its foot's radius now. */
  size({ loose, seat }: Sizes): number {
    return mix(Math.min(seat, loose), loose, this.grown);
  }
  get held(): boolean {
    return this.hand !== null;
  }
  /** Nobody has it, and it goes nowhere. */
  get still(): boolean {
    return this.hand === null && this.goal === null && !this.slidesOn;
  }
  /** It is on its way to a puzzle to take that up. */
  get sent(): boolean {
    return this.goal?.slab != null;
  }

  // What is done to it

  leave(): void {
    this.home = false;
  }
  /** To a point of the floor, to lie there. */
  goTo(x: number, y: number): void {
    this.home = false;
    this.slidesOn = false;
    this.hand = null;
    this.goal = { x, y, slab: null };
  }
  /** In its own place, with nothing seen of the way there. */
  sitsDown(): void {
    this.home = true;
    this.hand = this.goal = null;
    this.slidesOn = false;
    this.grown = this.zv = 0;
    this.isThere(0, 0);
  }
  /** To its own place, by itself. */
  goHome(): void {
    this.home = true;
    this.hand = null;
    this.slidesOn = false;
    this.goal = { x: 0, y: 0, slab: null };
    this.setsDown(0, 0);
    if (this.world.still && this.world.falling === null) this.isThere(0, 0);
  }
  private isThere(x: number, y: number): void {
    Object.assign(this, { x, y, vx: 0, vy: 0 });
  }
  /** To a puzzle, to take it up. It says so when it is there. */
  send(slab: Slab): void {
    this.home = false;
    this.slidesOn = false;
    this.goal = { x: slab.x, y: slab.y, slab };
    if (this.world.still || Math.hypot(slab.x - this.x, slab.y - this.y) < 0.2)
      this.arrives(slab);
  }
  /** It stands on this one and nothing else is wanted of it. */
  standOn(slab: Slab): void {
    this.home = false;
    this.goal = this.hand = null;
    this.slidesOn = false;
    this.setsDown(0, 0);
    Object.assign(this, { x: slab.x, y: slab.y, vx: 0, vy: 0 });
  }
  /** A finger takes hold of it here on the floor. It moves once that does (`follow`). */
  grab(x: number, y: number): void {
    this.goal = null;
    this.slidesOn = false;
    this.hand = { dx: this.x - x, dy: this.y - y, x: this.x, y: this.y };
  }
  follow(x: number, y: number): void {
    if (this.hand === null) return;
    this.hand.x = x + this.hand.dx;
    this.hand.y = y + this.hand.dy;
  }
  /** It is let go at this speed, in places a second, and slides on. */
  letGo(vx: number, vy: number, sizes: Sizes): void {
    this.hand = null;
    const goes = Math.hypot(vx, vy) * this.world.scale >= LEAVES;
    if (this.atHome(sizes) && !goes) return this.tell({ what: "home" });
    this.slidesOn = true;
    this.vx = clamp(vx, -FASTEST, FASTEST);
    this.vy = clamp(vy, -FASTEST, FASTEST);
    if (Math.hypot(this.vx, this.vy) > 9)
      this.setsDown(this.vx * 0.5, this.vy * 0.5);
  }
  /** The finger goes away, and it is left where it is. */
  drop(): void {
    this.hand = null;
    this.slidesOn = !this.home;
  }

  // An animal on it

  private getsUp(animal: Animal): void {
    this.world.herd.rides = animal;
    Object.assign(animal, { slides: false, vx: 0, vy: 0, highV: 1.3 });
  }
  /** Beside it and not inside it, on whatever puzzle is there or is nearest. */
  setsDown(vx: number, vy: number): void {
    const { world } = this;
    const { herd } = world;
    const rider = herd.rides;
    if (rider === null) return;
    herd.rides = null;
    const [x, y] = [this.x, this.y + 0.35];
    const on = world.nearest(x, y);
    const [w, h] = [(on?.w ?? 0) * 0.4, (on?.h ?? 0) * 0.4];
    if (on === null) herd.put(rider, x, y);
    else
      herd.put(
        rider,
        clamp(x, on.x - w, on.x + w),
        clamp(y, on.y - h, on.y + h),
      );
    if (Math.hypot(vx, vy) > 1) herd.shove(rider, vx, vy);
    rider.highV = 1;
  }

  // Time

  step(dt: number, sizes: Sizes): boolean {
    const { world } = this;
    const { still } = world;
    const was = { x: this.x, y: this.y };
    let busy = false;
    // It goes down with a puzzle to where that lies, and anywhere else after that.
    if (world.up === null && world.falling === null) {
      busy = this.slides(dt, sizes);
      this.meets(was, dt, sizes);
    }
    const { rides } = world.herd;
    if (rides !== null) {
      const at = { x: this.x, y: this.y };
      Object.assign(rides, { ...at, put: at, slides: false });
    }
    const wants = this.home ? 0 : 1;
    if (Math.abs(this.grown - wants) > 0.003) {
      this.grown += (wants - this.grown) * (still ? 1 : 1 - Math.exp(-dt * 13));
      busy = true;
    } else this.grown = wants;
    // Over the table it is lifted on to that.
    const near = Math.hypot(this.x, this.y);
    const on = world.up === null && (this.home || this.hand !== null);
    const z = on ? sizes.top * smooth(sizes.table * 2.2, sizes.table, near) : 0;
    [this.z, this.zv] = spring(this.z, this.zv, z, 3.6, still ? 1 : 0.8, dt);
    // In its seat it goes with the table and does not come after it.
    if (this.home && near < 0.01) [this.z, this.zv] = [z, 0];
    return busy || Math.abs(this.zv) > 0.003 || Math.abs(this.z - z) > 0.002;
  }

  private slides(dt: number, sizes: Sizes): boolean {
    const { hand, goal } = this;
    const { still } = this.world;
    if (hand !== null) {
      // It is heavy: it comes after the finger, and does not stop when that stops.
      [this.x, this.vx] = spring(this.x, this.vx, hand.x, 3.6, 0.86, dt);
      [this.y, this.vy] = spring(this.y, this.vy, hand.y, 3.6, 0.86, dt);
      return (
        Math.hypot(this.vx, this.vy) +
          Math.hypot(hand.x - this.x, hand.y - this.y) >
        0.004
      );
    }
    if (goal !== null && still && this.home) {
      this.isThere(goal.x, goal.y);
      this.goal = null;
      return true;
    }
    if (goal !== null) {
      const hz = goal.slab === null ? 1.4 : 2.1;
      const damp = still ? 1 : 0.95;
      [this.x, this.vx] = spring(this.x, this.vx, goal.x, hz, damp, dt);
      [this.y, this.vy] = spring(this.y, this.vy, goal.y, hz, damp, dt);
      const far = Math.hypot(goal.x - this.x, goal.y - this.y);
      if (goal.slab !== null) {
        if (far < 0.3) this.arrives(goal.slab);
      } else if (far < 0.004 && Math.hypot(this.vx, this.vy) < 0.02) {
        Object.assign(this, { x: goal.x, y: goal.y, vx: 0, vy: 0 });
        this.goal = null;
      }
      return true;
    }
    const speed = Math.hypot(this.vx, this.vy);
    if (!this.slidesOn) return false;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.turnsBack(sizes);
    const less =
      Math.max(0, speed * Math.exp(-dt * 1.5) - dt * 1.7) / (speed || 1);
    this.vx *= less;
    this.vy *= less;
    if (speed >= 1.1) return true;
    this.vx = this.vy = 0;
    this.slidesOn = false;
    if (this.atHome(sizes)) this.tell({ what: "home" });
    else {
      // It stops square on whatever it is nearly on already.
      const slab = this.nearest();
      if (slab !== null) this.goal = { x: slab.x, y: slab.y, slab: null };
    }
    return true;
  }
  private arrives(slab: Slab): void {
    this.goal = null;
    this.tell({ what: "takes", slab });
  }
  private nearest(): Slab | null {
    return this.world.nearest(this.x, this.y, (slab) => slab.tile !== null);
  }
  private atHome({ near }: Sizes): boolean {
    return Math.hypot(this.x, this.y) < near;
  }

  /** The floor's edge turns it back, and so does the table. */
  private turnsBack(sizes: Sizes): void {
    const { world } = this;
    const near = this.edge(this.size(sizes)) ? null : this.nearest();
    if (
      near !== null &&
      world.slabAt(this.x, this.y) === null &&
      awayFrom(near, this.x, this.y) > PAST &&
      Math.hypot(this.x, this.y) > sizes.table * 2
    ) {
      this.vx = (this.vx + (near.x - this.x) * 2.2) * 0.82;
      this.vy = (this.vy + (near.y - this.y) * 2.2) * 0.82;
    }
    const from = Math.hypot(this.x, this.y);
    const room = sizes.table * 1.1 + this.size(sizes) * 0.5;
    if (from >= room || from < 0.001 || Math.hypot(this.vx, this.vy) < 4)
      return;
    const [nx, ny] = [this.x / from, this.y / from];
    const into = this.vx * nx + this.vy * ny;
    if (into < 0) {
      this.vx -= 1.5 * into * nx;
      this.vy -= 1.5 * into * ny;
      this.tell({ what: "thud", force: clamp(-into / 14, 0.1, 0.6) });
    }
    this.x = nx * room;
    this.y = ny * room;
  }

  /** What it goes over, whom it takes along, and what it shoves aside. */
  private meets(
    was: { readonly x: number; readonly y: number },
    dt: number,
    sizes: Sizes,
  ): void {
    const { world } = this;
    if (this.home) return void (this.last = null);
    const speed =
      Math.hypot(this.x - was.x, this.y - was.y) / Math.max(dt, 0.001);
    const slab = world.slabAt(this.x, this.y);
    if (slab !== null && slab !== this.last && this.z < 0.05) {
      if (speed > 0.3)
        world.strike(slab, was.x, was.y, clamp(speed / 14, 0.12, 0.8));
      world.kept = slab;
      this.last = slab;
      this.tell({ what: "over", slab });
    }
    if (speed < 0.2) return;
    const room = this.size(sizes) * 0.92 + 0.1;
    for (const animal of world.herd.animals.values()) {
      if (animal.here < 0.5 || animal === world.herd.rides) continue;
      const [dx, dy] = [animal.x - this.x, animal.y - this.y];
      const far = Math.hypot(dx, dy);
      if (far >= room || far < 0.001) continue;
      // Come upon gently it gets up on it. Anything faster sends it off over the glaze.
      if (world.herd.rides === null && this.hand !== null && speed < GENTLE) {
        this.getsUp(animal);
        continue;
      }
      const push = Math.max(1.6, speed * 0.75);
      animal.x = this.x + (dx / far) * room;
      animal.y = this.y + (dy / far) * room;
      world.herd.shove(animal, (dx / far) * push, (dy / far) * push);
    }
  }
}
