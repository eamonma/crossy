// The way into air hockey (design/crews/AIR-HOCKEY.md): the floor makes the first move, in answer to a flick of its
// glass. A piece of the rink's wall is up wherever that meets the edge of the screen, until the wall is whole; and an
// animal comes to the table with two mallets and stands behind the far one. What to do next is a thing in plain sight, a
// mallet to be taken. The twin of the iPhone's FloorMallets and HockeyDoor. Pure.
import type { Side, XY } from "@crossy/air-hockey";
import { toFloor, toScreen } from "../camera";
import type { Crystal, Sizes } from "../crystal";
import type { FloorChair } from "../look";
import { clamp, mix, smooth } from "../math";
import { swept } from "../motion";
import type { Animal } from "../things";
import type { View } from "../view";
import type { World } from "../world";
import { Fence, outside } from "./fence";
import type { Edge } from "./fence";
import { Flick } from "./flick";
import {
  GROUND,
  MALLET,
  STANDS_PX,
  edgeOf,
  rinkView,
  standsAt,
} from "./geometry";
import type { Stands } from "./geometry";
import { KNOB, STAND } from "./shapes";

/** The floor it is all on. */
export interface Floor {
  readonly view: View;
  readonly world: World;
  readonly crystal: Crystal;
  chairs(): readonly FloorChair[];
  /** How large the glass is while nobody plays. */
  sizes(): Sizes;
  /** The table's radius with everything in sight, up and down. */
  table(): { readonly up: number; readonly down: number };
  /** Nothing is played, and the table is down and not turned. */
  isQuiet(): boolean;
  /** How far all the squares together make a picture, which everything else makes room for. */
  picture(): number;
  /** An animal has its porcelain, and is seen. */
  canStand(kind: string): boolean;
}

export type DoorTold =
  /** The glass has met the wall: -1 the left one, 1 the right one, 0 an end. */
  | { readonly what: "wall"; readonly force: number; readonly side: number }
  /** The mallets are out, and stay. */
  | { readonly what: "out" };

/** The two mallets as furniture of the crew's table. */
interface Mallets {
  /** Whoever brought them, and stands behind the far one. */
  bearer: string | null;
  /** How much of them has come up out of the floor, and whether they are to be there. */
  there: number;
  stays: boolean;
  /** How far they have gone from beside the table to the ends of the wall. */
  ready: number;
  isReady: boolean;
  /** The animal on its way with them: so many seconds of it, and from where. */
  coming: { time: number; readonly from: XY; readonly far: number } | null;
  /** How far each has been put down. */
  put: Record<Side, number>;
  /** Whoever brought them stands in place. */
  isHome: boolean;
  /** How much the reader's gives under a hand. */
  lift: number;
  isPressed: boolean;
}
const stood = (over: Partial<Mallets> = {}): Mallets => ({
  bearer: null,
  there: 1,
  stays: true,
  ready: 0,
  isReady: false,
  coming: null,
  put: { near: 1, far: 1 },
  isHome: false,
  lift: 0,
  isPressed: false,
  ...over,
});

/** How fast an animal comes with them, in pixels a second, the seconds a part of its way takes at least and at most, and
 * the seconds it takes to put one down. */
const COMES = { fast: 620, least: 0.35, most: 1.3, puts: 0.2 };

export class Door {
  /** There is air hockey here at all. Whoever turned it off has neither wall nor mallets. */
  isOn = false;
  /** The mallets have come to this person's tables in this browser, and stay. */
  isOut = false;
  readonly flick = new Flick();
  mallets: Mallets | null = null;
  fence: Fence | null = null;
  /** Somebody has flicked it, and the mallets have still to come. */
  private isInvited = false;
  /** Seconds, by whoever keeps the time: nothing is drawn while nothing moves, so frames cannot be counted. */
  private now = 0;
  private places: Readonly<Record<Side, XY>> | null = null;

  constructor(
    private readonly floor: Floor,
    private readonly tell: (told: DoorTold) => void,
  ) {
    floor.crystal.edge = (size) => this.turnsBack(size);
  }

  /** The floor is seen with a way in, or none. `isOut` for somebody the mallets have come to before. */
  open(isOn: boolean, isOut: boolean): void {
    this.isOn = isOn;
    this.isOut = isOut;
    this.isInvited = false;
    this.fence = null;
    this.refit();
    if (!isOn || !isOut) this.forget();
    // They come up out of the floor, and are not suddenly there.
    else this.mallets ??= stood({ there: this.floor.world.still ? 1 : 0 });
  }
  /** The puzzles or the chairs are others. */
  replace(): void {
    this.places = null;
  }
  /** The screen is another size. */
  refit(): void {
    this.places = null;
    this.fence = null;
    if (this.mallets !== null) this.mallets.isReady = false;
  }
  forget(): void {
    this.dismiss();
    this.mallets = null;
  }
  /** The rink goes down, and they are by the table from now on, or gone where they are not to stay. */
  returns(): void {
    const bearer = this.mallets?.bearer ?? null;
    this.mallets = this.isOn && this.isOut ? stood({ bearer }) : null;
  }

  // Whoever brings them

  get bearer(): Animal | null {
    const kind = this.mallets?.bearer ?? null;
    return kind === null
      ? null
      : (this.floor.world.herd.animals.get(kind) ?? null);
  }
  /** It is let go, and walks home by itself. */
  dismiss(): void {
    const { bearer } = this;
    if (bearer !== null)
      Object.assign(bearer, { post: null, led: false, base: 0 });
  }
  /** The one who breaks the ice, if this crew has earned it, and whoever is nearest the table if not. */
  private whoBrings(isSeen: (one: Animal) => boolean): Animal | null {
    const { herd } = this.floor.world;
    const here = [...herd.animals.values()].filter(
      (one) =>
        one.home !== null && one !== herd.rides && !one.slides && isSeen(one),
    );
    const far = (one: Animal): number => Math.hypot(one.x, one.y);
    return (
      here.find((one) => one.kind === "ice-breaker") ??
      here.reduce<Animal | null>(
        (best, one) => (best === null || far(one) < far(best) ? one : best),
        null,
      )
    );
  }
  private readonly isUp = (one: Animal): boolean =>
    one.here > 0.5 && this.floor.canStand(one.kind);
  /** The glass has been let go, at so many seconds. A flick is all the asking there is. */
  letsGo(when: number): void {
    const flicked = this.isOn && this.flick.leaves(when);
    if (!flicked) this.flick.goesOn = false;
    if (flicked && this.mallets === null) this.isInvited = true;
  }

  // Where they stand

  private get width(): number {
    const { view, world } = this.floor;
    return world.herd.width(view.cam.s);
  }
  private get placed(): Readonly<Record<Side, XY>> {
    const { view, world } = this.floor;
    return (this.places ??= standsAt({
      frame: view.frame,
      whole: view.whole,
      slabs: world.slabs,
      chairs: this.floor.chairs(),
      table: this.floor.table(),
      animal: world.herd.width(view.whole.s) * view.whole.s,
    }));
  }
  private levelAt({ x, y }: XY): number {
    return this.floor.world.slabAt(x, y) === null ? GROUND : 0;
  }
  besideTable(side: Side): Stands {
    const at = this.placed[side];
    const size =
      (STANDS_PX / this.floor.view.whole.s) *
      Math.max(0.001, 1 - this.floor.picture() * 1.2);
    return { ...at, z: this.levelAt(at), size };
  }
  get edge(): Edge {
    const { frame, whole } = this.floor.view;
    return edgeOf(frame, whole);
  }
  /** At the ends of the wall that has shown itself, as large on the screen as in play. */
  private atItsEnd(side: Side): Stands {
    const { frame, cam } = this.floor.view;
    const { middle, half } = this.edge;
    const size = (MALLET * rinkView(frame).cam.s) / cam.s;
    const out = half.y - size - 12 / cam.s;
    const at = {
      x: middle.x,
      y: middle.y + (side === "near" ? out : -out),
    };
    return { ...at, z: this.levelAt(at), size };
  }
  /** Where the glass lies in front of the reader's. */
  get beforeMine(): XY {
    const { x, y, size } = this.atItsEnd("near");
    const { view, crystal } = this.floor;
    const glass = crystal.size(this.floor.sizes());
    return { x, y: y - size - glass - 10 / view.cam.s };
  }
  /** Behind the far one, facing the reader; or on it, at the end of the rink. */
  private behind(far: Stands): XY {
    const ready = this.mallets?.ready ?? 0;
    const back = -(far.size + this.width * 0.05);
    return { x: far.x, y: far.y + mix(back, far.size * 0.22, ready) };
  }

  /** A mallet as it is now, by the table, in an animal's care, or at the end of the wall. */
  poseOf(side: Side): Stands | null {
    const now = this.mallets;
    if (now === null) return null;
    let pose = this.besideTable(side);
    if (now.ready > 0)
      pose = between(pose, this.atItsEnd(side), swept(now.ready));
    const { bearer } = this;
    if (now.put[side] < 1 && bearer !== null) {
      // Pushed along before whoever brings it, who is seen over it, the reader's on top.
      const { size } = pose;
      const over = side === "near" ? KNOB * size * 0.7 : 0;
      const held = {
        x: bearer.x,
        y: bearer.y + size + this.width * 0.05,
        z: (bearer.base + bearer.high) * 0.5 + over,
        size,
      };
      pose = between(held, pose, smooth(0, 1, now.put[side]));
    }
    const gone = 1 - smooth(0, 1, now.there);
    const lift = side === "near" ? now.lift * pose.size * 0.16 : 0;
    return { ...pose, z: pose.z - gone * (KNOB * pose.size + 0.05) + lift };
  }
  /** Something is on the far one, which has no knob then. */
  get isStoodOn(): boolean {
    const now = this.mallets;
    return now !== null && now.ready > 0.6 && now.bearer !== null;
  }
  /** What it carries is before this one. */
  carries(kind: string): boolean {
    return this.mallets?.coming != null && this.mallets.bearer === kind;
  }
  /** Whether a point of the screen is on the reader's mallet. */
  isMine(x: number, y: number): boolean {
    const now = this.mallets;
    if (now === null || now.put.near < 1 || now.there < 1) return false;
    if (this.floor.world.up !== null) return false;
    const pose = this.poseOf("near")!;
    const { frame, cam } = this.floor.view;
    const at = toScreen(frame, cam, { ...pose, z: pose.z + pose.size * 0.2 });
    return Math.hypot(x - at.x, y - at.y) < Math.max(24, pose.size * at.s + 5);
  }
  press(isDown: boolean): void {
    if (this.mallets !== null) this.mallets.isPressed = isDown;
  }

  // Time

  /** So many seconds of it, at `now` by a clock. False once nothing of it moves. */
  step(seconds: number, now: number): boolean {
    this.now = now;
    const n = Math.max(1, Math.ceil(seconds * 120));
    let busy = false;
    for (let i = 0; i < n; i += 1) {
      busy = this.stepMallets(seconds / n) || busy;
      busy = this.stepFence(seconds / n) || busy;
    }
    return busy;
  }
  private stepMallets(dt: number): boolean {
    if (this.isInvited && this.canCome) this.comes();
    if (this.mallets === null) return false;
    let busy = this.comeAlong(dt);
    const now = this.mallets;
    const { still } = this.floor.world;
    const go = (v: number, to: number, seconds: number): number => {
      if (v === to) return v;
      busy = true;
      if (still) return to;
      const by = dt / seconds;
      return to > v ? Math.min(to, v + by) : Math.max(to, v - by);
    };
    now.there = go(now.there, now.stays ? 1 : 0, 0.35);
    now.ready = go(now.ready, now.isReady ? 1 : 0, 0.6);
    now.lift = go(now.lift, now.isPressed ? 1 : 0, 0.09);
    if (!now.stays && now.there === 0) {
      this.forget();
      return true;
    }
    return this.keepHome() || busy;
  }
  /** The glass is at rest, nobody holds anything, and where they are to stand is there to be seen. */
  private get canCome(): boolean {
    const { crystal, world, view } = this.floor;
    if (!crystal.still || world.up !== null || world.falling !== null)
      return false;
    if (!this.floor.isQuiet()) return false;
    const { w, h } = view.frame;
    return (["near", "far"] as const).every((side) => {
      const p = toScreen(view.frame, view.cam, this.besideTable(side));
      return p.x > 20 && p.y > 40 && p.x < w - 20 && p.y < h - 40;
    });
  }
  private takes(far: number): number {
    const { s } = this.floor.view.cam;
    return clamp((far * s) / COMES.fast, COMES.least, COMES.most);
  }
  private comes(): void {
    this.isInvited = false;
    const who = this.whoBrings(this.isUp);
    const { still } = this.floor.world;
    const now = stood({ bearer: who?.kind ?? null });
    this.mallets = now;
    if (!still && who === null) now.there = 0;
    if (!still && who !== null) {
      const from = { x: who.x, y: who.y };
      const to = this.firstStop;
      now.put = { near: 0, far: 0 };
      now.coming = {
        ...{ time: 0, from },
        far: this.takes(Math.hypot(from.x - to.x, from.y - to.y)),
      };
      Object.assign(who, { led: true, slides: false, vx: 0, vy: 0 });
    } else this.isThere();
  }
  private isThere(): void {
    if (this.isOut) return;
    this.isOut = true;
    this.tell({ what: "out" });
  }
  /** Beside the reader's, where the animal is when it puts that down. */
  private get firstStop(): XY {
    const { x, y, size } = this.besideTable("near");
    return { x: x - size * 0.6, y: y - size - this.width * 0.05 };
  }
  /** Whoever brings them hops to the reader's side, puts one down, goes round the table and stands behind the other. */
  private comeAlong(dt: number): boolean {
    const now = this.mallets!;
    const { coming } = now;
    if (coming === null) return false;
    const who = this.bearer;
    if (who === null || who.home === null || who.slides) {
      // It has been knocked off its way, or has gone: both are where they were to be.
      Object.assign(now, { coming: null, put: { near: 1, far: 1 } });
      this.isThere();
      return true;
    }
    coming.time += dt;
    const { puts } = COMES;
    const { view } = this.floor;
    const { frame, cam } = view;
    const [first, last] = [
      this.firstStop,
      this.behind(this.besideTable("far")),
    ];
    // Round the table, and not over it.
    const from = Math.atan2(first.y, first.x);
    const [r0, r1] = [Math.hypot(first.x, first.y), Math.hypot(last.x, last.y)];
    let turns = Math.atan2(last.y, last.x) - from;
    turns -= Math.round(turns / (2 * Math.PI)) * 2 * Math.PI;
    const round = this.takes((Math.abs(turns) * (r0 + r1)) / 2);
    let goes = true;
    if (coming.time < coming.far) {
      const e = smooth(0, 1, coming.time / coming.far);
      who.x = mix(coming.from.x, first.x, e);
      who.y = mix(coming.from.y, first.y, e);
    } else {
      const since = coming.time - coming.far;
      now.put.near = Math.min(1, since / puts);
      const t = clamp((since - puts) / round, 0, 1);
      goes = t > 0 && t < 1;
      const e = smooth(0, 1, t);
      const [angle, r] = [from + turns * e, mix(r0, r1, e)];
      // It never goes out of view on the way.
      const seen = toScreen(frame, cam, {
        x: Math.cos(angle) * r,
        y: Math.sin(angle) * r,
      });
      const room = STANDS_PX + 10;
      const x = clamp(seen.x, room, frame.w - room);
      const at = toFloor(frame, cam, x, seen.y);
      [who.x, who.y] = [at.x, at.y];
      if (t >= 1) now.put.far = Math.min(1, (since - puts - round) / puts);
      if (now.put.near >= 1) this.isThere();
    }
    if (goes && who.high <= 0.001)
      who.highV = Math.sqrt(2 * 13 * this.width * 0.13);
    if (now.put.far >= 1) {
      now.coming = null;
      now.isHome = true;
    }
    return true;
  }
  /** It stands behind the far one, and comes back there on its own feet whenever it has been anywhere else. */
  private keepHome(): boolean {
    const now = this.mallets!;
    if (now.coming !== null) return false;
    const { world } = this.floor;
    if (this.bearer === null) {
      // Where the mallets were here before anybody was, it is behind them from the first it is seen.
      const who = this.whoBrings(() => true);
      if (who === null) return false;
      [now.bearer, now.isHome] = [who.kind, !this.isUp(who)];
    }
    const who = this.bearer!;
    // Its puzzle has gone, and it with that.
    if (who.home === null) {
      Object.assign(who, { post: null, led: false, base: 0 });
      now.bearer = null;
      return false;
    }
    const far = this.poseOf("far")!;
    const spot = this.behind(far);
    who.post = spot;
    const isAway = who === world.herd.rides || who.slides;
    if (isAway) now.isHome = false;
    else if (world.still || Math.hypot(who.x - spot.x, who.y - spot.y) < 0.004)
      now.isHome = true;
    who.led = now.isHome;
    if (now.isHome) [who.x, who.y] = [spot.x, spot.y];
    const stands = Math.max(0, far.z + STAND * far.size);
    who.base = now.isHome && now.ready > 0 ? mix(0, stands, now.ready) : 0;
    return !now.isHome;
  }

  // The wall shows itself

  /** The glass goes on by a flick, and the wall is there for it. With less motion nothing answers. */
  private get answers(): boolean {
    return this.isOn && this.flick.goesOn && !this.floor.world.still;
  }
  private fenceUp(edge: Edge): Fence {
    return (this.fence ??= new Fence(edge.middle, edge.half));
  }
  /** Its rim has met the wall that comes up for it. More of its speed comes back than from the floor's own edge. */
  private turnsBack(size: number): boolean {
    if (!this.answers) return false;
    const { crystal, view } = this.floor;
    const { edge } = this;
    const { far, way } = outside(edge, crystal, size);
    const into = crystal.vx * way.x + crystal.vy * way.y;
    if (far <= 0 || into <= 0) return true;
    const back = Math.min(far, into * 0.02);
    crystal.x -= way.x * back;
    crystal.y -= way.y * back;
    crystal.vx -= way.x * into * 1.6;
    crystal.vy -= way.y * into * 1.6;
    this.meets(
      edge,
      { x: crystal.x + way.x * size, y: crystal.y + way.y * size },
      clamp((into * view.cam.s) / 1500, 0.15, 1),
    );
    return true;
  }
  private meets(edge: Edge, p: XY, force: number): void {
    const fence = this.fenceUp(edge);
    fence.raise(p);
    const side = p.x - fence.middle.x;
    const isSide = Math.abs(side) > fence.half.x * 0.8;
    this.tell({ what: "wall", force, side: isSide ? Math.sign(side) : 0 });
    if (!fence.isWhole || fence.isAnswered) return;
    // It is whole: the mallets go to its ends, and the glass to lie before the reader's.
    fence.isAnswered = true;
    this.isInvited = false;
    if (this.mallets === null)
      this.mallets = stood({
        ...{ there: 0, ready: 1 },
        bearer: this.whoBrings(this.isUp)?.kind ?? null,
      });
    else if (this.mallets.coming !== null) {
      Object.assign(this.mallets, { coming: null, put: { near: 1, far: 1 } });
      this.isThere();
    }
    this.mallets.isReady = this.mallets.stays = true;
    const { x, y } = this.beforeMine;
    this.floor.crystal.goTo(x, y);
  }
  private stepFence(dt: number): boolean {
    const { crystal, world, view } = this.floor;
    if (this.answers && !crystal.held && !crystal.home) {
      // A moment before the glass is there the wall is.
      const { edge } = this;
      const size = crystal.size(this.floor.sizes());
      const { far, way } = outside(edge, crystal, size);
      const into = crystal.vx * way.x + crystal.vy * way.y;
      if (into * view.cam.s > 60 && far < 0 && -far / into < 0.17)
        this.fenceUp(edge).expect({
          x: crystal.x + (crystal.vx * -far) / into,
          y: crystal.y + (crystal.vy * -far) / into,
        });
    }
    const { fence } = this;
    if (fence === null) return false;
    const busy = fence.step(dt);
    if (fence.isDown) {
      this.fence = null;
      return true;
    }
    if (fence.isSinking) return busy;
    if (!crystal.still || world.up !== null || world.falling !== null) {
      fence.restsSince = null;
      return busy;
    }
    const mine = this.beforeMine;
    if (
      fence.isAnswered &&
      Math.hypot(crystal.x - mine.x, crystal.y - mine.y) > 0.02
    ) {
      // Flicked again it comes back to its place, and brought to a puzzle it is the reading glass.
      if (this.flick.goesOn && !crystal.home) crystal.goTo(mine.x, mine.y);
      else this.sinks(fence);
      return true;
    }
    fence.restsSince ??= this.now;
    if (this.now - fence.restsSince <= fence.holds) return busy;
    this.sinks(fence);
    return true;
  }
  private sinks(fence: Fence): void {
    fence.sink();
    if (!fence.isAnswered) return;
    const { crystal, world } = this.floor;
    if (this.mallets !== null) {
      this.mallets.isReady = false;
      this.mallets.stays = this.isOut;
    }
    const mine = this.beforeMine;
    if (Math.hypot(crystal.x - mine.x, crystal.y - mine.y) >= 0.05) return;
    const slab = world.nearest(crystal.x, crystal.y);
    if (slab !== null) crystal.goTo(slab.x, slab.y);
  }
  /** When something is to move again though nothing does now, by the clock that is kept for it. */
  get wakesAt(): number | null {
    const { fence } = this;
    if (fence === null || fence.isSinking || fence.restsSince === null)
      return null;
    return fence.restsSince + fence.holds + 0.001;
  }
}

const between = (a: Stands, b: Stands, e: number): Stands => ({
  x: mix(a.x, b.x, e),
  y: mix(a.y, b.y, e),
  z: mix(a.z, b.z, e),
  size: mix(a.size, b.size, e),
});
