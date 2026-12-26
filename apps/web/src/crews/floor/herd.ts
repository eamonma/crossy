// The animals among a crew's puzzles (docs/design/titles/animals): one of each kind, standing on the last
// puzzle whose rarest title is its own (`standingOn`, vectors/crews/standing.json). Each is light where a
// slab is heavy. Pressed it hops; held it hangs, swings and wriggles; thrown it slides on the glaze and
// knocks another; put down it stays there until the page is left, and nothing is told to anyone. Pure.
import { standingOn } from "@crossy/protocol";
import type { CrewTile } from "@crossy/protocol";
import { clamp } from "./camera";
import { SLAB, TABLE_RADIUS } from "./measures";
import { ease, spring } from "./motion";
import type { Animal, Ground, Hand, Slab } from "./things";

const TAU = Math.PI * 2;
/** The least width of an animal's picture, in pixels, so it can be made out with everything in view. */
const LEAST_PX = 36;
/** Its width, in places, when there is room. */
const WIDTH = 0.86;
/** How far up its picture its body is, and how far round it a press counts, in its own widths. */
const BODY = 0.13;
const REACH = 0.21;

export type HerdTold = {
  readonly what: "pick" | "foot" | "joint" | "bump" | "stood" | "off";
  readonly kind: string;
  readonly force: number;
};

/** Where an animal stands on a puzzle's slab, from its middle, in slabs. Null for a kind with no animal. */
export type SpotOf = (tile: CrewTile) => { x: number; y: number } | null;

export class Herd {
  readonly animals = new Map<string, Animal>();
  /** The one whose words are on the screen. Its puzzle keeps only the squares of whoever it is for. */
  shown: string | null = null;
  private leads: (string | null)[] = [];
  private byNumber = new Map<number, Slab>();
  private spots = new Map<number, { x: number; y: number }>();

  constructor(
    private readonly world: Ground,
    private readonly spotOf: SpotOf,
    private readonly tell: (told: HerdTold) => void,
  ) {}

  /** The puzzles have changed: who leads which, and where each would stand. */
  gather(slabs: readonly Slab[]): void {
    this.leads = [];
    this.byNumber.clear();
    this.spots.clear();
    for (const slab of slabs) {
      const { tile } = slab;
      if (tile === null) continue;
      this.byNumber.set(tile.number, slab);
      const spot = tile.lead === null ? null : this.spotOf(tile);
      this.leads[tile.number - 1] = spot === null ? null : tile.lead!.kind;
      if (spot !== null) this.spots.set(tile.number, spot);
    }
    this.leads = Array.from(this.leads, (kind) => kind ?? null);
    for (const kind of this.leads)
      if (kind !== null && !this.animals.has(kind))
        this.animals.set(kind, newAnimal(kind));
  }

  /** An animal's width on the floor, in places, at `s` pixels a place. */
  width(s: number): number {
    return Math.max(WIDTH, LEAST_PX / s);
  }

  at(x: number, y: number, s: number): Animal | null {
    const wide = this.width(s);
    let best: Animal | null = null;
    let near = Math.max(wide * REACH, 13 / s);
    for (const animal of this.animals.values()) {
      if (animal.here < 0.5 || animal.held !== null) continue;
      const far = Math.hypot(x - animal.x, y - (animal.y - wide * BODY));
      if (far < near) [best, near] = [animal, far];
    }
    return best;
  }

  take(animal: Animal, hand: Hand): void {
    animal.held = hand.key;
    animal.wriggle = 1;
    animal.slides = false;
    animal.gripX = animal.x - hand.x;
    animal.gripY = animal.y - hand.y;
    this.tell({ what: "pick", kind: animal.kind, force: 0.5 });
  }
  letGo(animal: Animal, hand: Hand, thrown: boolean): void {
    animal.held = null;
    animal.slides = true;
    animal.pressed = !hand.moved;
    const speed = Math.hypot(hand.vx, hand.vy);
    const keep =
      this.world.still || !hand.moved || !thrown
        ? 0
        : Math.min(1, 7 / Math.max(speed, 0.001));
    animal.vx = hand.vx * keep;
    animal.vy = hand.vy * keep;
    if (animal.pressed) animal.highV = 1.5;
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

  step(dt: number, s: number): boolean {
    let busy = false;
    const on = standingOn(this.leads, Math.floor(this.world.table.shown + 0.5));
    const wide = this.width(s);
    for (const animal of this.animals.values()) {
      const number = on.get(animal.kind);
      const home = number === undefined ? null : this.byNumber.get(number)!;
      busy = this.move(animal, home, dt, wide) || busy;
      if (home === null) continue;
      if (animal.held !== null || this.shown === animal.kind) {
        const by = home.tile!.lead!.by;
        home.only = by.reduce(
          (mask, i) => (i < 23 ? mask | (1 << i) : mask),
          0,
        );
        home.wantsOnly = by.length > 0;
        this.world.light(home, false);
      }
    }
    return busy;
  }

  private spot(home: Slab): { x: number; y: number } {
    const spot = this.spots.get(home.tile!.number)!;
    return { x: home.x + spot.x * SLAB, y: home.y + spot.y * SLAB };
  }

  private move(
    animal: Animal,
    home: Slab | null,
    dt: number,
    wide: number,
  ): boolean {
    const { world } = this;
    const { still, table } = world;
    const there = home === null ? 0 : 1;
    let busy = Math.abs(there - animal.here) > 0.01;
    animal.here = busy ? ease(animal.here, there, 12, dt) : there;
    if (home === null) {
      if (animal.here === 0) animal.home = null;
      return busy;
    }
    // A new puzzle has earned it: it leaves wherever it was put and walks there.
    if (animal.home !== null && animal.home !== home && !table.away)
      animal.put = null;
    const arrives = animal.home === null;
    animal.home = home;
    let to = this.spot(home);
    animal.onTable = false;
    const { put } = animal;
    if (put !== null && "far" in put) {
      const angle = put.angle + table.turn;
      to = { x: Math.cos(angle) * put.far, y: Math.sin(angle) * put.far };
      animal.onTable = true;
      // The table is no place to stand at that speed.
      if (table.hand === null && Math.abs(table.speed) > 8) {
        animal.slides = true;
        animal.put = null;
        animal.pressed = false;
        animal.vx = -Math.sin(angle) * table.speed * 0.3;
        animal.vy = Math.cos(angle) * table.speed * 0.3;
        this.tell({ what: "off", kind: animal.kind, force: 0.6 });
      }
    } else if (put !== null && !table.away) to = put;
    if (!animal.onTable) to = this.offRaised(to);
    if (arrives) {
      Object.assign(animal, { ...newAnimal(animal.kind), ...to, home });
      animal.here = 0.02;
      return true;
    }

    const hand =
      animal.held === null ? undefined : world.hands.get(animal.held);
    if (hand !== undefined) {
      this.hang(animal, hand, dt);
      return true;
    }
    if (animal.slides) {
      this.slide(animal, dt, wide);
      busy = true;
    } else {
      const [dx, dy] = [to.x - animal.x, to.y - animal.y];
      const far = Math.hypot(dx, dy);
      if (animal.onTable || still || far <= 0.004) {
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

  /** Its slab is being picked up: it steps off, and goes back when the slab is down. */
  private offRaised(to: { x: number; y: number }): { x: number; y: number } {
    const under = this.world.slabAt(to.x, to.y);
    if (under === null || (under.held === null && under.up <= 0.02)) return to;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const next = this.world.slabAt(under.x + dx, under.y + dy);
      if (next !== null && next.held === null)
        return {
          x: next.x + (to.x - under.x) * 0.5,
          y: next.y + (to.y - under.y) * 0.5,
        };
    }
    return { x: under.x * 0.46, y: under.y * 0.46 };
  }

  /** In a hand, by its back. Shaken, it minds. */
  private hang(animal: Animal, hand: Hand, dt: number): void {
    const { still } = this.world;
    const { moved } = hand;
    animal.x = hand.x + animal.gripX * (moved ? 0.25 : 1);
    animal.y =
      hand.y +
      animal.gripY * (moved ? 0.25 : 1) +
      (moved ? 0.1 - hand.over * 0.55 : 0);
    [animal.high, animal.highV] = spring(
      animal.high,
      animal.highV,
      moved ? 0.3 : 0.05,
      5,
      0.6,
      dt,
    );
    const jerk = clamp((hand.vx - hand.wasVX) / dt, -260, 260);
    hand.wasVX = hand.vx;
    animal.wriggle = clamp(
      animal.wriggle + Math.abs(jerk) * dt * 0.05 - dt * 0.55,
      0.34,
      1.1,
    );
    animal.swingV +=
      (-((TAU * 2.3) ** 2) * Math.sin(animal.swing) -
        4.2 * animal.swingV -
        (still ? 0 : jerk * 0.42)) *
      dt;
    animal.swing = clamp(animal.swing + animal.swingV * dt, -1.25, 1.25);
    const t = this.world.time;
    animal.lean = still
      ? 0
      : animal.swing +
        Math.sin(t * 25) * 0.19 * animal.wriggle +
        Math.sin(t * 17.3) * 0.05 * animal.wriggle;
  }

  /** Over the glaze, until it stops and stands. */
  private slide(animal: Animal, dt: number, wide: number): void {
    const { world } = this;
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
    const ground = (x: number, y: number): boolean =>
      world.slabAt(x, y) === null && Math.hypot(x, y) > 0.5;
    if (!ground(next.x, next.y)) {
      const joint =
        Math.round(animal.x) !== Math.round(next.x) ||
        Math.round(animal.y) !== Math.round(next.y);
      if (joint && animal.high < 0.03)
        this.tell({
          what: "joint",
          kind: animal.kind,
          force: clamp(speed / 7, 0.1, 1),
        });
      Object.assign(animal, next);
    } else if (ground(animal.x, animal.y)) {
      // Let go over bare ground: it walks back to its own puzzle.
      animal.slides = false;
      animal.put = null;
      return;
    } else {
      // The edge of the floor, and it turns back from it.
      if (ground(next.x, animal.y)) animal.vx *= -0.45;
      if (ground(animal.x, next.y)) animal.vy *= -0.45;
      this.tell({ what: "joint", kind: animal.kind, force: 0.5 });
    }
    if (!animal.pressed) this.knock(animal, speed, wide);
    if (speed >= 0.03 || animal.high >= 0.004) return;
    animal.slides = false;
    if (!animal.pressed) this.settle(animal);
    animal.pressed = false;
  }

  private knock(animal: Animal, speed: number, wide: number): void {
    const room = 0.27 * wide;
    for (const other of this.animals.values()) {
      if (other === animal || other.here < 0.5 || other.held !== null) continue;
      const [dx, dy] = [other.x - animal.x, other.y - animal.y];
      const far = Math.hypot(dx, dy);
      if (far >= room || far < 0.001 || speed < 0.4) continue;
      const push = Math.max(0.6, speed * 0.55);
      Object.assign(other, { slides: true, put: null, pressed: false });
      other.vx = (dx / far) * push;
      other.vy = (dy / far) * push;
      animal.vx *= 0.4;
      animal.vy *= 0.4;
      animal.x = other.x - (dx / far) * room;
      animal.y = other.y - (dy / far) * room;
      this.tell({
        what: "bump",
        kind: other.kind,
        force: clamp(speed / 6, 0.1, 1),
      });
    }
  }

  /** It stands where it stopped, the table included, but not half on the table's edge. */
  private settle(animal: Animal): void {
    const far = Math.hypot(animal.x, animal.y);
    if (far < TABLE_RADIUS)
      animal.put = {
        far: Math.min(far, TABLE_RADIUS * 0.72),
        angle: Math.atan2(animal.y, animal.x) - this.world.table.turn,
      };
    else {
      if (far < 0.56) {
        animal.x *= 0.56 / far;
        animal.y *= 0.56 / far;
      }
      animal.put =
        this.world.slabAt(animal.x, animal.y) === null
          ? null
          : { x: animal.x, y: animal.y };
    }
    this.tell({ what: "stood", kind: animal.kind, force: 0.4 });
  }

  /** On its feet: a hop comes down, and gives a little. */
  private stand(animal: Animal, dt: number): boolean {
    const { still } = this.world;
    let busy = false;
    if (animal.high > 0 || animal.highV !== 0) {
      busy = true;
      animal.highV -= 13 * dt;
      animal.high += animal.highV * dt;
      if (animal.high <= 0) {
        animal.high = 0;
        const hit = -animal.highV;
        if (hit > 0.5) {
          this.tell({
            what: "foot",
            kind: animal.kind,
            force: clamp(hit / 3, 0, 1),
          });
          animal.squashV = still ? 0 : hit * 3.2;
        }
        animal.highV = hit > 0.9 && !still ? hit * 0.28 : 0;
      }
    }
    animal.swingV +=
      (-((TAU * 3) ** 2) * animal.swing - 9 * animal.swingV) * dt;
    animal.swing += animal.swingV * dt;
    animal.wriggle = Math.max(0, animal.wriggle - dt * 1.8);
    animal.lean = still
      ? 0
      : animal.swing + Math.sin(this.world.time * 25) * 0.1 * animal.wriggle;
    [animal.squash, animal.squashV] = spring(
      animal.squash,
      animal.squashV,
      0,
      6,
      0.35,
      dt,
    );
    const settles =
      animal.wriggle > 0 ||
      Math.abs(animal.swingV) > 0.01 ||
      Math.abs(animal.squashV) > 0.01;
    if (!settles)
      animal.swing = animal.swingV = animal.squash = animal.squashV = 0;
    return busy || settles;
  }
}

function newAnimal(kind: string): Animal {
  return {
    kind,
    home: null,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    high: 0,
    highV: 0,
    lean: 0,
    swing: 0,
    swingV: 0,
    squash: 0,
    squashV: 0,
    wriggle: 0,
    here: 0,
    put: null,
    slides: false,
    pressed: false,
    held: null,
    gripX: 0,
    gripY: 0,
    onTable: false,
  };
}
