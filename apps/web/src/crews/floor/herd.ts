// The animals among a crew's puzzles (docs/design/titles/animals): one of each kind, standing on the last
// puzzle whose rarest title is its own (`standingOn`, vectors/crews/standing.json). Each is light where a
// slab is heavy: pressed it hops, and shoved it slides on the glaze, knocks another and stays where it
// stops until the page is left. Nothing of that is told to anyone. Pure.
import { standingOn } from "@crossy/protocol";
import type { CrewTile } from "@crossy/protocol";
import { clamp } from "./math";
import { TABLE_ROOM } from "./measures";
import { ease, spring } from "./motion";
import type { Animal, Slab, Under } from "./things";

/** The least width of an animal's picture, in pixels, so it can be made out with everything in view. */
const LEAST_PX = 36;
/** Its width, in places, when there is room, among puzzles as large as dailies. */
const WIDTH = 0.86;

export type HerdTold = {
  readonly what: "foot" | "joint" | "bump" | "stood";
  readonly kind: string;
  readonly force: number;
};

/** Where an animal stands on a puzzle's slab, from its middle, in places. Null for a kind with no animal. */
export type SpotOf = (tile: CrewTile) => { x: number; y: number } | null;

export class Herd {
  readonly animals = new Map<string, Animal>();
  /** The one whose words are on the screen. Its puzzle keeps only the squares of whoever it is for. */
  shown: string | null = null;
  /** One that something carries, and so does not walk by itself. */
  rides: Animal | null = null;
  private leads: (string | null)[] = [];
  private byNumber = new Map<number, Slab>();
  private spots = new Map<number, { x: number; y: number }>();
  /** Which puzzle each stands for: how it was when the table was last still. */
  private on: ReadonlyMap<string, number> = new Map();

  constructor(
    private readonly under: Under,
    private readonly spotOf: SpotOf,
    private readonly tell: (told: HerdTold) => void,
  ) {}

  /** The puzzles have changed: who leads which, and where each would stand. */
  gather(slabs: readonly Slab[]): void {
    this.byNumber.clear();
    this.spots.clear();
    this.leads = slabs.map(() => null);
    for (const slab of slabs) {
      const { tile } = slab;
      const spot =
        tile === null || tile.lead === null ? null : this.spotOf(tile);
      if (tile === null || spot === null) continue;
      const { kind } = tile.lead!;
      this.byNumber.set(tile.number, slab);
      this.spots.set(tile.number, spot);
      this.leads[tile.number - 1] = kind;
      if (!this.animals.has(kind)) this.animals.set(kind, newAnimal(kind));
    }
    this.leads = Array.from(this.leads, (kind) => kind ?? null);
    this.on = standingOn(this.leads, this.under.table.there);
  }

  /** An animal's width on the floor, in places, at `s` pixels a place. */
  width(s: number): number {
    return Math.max(
      WIDTH * Math.min(1, this.under.grain * 1.1),
      Math.min(LEAST_PX / s, 1.4),
    );
  }

  /** Its porcelain has only now come, so it comes up in its place and is not suddenly there. */
  standUp(kind: string): void {
    const animal = this.animals.get(kind);
    if (animal !== undefined) animal.here = 0;
  }
  hop(kind: string): void {
    const animal = this.animals.get(kind);
    if (animal !== undefined) animal.highV = 1.5;
  }
  /** Something pushes it, this fast. */
  shove(animal: Animal, vx: number, vy: number): void {
    Object.assign(animal, { slides: true, put: null, vx, vy });
    animal.highV = Math.max(animal.highV, 0.7);
    animal.leanV += clamp(vx, -4, 4) * 0.6;
    const force = clamp(Math.hypot(vx, vy) / 6, 0.1, 1);
    this.tell({ what: "bump", kind: animal.kind, force });
  }
  /** Leave one here, on its feet. */
  put(animal: Animal, x: number, y: number): void {
    Object.assign(animal, { x, y, slides: false, put: { x, y } });
    this.tell({ what: "stood", kind: animal.kind, force: 0.4 });
  }

  step(dt: number, s: number): boolean {
    let busy = false;
    // Nobody walks anywhere while the table turns.
    if (this.under.table.quiet)
      this.on = standingOn(this.leads, this.under.table.there);
    const wide = this.width(s);
    for (const animal of this.animals.values()) {
      const number = this.on.get(animal.kind);
      const home = number === undefined ? null : this.byNumber.get(number)!;
      busy = this.move(animal, home, dt, wide) || busy;
      if (home === null || this.shown !== animal.kind) continue;
      const { by } = home.tile!.lead!;
      home.only = by.reduce((mask, i) => (i < 23 ? mask | (1 << i) : mask), 0);
      home.wantsOnly = by.length > 0;
      this.under.light(home, false);
    }
    return busy;
  }

  private move(
    animal: Animal,
    home: Slab | null,
    dt: number,
    wide: number,
  ): boolean {
    const { still } = this.under;
    // One whose puzzle has gone goes with it, and so does one left standing on a puzzle that has.
    const gone =
      home === null ||
      home.here < 0.5 ||
      (animal.put !== null &&
        animal.post === null &&
        !animal.led &&
        this.bare(animal.x, animal.y));
    const there = gone ? 0 : 1;
    let busy = Math.abs(there - animal.here) > 0.01;
    animal.here = busy ? ease(animal.here, there, 12, dt) : there;
    if (home === null) {
      if (animal.here === 0) animal.home = null;
      return busy;
    }
    // A new puzzle has earned it: it leaves wherever it was and walks there.
    const other = animal.home !== null && animal.home !== home;
    if (other) animal.put = null;
    const arrives = animal.home === null || (other && animal.here < 0.05);
    animal.home = home;
    const spot = this.spots.get(home.number)!;
    let to = { x: home.x + spot.x, y: home.y + spot.y };
    if (animal.put !== null) to = animal.put;
    to = animal.post ?? this.offRaised(to);
    if (arrives) {
      const { post, led, base } = animal;
      Object.assign(animal, newAnimal(animal.kind), { post, led, base });
      Object.assign(animal, { ...to, home });
      animal.here = 0.02;
      return true;
    }
    if (this.rides === animal || (animal.led && !animal.slides))
      return this.stand(animal, dt) || busy;
    if (animal.slides) {
      this.slide(animal, dt, wide);
      busy = true;
    } else {
      const [dx, dy] = [to.x - animal.x, to.y - animal.y];
      const far = Math.hypot(dx, dy);
      if (still || far <= 0.004) {
        busy = busy || far > 0.0005;
        animal.x = to.x;
        animal.y = to.y;
      } else {
        const go = Math.min(far, dt * (1.6 + far * 5));
        animal.x += (dx / far) * go;
        animal.y += (dy / far) * go;
        if (far > 0.12 && animal.high <= 0.001) animal.highV = 1.15;
        busy = true;
      }
    }
    return this.stand(animal, dt) || busy;
  }

  /** Its slab is being taken up: it steps off on to the next, and goes back when the slab is down. */
  private offRaised(to: { x: number; y: number }): { x: number; y: number } {
    const on = this.under.slabAt(to.x, to.y);
    if (on === null || (!on.held && on.up <= 0.02)) return to;
    const next = this.under.beside(on);
    if (next === null) return to;
    return {
      x: next.x + ((to.x - on.x) / on.w) * next.w * 0.5,
      y: next.y + ((to.y - on.y) / on.h) * next.h * 0.5,
    };
  }

  /** Nothing to stand on for as far as a joint is wide. */
  private bare(x: number, y: number): boolean {
    const { under } = this;
    return (
      Math.hypot(x, y) > TABLE_ROOM &&
      NEAR.every(([dx, dy]) => under.slabAt(x + dx, y + dy) === null)
    );
  }

  /** Over the glaze, until it stops and stands. */
  private slide(animal: Animal, dt: number, wide: number): void {
    const { under } = this;
    const speed = Math.hypot(animal.vx, animal.vy);
    const slows =
      Math.max(0, speed - 4.6 * dt * (animal.high > 0.02 ? 0.3 : 1)) /
      Math.max(speed, 1e-6);
    animal.vx *= slows;
    animal.vy *= slows;
    const next = {
      x: animal.x + animal.vx * dt,
      y: animal.y + animal.vy * dt,
    };
    if (!this.bare(next.x, next.y)) {
      const to = under.slabAt(next.x, next.y);
      const from = under.slabAt(animal.x, animal.y);
      if (to !== null && to !== from && animal.high < 0.03)
        this.tell({
          what: "joint",
          kind: animal.kind,
          force: clamp(speed / 7, 0.1, 1),
        });
      Object.assign(animal, next);
    } else {
      // The edge of the floor, and it turns back from it.
      if (this.bare(next.x, animal.y)) animal.vx *= -0.45;
      if (this.bare(animal.x, next.y)) animal.vy *= -0.45;
      if (this.bare(animal.x, animal.y)) animal.slides = false;
    }
    this.knock(animal, speed, wide);
    if (speed >= 0.03 || animal.high >= 0.004) return;
    animal.slides = false;
    this.settle(animal);
  }

  private knock(animal: Animal, speed: number, wide: number): void {
    const room = 0.27 * wide;
    if (speed < 0.4) return;
    for (const other of this.animals.values()) {
      if (other === animal || other === this.rides || other.here < 0.5)
        continue;
      const [dx, dy] = [other.x - animal.x, other.y - animal.y];
      const far = Math.hypot(dx, dy);
      if (far >= room || far < 0.001) continue;
      const push = Math.max(0.6, speed * 0.55);
      this.shove(other, (dx / far) * push, (dy / far) * push);
      animal.vx *= 0.4;
      animal.vy *= 0.4;
      animal.x = other.x - (dx / far) * room;
      animal.y = other.y - (dy / far) * room;
    }
  }

  /** It stands where it stopped, on a slab: the nearest, when it stopped on none. */
  private settle(animal: Animal): void {
    const { under } = this;
    const on = under.slabAt(animal.x, animal.y);
    if (on === null) return void (animal.put = null);
    this.put(animal, animal.x, animal.y);
  }

  /** On its feet: a hop comes down, and gives a little. */
  private stand(animal: Animal, dt: number): boolean {
    const { still } = this.under;
    let busy = false;
    if (animal.high > 0 || animal.highV !== 0) {
      busy = true;
      animal.highV -= 13 * dt;
      animal.high += animal.highV * dt;
      if (animal.high <= 0) {
        animal.high = 0;
        const hit = -animal.highV;
        if (hit > 0.5) {
          const force = clamp(hit / 3, 0, 1);
          this.tell({ what: "foot", kind: animal.kind, force });
          animal.squashV = still ? 0 : hit * 3.2;
        }
        animal.highV = hit > 0.9 && !still ? hit * 0.28 : 0;
      }
    }
    if (still) animal.lean = animal.leanV = 0;
    [animal.lean, animal.leanV] = spring(
      animal.lean,
      animal.leanV,
      0,
      3,
      0.24,
      dt,
    );
    [animal.squash, animal.squashV] = spring(
      animal.squash,
      animal.squashV,
      0,
      6,
      0.35,
      dt,
    );
    const rocks =
      Math.abs(animal.leanV) + Math.abs(animal.squashV) > 0.01 ||
      Math.abs(animal.lean) + Math.abs(animal.squash) > 0.002;
    if (!rocks) animal.lean = animal.leanV = animal.squash = animal.squashV = 0;
    return busy || rocks;
  }
}

/** Over a joint, or a gap no larger than a few squares, it goes on. */
const NEAR = [
  [0, 0],
  [0.16, 0],
  [-0.16, 0],
  [0, 0.16],
  [0, -0.16],
] as const;

const newAnimal = (kind: string): Animal => ({
  kind,
  home: null,
  x: 0,
  y: 0,
  vx: 0,
  vy: 0,
  high: 0,
  highV: 0,
  lean: 0,
  leanV: 0,
  squash: 0,
  squashV: 0,
  here: 0,
  put: null,
  slides: false,
  post: null,
  led: false,
  base: 0,
});
