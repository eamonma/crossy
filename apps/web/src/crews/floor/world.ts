// A crew's puzzles as heavy slabs of glazed clay: what a finger does to one, and how it settles. A slab
// tips under a finger and its neighbours rock; a finger across it plays that puzzle, first square to last;
// held still it comes up out of its bed, and dropped it lands once, hard. Nothing here waits for anything
// to finish, and no slab ever leaves its place. No canvas and no clock: a page steps it. Pure.
import type { CrewTile, TilePlace } from "@crossy/protocol";
import { clamp } from "./camera";
import { Herd } from "./herd";
import type { HerdTold, SpotOf } from "./herd";
import type { Ground, Hand, Slab } from "./things";
import { SLAB, TABLE_RADIUS } from "./measures";
import { ease, spring } from "./motion";
import { Table } from "./table";

const TAU = Math.PI * 2;
/** How far a finger goes, in pixels, before it is a drag and not a press. */
export const DRAG_PX = 7;
/** How far off square a slab can be left, in radians: 2.6 degrees, and no more. */
const CROOKED = 0.045;
/** Seconds it goes on after the last thing stops, so the last frame drawn is the one at rest. */
const LINGER = 0.05;
/** The squares start and end a little in from a slab's edges, so both ends can be reached. */
const ACROSS = 0.84;

/** What is heard and said. `force` is 0 to 1. */
export type Told =
  | { readonly what: "press" | "rock" | "skim"; slab: Slab; force: number }
  | { readonly what: "land"; slab: Slab; force: number }
  | { readonly what: "lift" | "turn"; slab: Slab }
  /** The table has gone past a puzzle: how many are shown now. */
  | { readonly what: "night"; shown: number }
  | HerdTold;

/** A slab held up to be read, by nobody's finger. */
export interface Pinned {
  readonly slab: Slab;
  x: number;
  y: number;
  size: number;
  leanX: number;
  leanY: number;
}

interface Skim {
  x: number;
  y: number;
  vx: number;
  vy: number;
  slab: Slab | null;
}

const keyOf = (x: number, y: number): string => `${x},${y}`;
/** The same small number between -0.5 and 0.5 for one place, always. */
const lot = (x: number, y: number, k: number): number => {
  const v = Math.sin(x * 12.9898 + y * 37.719 + k * 78.233) * 43758.5453;
  return v - Math.floor(v) - 0.5;
};

const NEIGHBOURS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

export class World implements Ground {
  readonly slabs: Slab[] = [];
  readonly hands = new Map<string, Hand>();
  pinned: Pinned | null = null;
  /** The last one laid. It keeps all of its colour however many are in view. */
  newest: Slab | null = null;
  /** Less motion was asked for. */
  still = false;
  /** How much colour a slab shows at rest (`colourAtRest`). */
  atRest = 1;
  readonly table: Table;
  readonly herd: Herd;
  /** Pixels a place, now. An animal is never too small to be made out. */
  scale = 100;
  /** Seconds since it began. */
  time = 0;
  private count = 0;
  private nights = 0;
  private readonly byPlace = new Map<string, Slab>();
  private skims: Skim[] = [];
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
   * What is laid now. A place that is new to a floor already on screen has its slab come down into it;
   * everything else stays exactly as it stands.
   */
  lay(places: readonly TilePlace[], tiles: readonly CrewTile[]): void {
    const first = this.slabs.length === 0;
    const at = new Map(
      tiles.map((tile) => [keyOf(tile.at.x, tile.at.y), tile]),
    );
    for (const { x, y } of places) {
      const key = keyOf(x, y);
      if (this.byPlace.has(key)) continue;
      const slab = newSlab(x, y);
      this.byPlace.set(key, slab);
      this.slabs.push(slab);
      if (!first) {
        slab.heldX = x;
        slab.heldY = y - 0.5;
        slab.heldSize = 1.5;
        slab.up = 1;
      }
    }
    const here = new Set(places.map(({ x, y }) => keyOf(x, y)));
    for (const [key, slab] of this.byPlace) {
      if (!here.has(key)) {
        this.byPlace.delete(key);
        this.slabs.splice(this.slabs.indexOf(slab), 1);
        continue;
      }
      const tile = at.get(key);
      if (tile !== undefined) slab.tile = tile;
    }
    // Far ones first, so a near one is drawn over the edge of a far one.
    this.slabs.sort((a, b) => a.y - b.y || a.x - b.x);
    this.newest = this.slabs.reduce<Slab | null>(
      (last, slab) =>
        slab.tile !== null && slab.tile.number > (last?.tile?.number ?? 0)
          ? slab
          : last,
      null,
    );
    this.count = this.newest?.tile?.number ?? 0;
    this.nights = this.count;
    this.herd.gather(this.slabs);
    this.wake();
  }

  /** The slab at a place, unless the table is turned back to before it. */
  slabAt(x: number, y: number): Slab | null {
    const slab = this.byPlace.get(keyOf(Math.round(x), Math.round(y)));
    return slab === undefined || (slab.here < 0.5 && slab.held === null)
      ? null
      : slab;
  }

  wake(): void {
    this.awake = LINGER;
  }

  // Under a hand

  /** What a finger would touch here, at `s` pixels a place: an animal before the table before a slab. */
  under(
    x: number,
    y: number,
    s: number,
  ): Pick<Hand, "slab" | "animal"> & {
    readonly mode: "animal" | "table" | "slab" | "ground";
  } {
    const animal = this.herd.at(x, y, s);
    if (animal !== null) return { mode: "animal", slab: null, animal };
    // The table is never so small that a finger cannot find it.
    const far = Math.hypot(x, y + TABLE_RADIUS * 0.17);
    if (this.count > 0 && far < Math.max(TABLE_RADIUS * 1.12, 20 / s))
      return { mode: "table", slab: null, animal };
    const slab = this.slabAt(x, y);
    return { mode: slab === null ? "ground" : "slab", slab, animal };
  }

  down(
    key: string,
    x: number,
    y: number,
    how: { readonly s: number; readonly big: number; readonly over: number },
  ): Hand {
    const { mode, slab, animal } = this.under(x, y, how.s);
    const hand: Hand = {
      key,
      x,
      y,
      x0: x,
      y0: y,
      vx: 0,
      vy: 0,
      moved: false,
      mode,
      slab,
      animal,
      wasVX: 0,
      ...how,
    };
    this.hands.set(key, hand);
    if (slab !== null) this.press(hand, slab, 1);
    if (animal !== null) this.herd.take(animal, hand);
    if (mode === "table" && !this.table.take(key, Math.atan2(y, x)))
      hand.mode = "ground";
    this.wake();
    return hand;
  }

  /** `playing` is false while a touch may still turn out to be the page scrolling. */
  move(
    key: string,
    x: number,
    y: number,
    vx: number,
    vy: number,
    playing = true,
  ): void {
    const hand = this.hands.get(key);
    if (hand === undefined) return;
    if (Math.hypot(x - hand.x0, y - hand.y0) * hand.s > DRAG_PX && playing)
      hand.moved = true;
    const dx = x - hand.x;
    Object.assign(hand, { x, y, vx, vy });
    if (hand.mode === "table") this.table.drag(Math.atan2(y, x));
    if (hand.mode === "slab" && hand.moved) {
      const slab = this.slabAt(x, y);
      if (slab !== hand.slab) {
        this.leave(hand);
        if (slab !== null)
          this.press(hand, slab, clamp(Math.hypot(vx, vy) / 5, 0.25, 1));
        hand.slab = slab;
      }
      if (slab !== null && slab.held === null) {
        slab.player = key;
        slab.to = clamp(((x - slab.x) / SLAB + ACROSS / 2) / ACROSS, 0, 1);
        // Pulled off its middle a slab turns a little, and stays so.
        slab.set = clamp(
          slab.set - (y - slab.y) * dx * 0.22,
          -CROOKED,
          CROOKED,
        );
      }
    }
    this.wake();
  }

  /** A hand kept still on a slab picks it up. */
  lift(key: string): Slab | null {
    const hand = this.hands.get(key);
    if (
      hand === undefined ||
      hand.mode !== "slab" ||
      hand.slab === null ||
      hand.slab.held !== null
    )
      return null;
    hand.mode = "carry";
    this.raise(hand.slab, key);
    return hand.slab;
  }

  up(key: string, thrown = true): Hand | null {
    const hand = this.hands.get(key);
    if (hand === undefined) return null;
    this.hands.delete(key);
    const { slab } = hand;
    const speed = Math.hypot(hand.vx, hand.vy);
    if (hand.mode === "slab") {
      this.leave(hand);
      // A flick runs on across the floor.
      if (
        thrown &&
        hand.moved &&
        !this.still &&
        speed > 5 &&
        speed * hand.s > 900
      )
        this.skims.push({
          x: hand.x,
          y: hand.y,
          vx: hand.vx,
          vy: hand.vy,
          slab,
        });
    } else if (hand.mode === "carry" && slab !== null) this.drop(slab);
    else if (hand.animal !== null) this.herd.letGo(hand.animal, hand, thrown);
    else if (hand.mode === "table") {
      const far = Math.max(0.02, hand.x ** 2 + hand.y ** 2);
      this.table.letGo(
        thrown && hand.moved && !this.still
          ? (hand.x * hand.vy - hand.y * hand.vx) / far
          : 0,
      );
    }
    this.wake();
    return hand;
  }

  /** Hold a slab up large, by nobody's finger. */
  pin(slab: Slab, x: number, y: number, size: number): void {
    this.unpin();
    if (slab.held !== null) return;
    this.pinned = { slab, x, y, size, leanX: 0, leanY: 0 };
    this.raise(slab, "pin");
  }
  unpin(): void {
    if (this.pinned === null) return;
    const { slab } = this.pinned;
    this.pinned = null;
    this.letPlay(slab);
    this.drop(slab);
  }

  /** Show a slab's puzzle as far as `to`, by the slider. */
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

  turnOver(slab: Slab): void {
    if (slab.held === null || this.time - slab.flippedAt < 0.4) return;
    slab.flippedAt = this.time;
    slab.flipTo += Math.PI;
    this.tell({ what: "turn", slab });
    this.wake();
  }

  /** Bring a slab's colour up, as a finger would. */
  light(slab: Slab, wakes = true): void {
    lit(slab);
    if (wakes) this.wake();
  }

  private raise(slab: Slab, by: string): void {
    slab.held = by;
    slab.flipTo = Math.round(slab.flip / TAU) * TAU;
    slab.player = null;
    slab.to = 1;
    this.tell({ what: "lift", slab });
    this.wake();
  }
  private drop(slab: Slab): void {
    slab.held = null;
    slab.flipTo = Math.round(slab.flip / TAU) * TAU;
    this.wake();
  }
  private press(hand: Hand, slab: Slab, force: number): void {
    this.light(slab);
    slab.tiltVX += clamp(slab.drawY - hand.y, -0.5, 0.5) * 5 * force;
    slab.tiltVY -= clamp(slab.drawX - hand.x, -0.5, 0.5) * 5 * force;
    this.tell({ what: "press", slab, force });
    this.rockRound(slab, 0.5 * force);
  }
  private leave({ key, slab }: Hand): void {
    if (slab === null) return;
    if (slab.player === key) this.letPlay(slab);
    slab.keep = 0.5;
  }
  private rockRound(slab: Slab, force: number): void {
    for (const [dx, dy] of NEIGHBOURS) {
      const next = this.slabAt(slab.x + dx, slab.y + dy);
      if (next !== null && next.held === null)
        this.knock(next, dx, dy, force * 0.55);
    }
  }
  /** Knocked from one side: that edge dips, and the slab rocks and settles. */
  private knock(slab: Slab, dx: number, dy: number, force: number): void {
    const k = 2.6 * force * (this.still ? 0.2 : 1);
    slab.tiltVX += dy * k;
    slab.tiltVY -= dx * k;
  }

  // Time

  /** Step by `dt` seconds. False once nothing moves, and then there is nothing to draw: under a finger that
   * keeps still too. */
  step(dt: number): boolean {
    const n = Math.max(1, Math.ceil(dt * 120));
    for (let i = 0; i < n; i += 1) this.tick(dt / n);
    return this.awake > 0;
  }

  private tick(dt: number): void {
    this.time += dt;
    let busy = this.skims.length > 0;
    this.skims = this.skims.filter((skim) => this.runOn(skim, dt));
    busy = this.table.step(dt, this.still) || busy;
    const nights = Math.floor(this.table.shown + 0.5);
    if (nights !== this.nights) this.tell({ what: "night", shown: nights });
    this.nights = nights;
    for (const slab of this.slabs) slab.wantsOnly = false;
    busy = this.herd.step(dt, this.scale) || busy;
    for (const slab of this.slabs) busy = this.settle(slab, dt) || busy;
    this.awake = busy ? LINGER : Math.max(0, this.awake - dt);
  }

  /** A flick, running on across the slabs. */
  private runOn(skim: Skim, dt: number): boolean {
    skim.x += skim.vx * dt;
    skim.y += skim.vy * dt;
    const slows = Math.exp(-dt * 1.9);
    skim.vx *= slows;
    skim.vy *= slows;
    const speed = Math.hypot(skim.vx, skim.vy);
    const slab = this.slabAt(skim.x, skim.y);
    if (slab !== null && slab !== skim.slab) {
      const force = clamp(speed / 9, 0.2, 1);
      this.knock(slab, skim.vx / speed, skim.vy / speed, force * 1.5);
      slab.glow = Math.max(slab.glow, 0.55 + 0.45 * force);
      slab.keep = 0.15;
      slab.fade = 1.9;
      this.tell({ what: "skim", slab, force });
    }
    skim.slab = slab;
    const overTable = Math.hypot(skim.x, skim.y) < 0.6;
    return speed >= 2.2 && (slab !== null || overTable);
  }

  /** One slab, on its way to rest. Whether it is still on it. */
  private settle(slab: Slab, dt: number): boolean {
    const { still } = this;
    let busy = false;
    let [leanX, leanY, sink] = [0, 0, 0];
    let [hz, damp] = [2.7, still ? 1 : 0.2];
    let touches = 0;
    for (const hand of this.hands.values()) {
      if (hand.mode !== "slab" || hand.slab !== slab) continue;
      touches += 1;
      leanX -= clamp(hand.y - slab.y, -0.5, 0.5) * 0.46;
      leanY += clamp(hand.x - slab.x, -0.5, 0.5) * 0.46;
    }
    if (touches > 0) {
      leanX = clamp(leanX / touches, -0.23, 0.23);
      leanY = clamp(leanY / touches, -0.23, 0.23);
      sink = -0.022 * Math.min(2, touches);
      [hz, damp] = [5.5, still ? 1 : 0.62];
      lit(slab);
    }
    if (slab.held !== null) {
      const hand = this.hands.get(slab.held);
      const pin = this.pinned?.slab === slab ? this.pinned : null;
      leanX = clamp((hand?.vy ?? 0) * 0.035, -0.5, 0.5) + (pin?.leanX ?? 0);
      leanY = clamp((hand?.vx ?? 0) * -0.035, -0.5, 0.5) + (pin?.leanY ?? 0);
      [hz, damp] = [2.6, still ? 1 : 0.5];
      lit(slab);
      slab.heldX = pin?.x ?? hand?.x ?? slab.x;
      slab.heldY = pin?.y ?? (hand === undefined ? slab.y : hand.y - hand.over);
      slab.heldSize = pin?.size ?? hand?.big ?? 1.3;
    }
    const before = Math.hypot(slab.tiltX, slab.tiltY);
    [slab.tiltX, slab.tiltVX] = spring(
      slab.tiltX,
      slab.tiltVX,
      leanX,
      hz,
      damp,
      dt,
    );
    [slab.tiltY, slab.tiltVY] = spring(
      slab.tiltY,
      slab.tiltVY,
      leanY,
      hz,
      damp,
      dt,
    );
    [slab.z, slab.zv] = spring(slab.z, slab.zv, sink, 6, 0.8, dt);
    [slab.yaw, slab.yawV] = spring(
      slab.yaw,
      slab.yawV,
      slab.held === null ? slab.set : 0,
      4,
      0.8,
      dt,
    );
    const tilt = Math.hypot(slab.tiltX, slab.tiltY);
    const speed = Math.hypot(slab.tiltVX, slab.tiltVY);
    const free = touches === 0 && slab.held === null;
    if (free && tilt < 0.012 && before >= 0.012 && speed > 0.45)
      this.tell({ what: "rock", slab, force: clamp(speed / 3, 0, 1) });

    if (slab.held !== null || slab.up > 0) {
      this.carry(slab, dt);
      // A slab held still is still: there is nothing to draw until the hand moves.
      busy =
        slab.held === null ||
        Math.abs(slab.upV) + Math.abs(slab.flipV) > 0.004 ||
        Math.abs(slab.up - 1) + Math.abs(slab.flip - slab.flipTo) > 0.002;
    }
    const up = Math.max(0, slab.up);
    slab.drawX = slab.x + (slab.heldX - slab.x) * up;
    slab.drawY = slab.y + (slab.heldY - slab.y) * up;
    slab.size = SLAB + (slab.heldSize - SLAB) * up;

    if (slab.player !== null) {
      busy = busy || Math.abs(slab.to - slab.at) > 0.001 || slab.settle > 0.001;
      slab.at = ease(slab.at, slab.to, 26, dt);
      slab.settle = ease(slab.settle, 0, 16, dt);
    } else if (slab.at < 1) {
      // The rest of the squares, quick at first and slower near the end.
      slab.at = Math.min(
        1,
        slab.at + dt * (still ? 9 : 0.7 + (1 - slab.at) * 1.6),
      );
      busy = true;
    } else if (slab.settle < 1) {
      slab.settle = Math.min(1, slab.settle + dt * 2.4);
      busy = true;
    }

    slab.keep -= dt;
    if (free && slab.glow > 0) {
      if (slab.keep < 0) slab.glow *= Math.exp(-dt * slab.fade);
      // Once it shows no more than it would at rest there is nothing left to fade.
      if (slab.keep < 0 && slab.glow <= Math.max(0.01, this.atRest))
        slab.glow = 0;
      busy = true;
    }
    // A slab whose page has not come is one of the oldest, which the table comes to last.
    const { tile } = slab;
    slab.here =
      tile === null || slab.held !== null
        ? 1
        : clamp((this.table.shown - (tile.number - 1) - 0.25) / 0.5, 0, 1);
    const alone = slab.wantsOnly ? 1 : 0;
    if (Math.abs(alone - slab.alone) > 0.004) {
      slab.alone = ease(slab.alone, alone, 11, dt);
      busy = true;
    } else slab.alone = alone;
    const want =
      tile === null
        ? 0
        : Math.max(this.atRest, slab.glow, tile.number === this.nights ? 1 : 0);
    if (Math.abs(want - slab.colour) > 0.002) {
      slab.colour = ease(slab.colour, want, 13, dt);
      busy = true;
    } else slab.colour = want;

    const moves =
      speed > 0.006 ||
      Math.abs(slab.tiltX - leanX) + Math.abs(slab.tiltY - leanY) > 0.0009 ||
      Math.abs(slab.zv) > 0.001 ||
      Math.abs(slab.yawV) > 0.001;
    if (!moves && free) slab.tiltX = slab.tiltY = slab.tiltVX = slab.tiltVY = 0;
    return busy || moves;
  }

  /** In the hand, or on its way home, where it lands once. */
  private carry(slab: Slab, dt: number): void {
    const { still } = this;
    const held = slab.held !== null;
    [slab.up, slab.upV] = spring(
      slab.up,
      slab.upV,
      held ? 1 : 0,
      held ? 3.2 : 2.5,
      still ? 1 : held ? 0.78 : 0.72,
      dt,
    );
    if (!held && slab.up <= 0.001) {
      const force = clamp(-slab.upV / 9, 0, 1);
      slab.up = slab.upV = slab.flip = slab.flipV = slab.flipTo = 0;
      this.tell({ what: "land", slab, force });
      this.rockRound(slab, 1.2 * force);
      if (!still) {
        slab.tiltVX += lot(slab.x, slab.y, 7) * 5 * force;
        slab.tiltVY += lot(slab.x, slab.y, 8) * 5 * force;
      }
      return;
    }
    [slab.flip, slab.flipV] = spring(
      slab.flip,
      slab.flipV,
      slab.flipTo,
      1.9,
      still ? 1 : 0.72,
      dt,
    );
  }
}

function lit(slab: Slab): void {
  slab.glow = 1;
  slab.keep = 0.5;
  slab.fade = 1.25;
}

function newSlab(x: number, y: number): Slab {
  const set = lot(x, y, 3) * 0.018;
  return {
    x,
    y,
    tile: null,
    levelX: lot(x, y, 1) * 0.016,
    levelY: lot(x, y, 2) * 0.016,
    set,
    tiltX: 0,
    tiltY: 0,
    tiltVX: 0,
    tiltVY: 0,
    z: 0,
    zv: 0,
    yaw: set,
    yawV: 0,
    at: 1,
    to: 1,
    settle: 1,
    player: null,
    glow: 0,
    keep: 0,
    fade: 1.25,
    colour: 0,
    held: null,
    up: 0,
    upV: 0,
    heldX: x,
    heldY: y,
    heldSize: SLAB,
    drawX: x,
    drawY: y,
    size: SLAB,
    flip: 0,
    flipV: 0,
    flipTo: 0,
    flippedAt: -9,
    here: 1,
    only: 0,
    wantsOnly: false,
    alone: 0,
    ringed: false,
  };
}

/** How many of a puzzle's squares are in at `at`. */
export const placedAt = (tile: CrewTile, at: number): number =>
  Math.round(clamp(at, 0, 1) * tile.order.length);
