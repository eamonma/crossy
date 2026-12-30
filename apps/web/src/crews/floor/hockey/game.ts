// Air hockey on the crew's floor while its wall is up (design/crews/AIR-HOCKEY.md). The wall comes up round a part of the
// puzzles, the table goes down until its top is level with the ice, and the glass is the puck. When the wall goes down
// again everything is where it was. The twin of the iPhone's FloorHockey. Pure.
import { NUMBERS, wayOf } from "@crossy/air-hockey";
import type { Side, XY } from "@crossy/air-hockey";
import { toFloor, toScreen } from "../camera";
import type { Camera } from "../camera";
import { clamp, mix, smooth } from "../math";
import { ease, swept } from "../motion";
import { SEAT, TABLE_TOP } from "../tabletop";
import type { Animal } from "../things";
import type { Door, Floor } from "./door";
import { CELLS } from "./fence";
import {
  CORNER,
  HALF,
  ICE,
  MALLET,
  PUCK,
  placeOf,
  pointOf,
  rinkView,
} from "./geometry";
import type { Stands } from "./geometry";
import type { Aim } from "./hand";
import { Match } from "./match";
import type { MatchTold, Stopped } from "./match";
import { STAND } from "./shapes";

/** Seconds it takes to come, to go, and for either with less motion. */
const TAKES = { up: 0.95, down: 0.8, calm: 0.5 };

/** Something on the screen: where, how large in pixels, and how high it stands on the floor. */
interface Seen extends XY {
  readonly px: number;
  readonly z: number;
}
/** Everything as it was, to come back to. */
interface Was {
  cam: Camera;
  isNear: boolean;
  glass: XY & { readonly z: number };
  /** The glass's radius and the table's, in pixels. */
  glassPx: number;
  tablePx: number;
  /** Where each mallet stood, or is to stand again. Null for one that comes up out of the ice. */
  mallets: Record<Side, Seen | null>;
}
/** A wall that had shown itself: its middle and half its sides on the screen, and its height all round. */
interface Stood {
  readonly at: XY;
  readonly half: XY;
  readonly heights: Float32Array;
}
/** The rink as it is drawn: its middle, half its sides, and how large everything of it is beside its own size. */
export interface RinkStands {
  readonly middle: XY;
  readonly half: XY;
  readonly corner: number;
  readonly size: number;
}
export interface Heights {
  readonly wall: Float32Array;
  /** What of it stands in the two goals, which it has none of in play. */
  readonly gaps: Float32Array;
}
const all = (v: number): Float32Array => new Float32Array(CELLS).fill(v);
const NO_WALL = all(0);

export type GameTold =
  | MatchTold
  /** Everything is as it was, and the table is up. */
  | { readonly what: "gone" };

export class Game {
  match: Match;
  /** The animal at the far end, by its title. Null on a floor with none, where the mallet plays by itself. */
  kind: string | null;
  isLeaving = false;
  /** Whose goal has just been scored in, and how much of that is still seen. */
  lit: { readonly side: Side; readonly much: number } | null = null;
  /** The view with all of the rink in it. */
  view: Camera;
  /** Where the mallet is to be on the screen once the wall is up. */
  aim: Aim | null = null;
  private readonly was: Was;
  private readonly stood: Stood | null;
  private readonly calm: boolean;
  /** How far it has come, 0 to 1. */
  private along = 0;
  /** Where the animal was from the far mallet, in pixels. */
  private animalFrom: XY = { x: 0, y: 0 };
  /** Whoever has just got off the far mallet, and how much is there of that one and of whoever is on it now. */
  private off: { readonly kind: string; much: number } | null = null;
  private on = 1;
  /** The others, who are not there while the wall is up. */
  private others = 1;
  /** The glass in a hand, or on its way back from there. */
  private taken: XY | null = null;
  private isTaken = false;

  constructor(
    private readonly floor: Floor,
    private readonly door: Door,
    private readonly tell: (told: GameTold) => void,
    seed: number,
    again: Stopped | null,
  ) {
    const { view, world, crystal } = floor;
    this.calm = world.still;
    const [near, far] = [door.poseOf("near"), door.poseOf("far")];
    const bearer = door.bearer?.kind ?? null;
    const player = this.whoPlays(again?.kind ?? bearer);
    this.kind = player?.kind ?? null;
    this.match = new Match(wayOf(this.kind ?? ""), seed);
    // It goes on where it was, unless whoever that was against is no longer here.
    if (again !== null && again.kind === this.kind) {
      this.match = again.match;
      this.match.isHandDown = false;
      this.match.stop();
    }
    const { cam } = view;
    const sizes = floor.sizes();
    this.was = {
      cam,
      isNear: view.near,
      glass: { x: crystal.x, y: crystal.y, z: crystal.z },
      glassPx: crystal.size(sizes) * cam.s,
      tablePx: sizes.table * cam.s,
      mallets: { near: this.seen(near), far: this.seen(far) },
    };
    this.view = rinkView(view.frame).cam;
    const { fence } = door;
    this.stood =
      fence === null
        ? null
        : {
            at: toScreen(view.frame, cam, fence.middle),
            half: { x: fence.half.x * cam.s, y: fence.half.y * cam.s },
            heights: fence.profile,
          };
    door.dismiss();
    if (player !== null && far !== null)
      this.animalFrom = {
        x: (player.x - far.x) * cam.s,
        y: (player.y - far.y - far.size * 0.22) * cam.s,
      };
    else if (player !== null) this.animalFrom = { x: player.x, y: player.y };
    if (player !== null) {
      Object.assign(player, { slides: false, led: true });
      if (!this.calm) player.highV = 3.4;
    }
  }
  private seen(pose: Stands | null): Seen | null {
    if (pose === null) return null;
    const { frame, cam } = this.floor.view;
    const { x, y } = toScreen(frame, cam, pose);
    return { x, y, px: pose.size * cam.s, z: pose.z };
  }

  // How far everything has come

  /** The wall is up and the game is on. */
  get isUp(): boolean {
    return this.along >= 1 && !this.isLeaving;
  }
  /** With less motion nothing moves: all of it fades out, and in again. */
  private amount(v: number): number {
    return this.calm ? (this.along >= 0.5 ? 1 : 0) : v;
  }
  get viewed(): number {
    return this.amount(swept(clamp(this.along / 0.92, 0, 1)));
  }
  /** How much there is of the ice, the wall and the mallets. */
  get iced(): number {
    return this.amount(smooth(0, 0.62, this.along));
  }
  get walled(): number {
    return this.amount(smooth(0.3, 1, this.along));
  }
  private get malleted(): number {
    return this.amount(smooth(0.5, 1, this.along));
  }
  /** How far the light over it has become its own. */
  get lighted(): number {
    return this.calm ? this.viewed : smooth(0.1, 1, this.along);
  }
  /** How much of the picture has faded into the ground. */
  get veil(): number {
    return this.calm ? smooth(0, 1, 1 - Math.abs(2 * this.along - 1)) : 0;
  }
  /** How far under the ice the glass is, 0 to 1. */
  get down(): number {
    const { z } = this.match.shown.glass;
    return clamp(-z / NUMBERS.match.deep, 0, 1) * this.viewed;
  }

  // Where everything is

  /** The middle of a mallet's foot, from where it stood to where it plays. */
  poseOf(side: Side): Stands {
    const { shown } = this.match;
    const on = placeOf(side === "near" ? shown.mine : shown.theirs);
    const from = this.was.mallets[side];
    const e = this.viewed;
    if (from === null || e >= 1)
      return { ...on, z: ICE - (1 - this.malleted) * 0.24, size: MALLET };
    // On the screen it goes evenly from the one to the other, however the view goes.
    const { frame, cam } = this.floor.view;
    const to = toScreen(frame, this.view, { ...on, z: ICE });
    const z = mix(from.z, ICE, e);
    const at = toFloor(
      frame,
      cam,
      mix(from.x, to.x, e),
      mix(from.y, to.y, e),
      z,
    );
    return { ...at, z, size: mix(from.px, MALLET * this.view.s, e) / cam.s };
  }
  /** How much of a mallet is there, for what it keeps from the light. */
  thereOf(side: Side): number {
    return this.was.mallets[side] === null ? this.malleted : 1;
  }
  /** A wall that had shown itself stands on the screen where it was while the floor comes nearer under it. */
  get rink(): RinkStands {
    const { stood, viewed: e } = this;
    if (stood === null || e >= 1 || this.isLeaving)
      return { middle: { x: 0, y: 0 }, half: HALF, corner: CORNER, size: 1 };
    const { frame, cam } = this.floor.view;
    const to = toScreen(frame, this.view, { x: 0, y: 0 });
    const size = this.view.s / cam.s;
    return {
      middle: toFloor(
        frame,
        cam,
        mix(stood.at.x, to.x, e),
        mix(stood.at.y, to.y, e),
      ),
      half: {
        x: mix(stood.half.x, HALF.x * this.view.s, e) / cam.s,
        y: mix(stood.half.y, HALF.y * this.view.s, e) / cam.s,
      },
      corner: CORNER * size,
      size,
    };
  }
  get heights(): Heights {
    const { stood, walled } = this;
    if (stood === null || this.isLeaving)
      return { wall: all(walled), gaps: NO_WALL };
    const sinks = 1 - smooth(0, 0.7, this.along);
    return {
      wall: stood.heights.map((v) => Math.max(v, walled)),
      gaps: stood.heights.map((v) => v * sinks),
    };
  }
  /** The table, its radius in places and how far down it has gone for its top to be level with the ice. */
  get table(): { readonly radius: number; readonly sunk: number } {
    const { cam } = this.floor.view;
    const to = 0.4 * this.view.s;
    const radius = mix(this.was.tablePx, to, this.viewed) / cam.s;
    return {
      radius,
      sunk: this.iced * (radius * TABLE_TOP - ICE - 0.006),
    };
  }
  /** The glass's foot, and its radius. */
  get glass(): Stands {
    const { glass, glassPx } = this.was;
    const { cam } = this.floor.view;
    const { shown } = this.match;
    const at = this.taken ?? placeOf(shown.glass);
    const e = this.viewed;
    return {
      x: mix(glass.x, at.x, e),
      y: mix(glass.y, at.y, e),
      z: mix(glass.z, ICE + shown.glass.z / NUMBERS.rink.perPlace, e),
      size: mix(glassPx, PUCK * this.view.s, e) / cam.s,
    };
  }
  /** Something is on the far mallet, which has no knob then. */
  get isStoodOn(): boolean {
    return (
      this.kind !== null &&
      (this.was.mallets.far === null || this.viewed > 0.55)
    );
  }
  /** How much of an animal is there. While the wall is up only the one that plays is. */
  presence(kind: string): number {
    if (kind === this.kind) return this.on;
    return this.off?.kind === kind ? this.off.much : this.others;
  }

  // Who plays

  /** Everyone here who could have the far end, by their titles. */
  get players(): readonly string[] {
    return this.here.map((one) => one.kind);
  }
  private get here(): readonly Animal[] {
    return [...this.floor.world.herd.animals.values()].filter(
      (one) =>
        one.home !== null && one.here > 0.5 && this.floor.canStand(one.kind),
    );
  }
  private whoPlays(kind: string | null): Animal | null {
    const far = (one: Animal): number => Math.hypot(one.x, one.y);
    return (
      this.here.find((one) => one.kind === kind) ??
      this.here.reduce<Animal | null>(
        (best, one) => (best === null || far(one) < far(best) ? one : best),
        null,
      )
    );
  }
  private get player(): Animal | null {
    if (this.kind === null) return null;
    return this.floor.world.herd.animals.get(this.kind) ?? null;
  }
  /** Where the far mallet is on the screen while another animal may be chosen for it, and its radius there. */
  get farMallet(): { x: number; y: number; r: number } | null {
    if (!this.isUp || !this.match.canSeat || this.players.length === 0)
      return null;
    const { frame, cam } = this.floor.view;
    const at = toScreen(frame, cam, {
      ...placeOf(this.match.shown.theirs),
      z: ICE,
    });
    return { x: at.x, y: at.y, r: MALLET * cam.s };
  }
  /** This animal has the far end from here, in a new match. False in the middle of a point. */
  seat(kind: string): boolean {
    if (!this.isUp || kind === this.kind) return false;
    const next = this.here.find((one) => one.kind === kind);
    if (next === undefined || !this.match.seat(wayOf(kind))) return false;
    const was = this.player;
    if (this.kind !== null) this.off = { kind: this.kind, much: 1 };
    if (was !== null) was.highV = 2;
    this.kind = kind;
    this.on = 0;
    Object.assign(next, { slides: false, led: true });
    return true;
  }
  /** The match as it is, if there is one to go on with: it has begun, and nobody has won. */
  get stopped(): Stopped | null {
    const { match, kind } = this;
    return this.isLeaving || !match.hasBegun || match.winner !== null
      ? null
      : { kind, match };
  }

  // Under a hand

  /** The hand has the mallet here on the screen. */
  points(aim: Aim): void {
    if (!this.isUp) {
      this.aim = aim;
      return;
    }
    const { frame, cam } = this.floor.view;
    const at = pointOf(toFloor(frame, cam, aim.x, aim.y, ICE));
    const { mine } = this.match.shown;
    const isAway = aim.isFirst && Math.hypot(mine.x - at.x, mine.y - at.y) > 40;
    if (isAway) this.match.place(at);
    else this.match.point(at);
  }
  /** Whether the reader's mallet can be under this point of the screen, near enough. */
  isWithin(x: number, y: number): boolean {
    const { frame, cam } = this.floor.view;
    const p = placeOf(this.match.shown.mine);
    const at = toScreen(frame, cam, { ...p, z: ICE });
    return Math.hypot(at.x - x, at.y - y) < MALLET * cam.s * 1.1;
  }
  /** Whether a finger is on the glass as it lies still, to put it back in its seat. */
  isGlass(x: number, y: number): boolean {
    if (!this.isUp || !this.match.isStill) return false;
    const { frame, cam } = this.floor.view;
    const { glass } = this;
    const at = toScreen(frame, cam, { ...glass, z: ICE + PUCK * 0.4 });
    return Math.hypot(at.x - x, at.y - y) < 30;
  }
  slides(x: number, y: number): void {
    if (!this.isUp) return;
    const { frame, cam } = this.floor.view;
    const on = toFloor(frame, cam, x, y, ICE);
    const [w, h] = [HALF.x - PUCK, HALF.y - PUCK];
    this.taken = { x: clamp(on.x, -w, w), y: clamp(on.y, -h, h) };
    this.isTaken = true;
  }
  letsGo(): void {
    this.isTaken = false;
    if (this.taken === null) return;
    const { x, y } = this.taken;
    if (Math.hypot(x, y) < this.table.radius * 1.15) this.leave();
  }
  /** The wall goes down, and the glass goes home to its seat. */
  leave(): void {
    if (this.isLeaving) return;
    const { view } = this.floor;
    const { match, was } = this;
    this.taken ??= placeOf(match.shown.glass);
    this.isLeaving = true;
    this.isTaken = false;
    this.lit = null;
    // Home is its seat, wherever it was before.
    const { s } = was.cam;
    const { down } = this.floor.table();
    const radius = (down * view.whole.s) / s;
    was.glass = { x: 0, y: 0, z: radius * TABLE_TOP };
    was.glassPx = radius * SEAT * s;
    was.tablePx = radius * s;
    // The mallets are put back by the table.
    const { door } = this;
    door.fence = null;
    door.returns();
    was.mallets = {
      near: this.asSeen(door.poseOf("near")),
      far: this.asSeen(door.poseOf("far")),
    };
  }
  /** It is gone at once, with nothing seen of the way. */
  drop(): void {
    this.leave();
    this.along = 0;
    this.ends();
  }
  /** As it will be on the screen with the view as it was. */
  private asSeen(pose: Stands | null): Seen | null {
    if (pose === null) return null;
    const { cam } = this.was;
    const { x, y } = toScreen(this.floor.view.frame, cam, pose);
    return { x, y, px: pose.size * cam.s, z: pose.z };
  }

  /** The screen is another size. The rink stays the one it was. */
  refit(): void {
    const { view } = this.floor;
    this.view = rinkView(view.frame).cam;
    this.was.cam = view.whole;
    this.was.isNear = false;
    if (this.isUp) view.cam = this.view;
  }

  // Time

  /** One frame of it. False once nothing of it moves; `isOver` once there is nothing of it left. */
  step(dt: number): boolean {
    let busy = false;
    const { view, crystal } = this.floor;
    if (this.along < 1 || this.isLeaving) {
      busy = true;
      this.passes(dt);
      if (this.isOver) {
        this.ends();
        return true;
      }
      const { cam: from } = this.was;
      const { viewed: e, view: to } = this;
      view.cam = {
        x: mix(from.x, to.x, e),
        y: mix(from.y, to.y, e),
        s: from.s * (to.s / from.s) ** e,
      };
      if (this.aim !== null && !this.isLeaving) {
        // It is under the hand already when the wall is up.
        const { x, y } = this.aim;
        this.match.place(pointOf(toFloor(view.frame, to, x, y, ICE)));
      }
    } else if (this.taken === null) busy = this.match.advance(dt);
    else busy = this.goesBack(dt);
    this.hears();
    if (this.lit !== null) {
      busy = true;
      const much = this.lit.much - dt / 1.1;
      this.lit = much > 0 ? { ...this.lit, much } : null;
    }
    if (this.on < 1 || this.off !== null) {
      busy = true;
      this.on = Math.min(1, this.on + dt / 0.3);
      if (this.off !== null && (this.off.much -= dt / 0.35) <= 0.03) {
        const gone = this.floor.world.herd.animals.get(this.off.kind);
        if (gone !== undefined) Object.assign(gone, { led: false, base: 0 });
        this.off = null;
      }
    }
    this.leads(dt);
    const there = this.calm
      ? 1 - this.iced
      : this.isLeaving
        ? 1 - this.walled
        : 0;
    if (this.others !== there) {
      busy = true;
      this.others =
        this.calm || Math.abs(this.others - there) < 0.01
          ? there
          : ease(this.others, there, 9, dt);
    }
    // What is under it, and what light it has, goes by where it is.
    const { x, y } = this.glass;
    Object.assign(crystal, { x, y, vx: 0, vy: 0 });
    return busy;
  }
  private passes(dt: number): void {
    const takes = this.calm
      ? TAKES.calm
      : this.isLeaving
        ? TAKES.down
        : TAKES.up;
    const by = (this.isLeaving ? -dt : dt) / takes;
    this.along = clamp(this.along + by, 0, 1);
  }
  get isOver(): boolean {
    return this.isLeaving && this.along <= 0;
  }
  private ends(): void {
    const { player, floor, was } = this;
    if (player !== null) {
      Object.assign(player, { lean: 0, leanV: 0, base: 0, led: false });
    }
    floor.view.cam = was.isNear ? was.cam : floor.view.whole;
    floor.crystal.sitsDown();
    this.tell({ what: "gone" });
  }
  /** Put down anywhere but in its seat the glass goes back where it lay. */
  private goesBack(dt: number): boolean {
    if (this.isTaken || this.taken === null) return false;
    const to = placeOf(this.match.shown.glass);
    const x = ease(this.taken.x, to.x, 14, dt);
    const y = ease(this.taken.y, to.y, 14, dt);
    this.taken = Math.hypot(x - to.x, y - to.y) < 0.003 ? null : { x, y };
    return true;
  }
  private hears(): void {
    const { player } = this;
    for (const told of this.match.takeEvents()) {
      this.tell(told);
      if (told.what === "hit" && told.side === "far") {
        if (player !== null && !this.calm)
          player.squashV = 1 + 2.4 * told.force;
      } else if (told.what === "goal") {
        this.lit = { side: told.side, much: 1 };
        // It is glad of its own, and of all five a little more.
        if (told.side === "near" && player !== null)
          player.highV = this.match.winner === "far" ? 2.6 : 1.7;
      }
    }
  }
  /** Whoever plays goes where its mallet goes, and leans as that does. */
  private leads(dt: number): void {
    const { player } = this;
    const far = this.poseOf("far");
    const base = Math.max(0, far.z) + STAND * far.size * this.malleted;
    const last =
      this.off === null
        ? undefined
        : this.floor.world.herd.animals.get(this.off.kind);
    if (last !== undefined) last.base = base;
    if (player === null) return;
    const { cam } = this.floor.view;
    const to = { x: far.x, y: far.y + far.size * 0.22 };
    const e = this.viewed;
    const wasAt = player.x;
    if (this.was.mallets.far !== null) {
      // It is by the far mallet already, and gets up on that as it goes.
      const from = this.isLeaving
        ? { x: 0, y: -(MALLET * this.view.s + 18) }
        : this.animalFrom;
      player.x = to.x + (from.x / cam.s) * (1 - e);
      player.y = to.y + (from.y / cam.s) * (1 - e);
    } else {
      const k = this.isLeaving ? 1 : e;
      player.x = mix(this.animalFrom.x, to.x, k);
      player.y = mix(this.animalFrom.y, to.y, k);
    }
    player.base = base;
    player.led = true;
    if (!this.isUp || this.calm) return;
    const lean = clamp(((player.x - wasAt) / dt) * 0.05, -0.22, 0.22);
    const next = ease(player.lean, lean, 9, dt);
    if (Math.abs(next) <= 0.002 && Math.abs(lean) <= 0.002) return;
    player.lean = next;
    player.leanV = 0;
  }
}
