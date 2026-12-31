// A crew's solved puzzles on a canvas: fingers, a mouse, a wheel and the keyboard on one side, and what they do
// to the crystal, the table and the puzzles on the other. Each of those moves by its own rules elsewhere
// (crystal.ts, tabletop.ts, tilt.ts, push.ts, world.ts); this says which of them a hand has hold of, steps them
// all, and gives the painter what is to be seen. It draws only while something moves.
//
// The crystal is the one thing to learn. Pressed in its place, the table comes up to be turned. Taken off that
// it goes where it is slid. A pressed puzzle is taken up into it: turned one way its squares come off, turned
// the other it shows its back, and pressed until it gives it opens. Set back in its place, everything plays.
import { standingOn } from "@crossy/protocol";
import type { CrewStone, CrewTile, TilePlace } from "@crossy/protocol";
import { LEAN, focal, toFloor, toScreen } from "./camera";
import type { Box, Frame } from "./camera";
import { NUMBERS, heldHalf, sidesOf } from "@crossy/long-player";
import type { BackFacts } from "@crossy/long-player";
import { Baker } from "./back/baker";
import { Bell, bellAt } from "./bell";
import { Crystal } from "./crystal";
import type { CrystalTold, Sizes } from "./crystal";
import { loadFigure, spotOn } from "./figures";
import { HIGH, MIDDLE } from "./glass";
import { Glow } from "./glow";
import { edgesOf } from "./ground";
import type { DoorTold } from "./hockey/door";
import type { GameTold } from "./hockey/game";
import { evened } from "./hockey/light";
import { Rinkside } from "./hockey/rinkside";
import type { HockeyEvents } from "./hockey/rinkside";
import { frontHalf, lifted, shareOf } from "./lift";
import type { Hand } from "./lift";
import { poseOf, sunk } from "./lying";
import type { FloorChair, Look } from "./look";
import {
  Eye,
  LEVEL,
  add,
  after,
  between,
  clamp,
  mix,
  smooth,
  spin,
  times,
  turn,
} from "./math";
import type { Pose, V3 } from "./math";
import { THICK } from "./measures";
import { ease } from "./motion";
import { Painter } from "./painter";
import type { FigureNow, GemNow, Light, SlabNow } from "./painter";
import { Performance } from "./performance";
import { plateAt } from "./plate";
import type { By } from "./plate";
import { Push } from "./push";
import { Rim } from "./rim";
import { NUMBERS as MONTHS, Rings, paceIn } from "./rings";
import type { RingHand } from "./rings";
import { clearOf } from "./seats";
import { Sound } from "./sound";
import { SEAT, TABLE_TOP, Tabletop } from "./tabletop";
import type { Animal, Slab } from "./things";
import { Tilt } from "./tilt";
import { View } from "./view";
import { World, placedAt } from "./world";
import type { Told } from "./world";

/** What the words are about: a puzzle, or the crew's puzzles as they were. */
export interface Looking {
  readonly tile: CrewTile | null;
  /** How many of its squares are in while it is played, else null. */
  readonly placed: number | null;
  /** It is in the hand. */
  readonly closer: boolean;
  /** The animal that is being looked at, by its title. */
  readonly kind: string | null;
  /** With the table up: how many puzzles are shown. */
  readonly shown: number | null;
}
/** What pressing on would do. */
export type Pressing = "opens" | "closed";

export interface StageEvents extends HockeyEvents {
  look(looking: Looking): void;
  /** Closer in than all of it, or back. */
  near(near: boolean): void;
  /** What the back of a puzzle says. */
  back(tile: CrewTile): BackFacts;
  sound(on: boolean): void;
  pressing(what: Pressing | null): void;
  /** The whole floor plays, or has stopped. */
  playing(on: boolean): void;
  open(tile: CrewTile): void;
  /** The table has shown that it turns, or a hand has turned it. */
  rim(how: "shown" | "turned"): void;
  /** Another month has the light, or null once none has. */
  month(month: number | null): void;
  /** A month has come and gone, for somebody who had never seen one. */
  monthSeen(): void;
  /** The browser has taken the canvas away. */
  lost(): void;
}

/** One finger, or the mouse while it is down. */
interface Grip {
  readonly id: number;
  /** Where it came down, or took hold of what it turns. */
  x0: number;
  y0: number;
  readonly since: number;
  x: number;
  y: number;
  /** Pixels a second. */
  vx: number;
  vy: number;
  last: number;
  moved: boolean;
  readonly on:
    "crystal" | "table" | "bell" | "floor" | "hand" | "off" | "mallet";
}
/** Seconds by the clock that nothing stops. */
const clock = (): number => performance.now() / 1000;

/** Pixels a finger goes before it is a drag and not a press, and the longest a press is, in milliseconds. */
const DRAG_PX = 7;
const TAP_MS = 400;
/** Seconds the light takes over the floor when somebody comes. */
const ARRIVES = 1.9;
/** Seconds the floor has been at rest when the rim rocks, for whoever has not seen that it turns. */
const RESTS_FOR = 0.35;
/** How far the bell leans toward the reader, in radians. */
const BELL_LEANS = 0.76;
/** The card's height with three lines on it, and what is between it and the table. */
const PLATE_HIGH = 90;
/** Seconds the back of a puzzle takes to come up on its clay, where it was not ready. */
const COMES = NUMBERS.hand.comes;
/** How far up what is in the glass has come for the puzzle that lay under it, and between where that goes. */
const COMES_BY = 0.06;
const GOES = 0.35;
const GONE = 0.5;
/** The crystal stands this far over what it stands on. */
const UNDER_GLASS = 0.004;
/** Seconds what a press said stays to be read. */
const READ = 0.9;
/** How much of its colour a board keeps away from the light, by day and by night. */
const RESTS = { day: 0.8, night: 0.86 };
/** The sun is low, so that what the crystal does with it falls well out over the floor. */
const SUN: V3 = [-0.7596, 0.5275, 0.38];
/** Animals plain enough to be made out in a few hundred squares. */
const PLAIN_ANIMALS = [
  ...["proofreader", "second-wind", "sprinter", "ice-breaker", "slow-cooker"],
  ...["all-hands", "can-opener", "saboteur", "safecracker", "house-sitter"],
  ...["potluck", "closer"],
];

export class Stage {
  private readonly world = new World((told) => this.heard(told), spotOn);
  private readonly crystal = new Crystal(this.world, (t) =>
    this.crystalSays(t),
  );
  private readonly view = new View();
  private readonly eye = new Eye();
  private readonly tilt = new Tilt();
  private readonly push = new Push();
  private readonly glow = new Glow();
  private readonly top = new Tabletop();
  private readonly rim = new Rim(this.world, this.view, this.top);
  private readonly rings: Rings;
  private readonly bell: Bell;
  /** How much of it is there: none while the rink is up. */
  private bellHere = 1;
  readonly hockey: Rinkside;
  private readonly sound: Sound;
  private readonly painter: Painter;
  private readonly canvas: HTMLCanvasElement;
  private readonly off = new AbortController();

  private look: Look | null = null;
  private edges: Box = edgesOf([]);
  private full: boolean;
  private teaches: boolean;
  private playing: Performance | null = null;
  /** Seconds left of the light going over the floor. */
  private arriving = 0;
  /** Seconds the floor has been at rest since somebody came; null once there is no hint to give. */
  private rested: number | null = null;
  /** Into a puzzle, and out again if nothing comes of it. */
  private through: { k: number; told: boolean; since: number } | null = null;
  private said: { what: Pressing; left: number } | null = null;
  /** The puzzle the words are about, or the table. */
  private looked: Slab | "table" | null = null;
  /** The back of the puzzle in the hand: which it is, and how far it has come up on the clay. */
  private itsBack = { key: "", there: 0 };
  private readonly baker = new Baker((key, baked) => {
    this.painter.undersides.keep(key, baked);
    this.wake();
  });
  private square = -1;
  private figuresHere = 1;
  private readonly asked = new Set<string>();

  private readonly grips = new Map<number, Grip>();
  private pinch: { apart: number; s: number; at: TilePlace } | null = null;
  private wheel = { last: -999, spent: false };

  private raf = 0;
  private then = 0;
  /** Pixels drawn for each of the page's. Where a frame takes too long there are fewer, never fewer frames. */
  private density = devicePixelRatio >= 1.5 ? Math.min(2, devicePixelRatio) : 2;
  private slow = 0;
  /** Frames drawn, for the checks that it stops. */
  drawn = 0;

  constructor(
    host: HTMLElement,
    private readonly plate: HTMLElement,
    private readonly events: StageEvents,
    {
      sound,
      still,
      full,
      teaches,
      isNew,
    }: {
      readonly sound: boolean;
      readonly still: boolean;
      readonly full: boolean;
      /** Whoever this is has not seen that the table turns. */
      readonly teaches: boolean;
      /** They have never seen a month in the light either. */
      readonly isNew: boolean;
    },
  ) {
    this.full = full;
    this.canvas = document.createElement("canvas");
    this.canvas.className = "crew-floor-canvas";
    this.canvas.setAttribute("aria-hidden", "true");
    this.painter = new Painter(this.canvas);
    host.prepend(this.canvas);
    this.sound = new Sound(sound);
    this.bell = new Bell(sound);
    this.teaches = teaches;
    this.rings = new Rings(isNew);
    this.world.still = still;
    this.hockey = new Rinkside(
      {
        ...{ view: this.view, world: this.world, crystal: this.crystal },
        chairs: () => this.chairs,
        sizes: () => this.sizes(),
        table: () => this.tableSizes,
        isQuiet: () =>
          this.playing === null &&
          this.top.up < 0.02 &&
          !this.rim.turned &&
          !this.pinch,
        picture: () => this.playing?.picture ?? 0,
        canStand: (kind) => this.painter.has(kind),
      },
      this.canvas,
      events,
      (told) => this.hearsHockey(told),
      () => this.wake(),
      () => this.clears(),
    );
    this.hockey.faces(full);
    this.listen();
    // Over the buttons too, the page keeps still.
    host.addEventListener(
      "wheel",
      (e) => {
        if (this.hockey.isOn) e.preventDefault();
      },
      { signal: this.off.signal, passive: false },
    );
  }

  // Air hockey (hockey/)

  /** Whether there is any at this table, and whether its mallets have been found. */
  setHockey(isOn: boolean, isOut: boolean): void {
    this.hockey.open(isOn, isOut);
    // What it is drawn with is made while nothing is asked of the page, and not at the first flick.
    if (isOn)
      setTimeout(() => {
        if (!this.off.signal.aborted) this.painter.readies();
      }, 900);
  }
  /** The rink is what they came for. */
  playHockey(): void {
    this.rings.handComes();
    this.hockey.ask();
  }
  private hearsHockey(told: DoorTold | GameTold): void {
    switch (told.what) {
      case "hit":
        return this.sound.puck(told.force * (told.side === "near" ? 1 : 0.7));
      case "wall":
        return this.sound.rink(told.force, told.side);
      case "post":
        return this.sound.post(told.force);
      case "goal":
        return this.sound.goal();
      case "over":
        return this.sound.rink(0.2, 0);
      case "gone":
        this.top.lies();
        return this.sound.thud(0.4);
    }
  }
  /** Nothing else is going on once the rink comes up. */
  private clears(): void {
    this.arrived();
    if (this.playing !== null) this.events.playing(false);
    this.playing = null;
    this.grips.clear();
    this.pinch = null;
    this.crystal.drop();
    this.bell.pressed = false;
    this.rim.letGo(0);
    this.push.end();
    this.tilt.level();
    if (this.world.up !== null) this.world.putDown();
    this.canvas.style.cursor = "";
  }
  /** The table's radius with everything in sight, up and down. */
  private get tableSizes(): { readonly up: number; readonly down: number } {
    const { frame, whole, tableRoom } = this.view;
    const { grain } = this.world;
    const short = Math.min(frame.w, frame.h);
    return {
      up: this.top.raised(whole.s, short, tableRoom, grain),
      down: this.top.down(whole.s, grain),
    };
  }

  // What is laid, and what it is all painted with

  /** Every stone the crew has, and the puzzles whose pages have come. */
  lay(stones: readonly CrewStone[], tiles: readonly CrewTile[]): void {
    const first = this.world.slabs.length === 0;
    this.world.lay(stones, tiles);
    this.painter.lay(tiles, stones.length);
    this.edges = edgesOf(stones);
    this.view.refit(this.edges, this.world.grain);
    this.hockey.play.door.replace();
    this.rests.clear();
    for (const kind of this.world.herd.animals.keys()) this.fetch(kind);
    if (first && this.world.newest !== null) {
      this.lookAt(this.world.newest);
      this.arrive();
    }
    this.wake();
  }
  /** The month each puzzle was solved in, the first of them first; null for one whose page has not come. */
  setMonths(months: readonly (number | null)[]): void {
    this.rings.set(months);
    this.wake();
  }
  private fetch(kind: string): void {
    if (this.asked.has(kind)) return;
    this.asked.add(kind);
    void loadFigure(kind).then((figure) => {
      if (figure === null || this.off.signal.aborted) return;
      this.painter.addFigure(figure);
      this.world.herd.standUp(kind);
      this.wake();
    });
  }
  dress(look: Look): void {
    this.look = look;
    this.world.atRest = look.dark ? RESTS.night : RESTS.day;
    this.painter.dress(look);
    const inHand = this.inGlass?.tile ?? null;
    if (inHand !== null) this.bakeBack(inHand);
    this.wake();
  }
  private chairs: readonly FloorChair[] = [];
  setTable(chairs: readonly FloorChair[]): void {
    this.chairs = chairs;
    this.painter.setTable(chairs);
    this.hockey.play.door.replace();
    this.wake();
  }
  setStill(still: boolean): void {
    this.world.still = still;
    this.wake();
  }
  /** It has the whole screen and answers to hands, or it is a picture in the page. */
  setFull(full: boolean): void {
    if (full === this.full) return;
    this.full = full;
    this.hockey.faces(full);
    this.letEverythingGo();
    if (full) this.arrive();
    this.wake();
  }
  /** `by` is how far right of and below the new canvas's corner the old one's was, to come from there. */
  resize(frame: Frame, by: TilePlace | null = null): void {
    this.eye.w = frame.w;
    this.eye.h = frame.h;
    this.eye.f = focal(frame);
    const was = this.view.frame;
    this.view.resize(frame, by);
    if (was.w !== frame.w || was.h !== frame.h)
      this.painter.resize(frame.w, frame.h, this.density);
    this.hockey.play.refit();
    this.wake();
  }
  private get dark(): boolean {
    return this.look?.dark === true;
  }

  /** Somebody has come. The light comes up in the crystal, goes out over the floor once, and settles. */
  private arrive(): void {
    this.glow.light();
    if (this.full) this.baker.ready();
    if (this.world.still) return;
    this.arriving = ARRIVES;
    if (this.full && this.teaches) this.rested = 0;
  }
  /** Somebody does something: the light need not finish, and there is no hint over what they do. */
  private arrived(): void {
    this.arriving = 0;
    this.rested = null;
  }

  // What the words say

  private lookAt(slab: Slab | null, placed: number | null = null): void {
    this.looked = slab;
    this.world.herd.shown = null;
    this.events.look({
      tile: slab?.tile ?? null,
      placed,
      closer: slab !== null && this.world.up === slab,
      kind: null,
      shown: null,
    });
  }
  private lookAnimal(kind: string): void {
    const home = this.world.herd.animals.get(kind)?.home ?? null;
    if (home === null || this.world.up !== null) return;
    this.looked = home;
    this.world.herd.shown = kind;
    this.events.look({
      tile: home.tile,
      placed: null,
      closer: false,
      kind,
      shown: null,
    });
  }
  /** The crew's puzzles as they are with the table turned this far. */
  private lookBack(): void {
    const shown = this.world.table.there;
    this.looked = "table";
    this.world.herd.shown = null;
    this.events.look({
      tile: this.world.of(shown)?.tile ?? null,
      placed: null,
      closer: false,
      kind: null,
      shown,
    });
  }
  private heard(told: Told): void {
    this.sound.hear(told);
    if (told.what === "night" && this.looked === "table") this.lookBack();
  }
  private tellPress(dt: number): void {
    const tile = this.world.up?.tile ?? null;
    if (tile !== null && this.push.effort >= 0.05) {
      const what = tile.open ? "opens" : "closed";
      if (this.said?.what !== what) this.events.pressing(what);
      this.said = { what, left: READ };
    } else if (this.said !== null) {
      this.said.left -= dt;
      if (this.said.left > 0) return;
      this.said = null;
      this.events.pressing(null);
    }
  }

  // For the keyboard, and whoever cannot see it

  private slabOf(gameId: string | null): Slab | null {
    return gameId === null
      ? null
      : (this.world.slabs.find((slab) => slab.tile?.gameId === gameId) ?? null);
  }
  ring(gameId: string | null): void {
    for (const slab of this.world.slabs) slab.ringed = false;
    const slab = this.slabOf(gameId);
    if (slab !== null) {
      this.arrived();
      slab.ringed = true;
      if (this.world.up === null) this.lookAt(slab);
      if (this.view.near) this.view.goTo(slab);
    }
    this.wake();
  }
  /** Take a puzzle up, or put back the one that is up. */
  closer(gameId: string | null): void {
    const slab = this.slabOf(gameId);
    this.stopPlaying();
    this.arrived();
    this.rings.handComes();
    this.putBack();
    if (slab !== null) {
      this.lookAt(slab);
      this.crystal.send(slab);
    }
    this.wake();
  }
  animal(kind: string | null, hops = false): void {
    if (kind === null) this.world.herd.shown = null;
    else {
      this.arrived();
      this.lookAnimal(kind);
      if (hops) this.world.herd.hop(kind);
      const { looked } = this;
      if (looked !== null && looked !== "table" && this.view.near)
        this.view.goTo(looked);
    }
    this.wake();
  }
  turnOver(): void {
    if (this.world.up === null) return;
    this.tilt.turnOver();
    this.wake();
  }
  play(to: number): void {
    const slab = this.world.up;
    if (slab?.tile == null) return;
    if (to >= 1) this.world.letPlay(slab);
    else this.world.play(slab, "slider", to);
    this.lookAt(slab, to >= 1 ? null : placedAt(slab.tile, to));
    this.wake();
  }
  /** Back to when so many puzzles were solved; null lets it come forward again. */
  turnTo(shown: number | null): void {
    this.arrived();
    this.rim.hold(shown);
    if (shown !== null) this.lookBack();
    this.wake();
  }
  /** Only this month in the light, until there is a hand; null for all of them. */
  showMonth(month: number | null): void {
    this.arrived();
    this.rings.show(month);
    this.tellMonth(this.rings.asked);
    this.wake();
  }
  zoomBy(by: number): void {
    if (this.world.up !== null || this.rim.turned) return;
    this.view.zoomBy(by);
    this.tellNear();
    this.wake();
  }
  showAll(): void {
    this.putBack();
    this.view.showAll();
    this.tellNear();
    this.wake();
  }
  private wasNear = false;
  private tellNear(): void {
    if (this.view.near !== this.wasNear) this.events.near(this.view.near);
    this.wasNear = this.view.near;
  }
  /** Into the puzzle that is up. */
  openNow(): void {
    if (this.world.up?.tile?.open === true) this.goThrough();
    this.wake();
  }
  setSound(on: boolean): void {
    this.bell.ring(on);
    this.sound.set(on);
    this.events.sound(on);
    this.wake();
  }

  // The crystal, and a puzzle in it

  private takeUp(slab: Slab): void {
    if (this.world.up === slab || slab.tile === null) return;
    this.stopPlaying();
    this.arrived();
    this.crystal.standOn(slab);
    this.top.raise(false);
    // One caught on its way home turns round there, as it is.
    if (this.world.falling?.slab !== slab) {
      this.push.end();
      this.tilt.level();
      this.bakeBack(slab.tile);
    }
    this.tilt.arrives();
    this.world.take(slab);
    this.world.kept = null;
    this.lookAt(slab);
  }
  /**
   * Its back is baked as it leaves the floor, and is there by the time a hand has turned it. Where it is not, the
   * back is the clay it is made of and what is on it comes up.
   */
  private bakeBack(tile: CrewTile): void {
    const { undersides } = this.painter;
    const { dark } = this;
    const back = this.events.back(tile);
    const key = JSON.stringify([tile.gameId, dark, back]);
    this.itsBack = { key, there: undersides.has(key) ? 1 : 0 };
    if (undersides.has(key)) return;
    this.baker.want(key, { back, dark });
  }
  /** Not seen, it is there at once. */
  private stepBack(dt: number): boolean {
    const { itsBack: under } = this;
    if (under.there >= 1 || !this.painter.undersides.has(under.key))
      return false;
    const seen = this.tilt.backs && !this.world.still;
    under.there = seen ? Math.min(1, under.there + dt / COMES) : 1;
    return true;
  }
  putBack(): void {
    this.top.raise(false);
    const slab = this.world.up;
    if (slab === null || this.through !== null) return;
    const { tilt, push } = this;
    push.by = null;
    tilt.right();
    this.world.setDown({
      ...{ turn: tilt.a, turnV: tilt.va, tip: tilt.b, tipV: tilt.vb },
      effort: push.effort,
    });
    this.world.kept = slab;
    this.lookAt(slab);
    this.wake();
  }
  /** On its way home it is turned, and lets go of what pressed it, as that goes. */
  private goesHome(): void {
    const { tilt, push } = this;
    const { up, falling } = this.world;
    if (falling !== null) {
      const { turn, turnV, tip, tipV, effort } = falling.home;
      Object.assign(tilt, { a: turn, va: turnV, b: tip, vb: tipV });
      push.eases(effort);
    } else if (up === null) {
      tilt.level();
      push.end();
    }
  }
  private crystalSays(told: CrystalTold): void {
    switch (told.what) {
      case "takes":
        return this.takeUp(told.slab);
      case "home":
        return this.playAll();
      case "over":
        if (told.slab.tile !== null && !this.crystal.sent)
          this.lookAt(told.slab);
        return;
      case "thud":
        return this.sound.thud(told.force);
    }
  }
  /** It goes back to its place, the light goes out over all of them, and each plays in its turn. */
  playAll(): void {
    this.putBack();
    this.arrived();
    this.rings.handComes();
    this.crystal.goHome();
    this.world.kept = null;
    if (this.view.near) this.view.showAll();
    this.tellNear();
    this.lookBack();
    if (this.playing === null && this.world.slabs.length > 0) {
      this.playing = new Performance(this.world.slabs.length, this.world.still);
      this.events.playing(true);
    }
    this.wake();
  }
  private stopPlaying(): void {
    if (this.playing === null || this.playing.stopped) return;
    this.playing.stop();
    this.events.playing(false);
  }
  private goThrough(): void {
    if (this.through !== null) return;
    this.through = { k: 0, told: false, since: 0 };
    this.push.by = null;
    this.tilt.right();
    this.grips.clear();
    this.pinch = null;
    this.sound.thud(0.9);
  }

  // How large things are

  /** The table's radius now, in places. It makes room for the picture they all make at the end. */
  private get tableRadius(): number {
    const { w, h } = this.view.frame;
    const { s } = this.view.cam;
    const { game } = this.hockey.play;
    if (game !== null) return game.table.radius;
    const gone = this.playing?.picture ?? 0;
    const own = this.top.radius(
      s,
      Math.min(w, h),
      this.view.tableRoom,
      this.world.grain,
    );
    return own * Math.max(0.001, 1 - gone * 1.2);
  }
  private sizes(): Sizes {
    const { s } = this.view.cam;
    // Among minis it is smaller, but never too small to be worth holding.
    const grain = clamp((this.world.grain - 1 / 3) * 1.5, 0, 1);
    const least = (this.view.frame.w < 620 ? 43 : 54) * mix(0.8, 1, grain);
    const table = this.tableRadius;
    return {
      loose: Math.max(0.66 * mix(0.5, 1, grain), least / s),
      seat: table * SEAT,
      table,
      top: table * TABLE_TOP,
      near: Math.max(0.6 * mix(0.7, 1, grain), 30 / s),
    };
  }
  /** Where the crystal is held, and how large. Pushed at it swells, and going in it comes past the reader. */
  private get hand(): Hand {
    const { w, h, inset } = this.view.frame;
    const r = Math.min(w * 0.46, (h - inset.t - inset.b) * 0.4, 320);
    const { through } = this;
    const swell =
      through === null ? this.push.swell : 1.16 * (1 + 2.6 * through.k ** 2);
    return { x: w / 2, y: h * 0.52, r: r * swell };
  }
  private get tablePose(): Pose {
    const sunk = this.hockey.play.game?.table.sunk ?? 0;
    return { at: [0, 0, -sunk], q: LEVEL, k: this.tableRadius };
  }
  /** Where the crystal lies, whatever it is doing. */
  private lies(sizes = this.sizes()): Pose {
    const { crystal } = this;
    const glass = this.hockey.play.game?.glass;
    if (glass !== undefined)
      return {
        at: [glass.x, -glass.y, glass.z + UNDER_GLASS],
        q: LEVEL,
        k: glass.size,
      };
    return {
      at: [crystal.x, -crystal.y, crystal.z + UNDER_GLASS],
      q: LEVEL,
      k: crystal.size(sizes),
    };
  }
  /** The puzzle the crystal has, in the hand or on its way down. */
  private get inGlass(): Slab | null {
    return this.world.up ?? this.world.falling?.slab ?? null;
  }
  /** How far up it is. */
  private get up(): number {
    return Math.max(0, this.inGlass?.up ?? 0);
  }

  // Fingers, a mouse and a wheel

  private listen(): void {
    const { canvas } = this;
    const { signal } = this.off;
    const on = <K extends keyof HTMLElementEventMap>(
      name: K,
      run: (e: HTMLElementEventMap[K]) => void,
    ): void => canvas.addEventListener(name, run, { signal, passive: false });
    on("pointerdown", (e) => this.comes(e));
    on("pointermove", (e) => this.moves(e));
    on("pointerup", (e) => this.goes(e, true));
    on("pointercancel", (e) => this.goes(e, false));
    on("pointerleave", (e) => {
      if (this.top.noticed) this.wake();
      this.top.noticed = false;
      if (e.pointerType === "mouse") this.hockey.leaves();
    });
    on("contextmenu", (e) => e.preventDefault());
    on("wheel", (e) => this.wheels(e));
    canvas.addEventListener(
      "webglcontextlost",
      () => {
        this.hockey.stop();
        this.events.lost();
      },
      { signal },
    );
    // Nobody looks at it, or the page may be gone from here on.
    const stops = (): void => this.hockey.stop();
    window.addEventListener("blur", stops, { signal });
    window.addEventListener("pagehide", stops, { signal });
    document.addEventListener(
      "visibilitychange",
      () => {
        if (document.visibilityState === "hidden") stops();
      },
      { signal },
    );
  }
  private point(e: { clientX: number; clientY: number }): [number, number] {
    const box = this.canvas.getBoundingClientRect();
    return [e.clientX - box.left, e.clientY - box.top];
  }
  private letEverythingGo(): void {
    this.putBack();
    this.stopPlaying();
    this.arrived();
    this.grips.clear();
    this.pinch = null;
    this.crystal.drop();
    this.bell.pressed = false;
    this.rim.letGo(0);
    if (this.view.near) this.view.showAll();
    this.tellNear();
  }

  private onCrystal(x: number, y: number): boolean {
    const low = this.lies();
    const at = this.eye.see(add(low.at, [0, 0, low.k * 0.45]));
    return Math.hypot(x - at.x, y - at.y) < Math.max(26, low.k * at.s * 1.08);
  }
  private tableOnScreen(): { x: number; y: number; r: number } {
    const { at, k } = this.tablePose;
    const { x, y, s } = this.eye.see(add(at, [0, 0, TABLE_TOP * k]));
    return { x, y, r: k * s };
  }
  private onTable(x: number, y: number): boolean {
    const table = this.tableOnScreen();
    const far = Math.hypot(x - table.x, y - table.y);
    return far < Math.max(24, table.r * 1.15);
  }
  /** The bell's place on the ground. It is a thing on the floor, and stays where it is when the view comes in. */
  private get bellPose(): Pose {
    const { frame, whole } = this.view;
    const { x, y, r } = bellAt(frame);
    const at = toFloor(frame, whole, x, y, -THICK);
    const { s } = toScreen(frame, whole, { ...at, z: -THICK });
    // Leaned toward the reader, who would see only its top from here, so that it is seen to be a bell.
    return {
      at: [at.x, -at.y, -THICK],
      q: turn([1, 0, 0], -BELL_LEANS),
      k: (r / s) * this.bellHere,
    };
  }
  private onBell(x: number, y: number): boolean {
    const { at, k } = this.bellPose;
    const middle = this.eye.see(add(at, [0, k * 0.55, 0]));
    const far = Math.hypot(x - middle.x, y - middle.y);
    return far < Math.max(26, k * middle.s * 1.2);
  }
  private under(x: number, y: number): Slab | null {
    const at = this.view.floorAt(x, y);
    const slab = this.world.slabAt(at.x, at.y);
    return slab?.tile == null ? null : slab;
  }
  private animalAt(x: number, y: number): Animal | null {
    const { herd } = this.world;
    const wide = herd.width(this.view.cam.s);
    let best: Animal | null = null;
    let least = Math.min(26, wide * this.view.cam.s * 0.22);
    for (const animal of herd.animals.values()) {
      if (animal.here < 0.5) continue;
      const at = this.eye.see(
        add(this.footOf(animal), this.eye.y, wide * 0.17),
      );
      const far = Math.hypot(x - at.x, y - at.y);
      if (far < least) [best, least] = [animal, far];
    }
    return best;
  }
  /** On a puzzle that is on its way home, which a finger can catch. */
  private onFalling(x: number, y: number): boolean {
    if (this.world.falling === null) return false;
    const { at, q, k } = this.held(this.lies());
    const middle = this.eye.see(add(at, spin(q, [0, 0, MIDDLE * k])));
    const far = Math.hypot(x - middle.x, y - middle.y);
    return far < Math.max(34, k * middle.s * 1.06);
  }
  /** What this point of the screen has hold of. The crystal is in the table's middle. */
  private whatIsAt(x: number, y: number): Grip["on"] {
    if (this.onBell(x, y)) return "bell";
    // A mallet is there to be taken, whatever plays. The glass is taken first where it stands on that.
    const { door } = this.hockey.play;
    if (door.isMine(x, y) && (door.fence !== null || !this.onCrystal(x, y)))
      return "mallet";
    if (this.world.up !== null) {
      const hand = this.hand;
      const far = Math.hypot(x - hand.x, y - hand.y);
      return far < hand.r * 1.06 ? "hand" : "off";
    }
    if (this.onFalling(x, y)) return "hand";
    if (this.onCrystal(x, y)) return "crystal";
    return this.onTable(x, y) ? "table" : "floor";
  }

  private comes(e: PointerEvent): void {
    if (!this.full || e.button !== 0 || this.through !== null) return;
    this.sound.start();
    const [x, y] = this.point(e);
    if (this.hockey.isOn) {
      // A finger is the rink's wherever it goes. A mouse has no button to hold, and goes over the buttons as itself.
      if (e.pointerType !== "mouse") this.canvas.setPointerCapture(e.pointerId);
      return this.hockey.comes(e, x, y, clock());
    }
    this.canvas.setPointerCapture(e.pointerId);
    // What plays stops for a hand, which has then done what it came for.
    const stops = this.playing !== null && !this.playing.stopped;
    this.stopPlaying();
    this.arrived();
    this.rings.handComes(paceIn(this.view.frame, e.pointerType));
    const on = this.whatIsAt(x, y);
    const grip: Grip = {
      id: e.pointerId,
      x0: x,
      y0: y,
      since: e.timeStamp,
      x,
      y,
      vx: 0,
      vy: 0,
      last: e.timeStamp,
      moved: stops,
      on,
    };
    this.grips.set(e.pointerId, grip);
    this.wake();
    if (this.grips.size === 2) return this.pinches();
    if (this.pinch !== null) return;
    if (on === "bell") this.bell.pressed = true;
    else if (on === "mallet") this.hockey.presses(e, x, y);
    else if (on === "table") {
      this.rim.take(x, y);
      this.tellNear();
    } else if (on === "hand" && this.world.falling !== null) {
      // Caught, it comes up again by itself, and is turned once the finger goes anywhere.
      this.takeUp(this.world.falling.slab);
    } else if (on === "hand") {
      this.push.by = "hold";
      this.tilt.take(this.world.up?.at);
    } else if (on === "crystal") {
      const at = this.view.floorAt(x, y);
      this.crystal.grab(at.x, at.y);
      this.hockey.play.door.flick.comes();
      this.canvas.style.cursor = "grabbing";
      if (this.crystal.home) {
        // Pressed in its place, the table under it answers at once.
        this.wasUp = this.top.stays;
        this.top.raise(true, true);
        this.lookBack();
      }
    } else if (on === "floor") this.top.raise(false);
  }
  private wasUp = false;

  private moves(e: PointerEvent): void {
    const [x, y] = this.point(e);
    if (this.hockey.isOn) {
      // Over a window that nobody is in it is on its way to another.
      if (e.pointerType === "mouse" && !document.hasFocus()) return;
      return this.hockey.moves(e, x, y, clock());
    }
    const grip = this.grips.get(e.pointerId);
    if (grip === undefined) {
      if (e.pointerType === "mouse" && this.full) this.hovers(x, y);
      return;
    }
    const dt = Math.max(1, e.timeStamp - grip.last) / 1000;
    const k = 1 - Math.exp(-dt / 0.035);
    const [dx, dy] = [x - grip.x, y - grip.y];
    grip.vx += (dx / dt - grip.vx) * k;
    grip.vy += (dy / dt - grip.vy) * k;
    Object.assign(grip, { x, y, last: e.timeStamp });
    if (Math.hypot(x - grip.x0, y - grip.y0) > DRAG_PX) grip.moved = true;
    this.wake();
    if (this.pinch !== null) return this.pinching();
    // The rim goes with the finger from the first: waiting to see whether this is a drag, it would jump.
    if (!grip.moved && grip.on !== "table") return;
    switch (grip.on) {
      case "table":
        // The card says another day when a puzzle goes or comes (`heard`), and nothing for the way between.
        this.rim.drag(x, y);
        if (this.world.table.turn !== this.turnedTo) this.rings.handMoves();
        return;
      case "bell":
        this.bell.pressed = this.onBell(x, y);
        return;
      case "hand":
        return this.turns(grip);
      case "crystal": {
        if (this.crystal.home) {
          this.crystal.leave();
          this.top.raise(false);
          this.top.noticed = false;
        }
        const at = this.view.floorAt(x, y);
        this.hockey.play.door.flick.goes(x, y, e.timeStamp / 1000);
        this.rings.handMoves();
        return this.crystal.follow(at.x, at.y);
      }
      case "mallet":
        return this.hockey.takeUp(x, y);
      case "floor":
        if (this.view.near)
          this.view.look(
            this.view.cam.s,
            x,
            y,
            this.view.floorAt(x - dx, y - dy),
          );
    }
  }
  /** The puzzle in the hand is turned: one way it plays, and the other it goes over. */
  private turns(grip: Grip): void {
    const slab = this.world.up;
    if (slab === null) return;
    if (this.push.by === "hold") this.push.by = null;
    if (!this.tilt.held) {
      this.tilt.take(slab.at);
      Object.assign(grip, { x0: grip.x, y0: grip.y });
    }
    this.tilt.drag(grip.x - grip.x0, grip.y - grip.y0, this.hand.r);
    const { shows } = this.tilt;
    if (shows !== null) {
      this.world.play(slab, "hand", shows);
      this.plays(slab);
    } else if (slab.player === "hand") {
      this.world.letPlay(slab);
      this.lookAt(slab);
    }
  }
  private plays(slab: Slab): void {
    if (slab.tile === null) return;
    const placed = placedAt(slab.tile, slab.to);
    if (placed === this.square) return;
    this.square = placed;
    const last = slab.tile.order[Math.max(0, placed - 1)];
    this.sound.square(slab.tile.squares[last ?? 0] ?? 0);
    this.lookAt(slab, placed);
  }

  private goes(e: PointerEvent, itself: boolean): void {
    if (this.hockey.isOn) return this.hockey.goes(e);
    const grip = this.grips.get(e.pointerId);
    if (grip === undefined) return;
    this.grips.delete(e.pointerId);
    this.wake();
    this.canvas.style.cursor = "";
    if (e.timeStamp - grip.last > 70) grip.vx = grip.vy = 0;
    if (this.push.by === "hold" || this.push.by === "pinch")
      this.push.by = null;
    if (this.pinch !== null) {
      if (this.grips.size === 0) this.pinch = null;
      this.crystal.drop();
      return;
    }
    const tap = itself && !grip.moved && e.timeStamp - grip.since < TAP_MS;
    switch (grip.on) {
      case "table":
        return this.leavesTable(grip, tap);
      case "bell": {
        const rings = itself && this.bell.pressed;
        this.bell.pressed = false;
        if (rings) this.setSound(!this.bell.sounds);
        return;
      }
      case "hand":
        return this.leavesHand(grip, tap);
      case "off":
        if (tap) this.putBack();
        return;
      case "mallet":
        if (itself) this.hockey.takeUp(grip.x, grip.y, true);
        else this.hockey.forgets();
        return;
      case "crystal":
        return this.leavesCrystal(grip, tap, e.timeStamp / 1000);
      case "floor":
        if (tap) this.presses(grip.x, grip.y);
    }
  }
  private leavesTable(grip: Grip, tap: boolean): void {
    const at = this.rim.onScreen;
    const [x, y] = [grip.x - at.x, grip.y - at.y];
    if (this.world.table.away) {
      this.teaches = false;
      this.events.rim("turned");
    }
    this.rim.letGo(
      grip.moved
        ? (x * grip.vy - y * grip.vx) / Math.max(200, x * x + y * y)
        : 0,
    );
    if (tap) this.top.raise(!this.top.stays, true);
    this.lookBack();
  }
  private leavesHand(grip: Grip, tap: boolean): void {
    const slab = this.world.up;
    if (slab === null || !this.tilt.held) return;
    if (tap) {
      this.tilt.held = false;
      if (this.tilt.over) this.turnOver();
      else this.push.kick();
      return;
    }
    const { vx, vy } = grip.moved ? grip : { vx: 0, vy: 0 };
    this.tilt.letGo(vx, vy, this.hand.r);
    if (slab.player === "hand") {
      this.world.letPlay(slab);
      this.lookAt(slab);
    }
  }
  private leavesCrystal(grip: Grip, tap: boolean, when: number): void {
    const { crystal } = this;
    if (crystal.home) {
      // It never left: the table under it is up, or was and is put down again.
      crystal.drop();
      if (this.wasUp) this.top.raise(false);
      return this.lookBack();
    }
    if (tap) {
      const on = this.world.nearest(
        crystal.x,
        crystal.y,
        (slab) => slab.tile !== null,
      );
      crystal.drop();
      if (on !== null) crystal.send(on);
      return;
    }
    const { s } = this.view.cam;
    this.hockey.play.door.letsGo(when);
    crystal.letGo(grip.vx / s, grip.vy / s, this.sizes());
  }
  private presses(x: number, y: number): void {
    const { herd } = this.world;
    // Near to, an animal says what it stands for first, and a second press is for its puzzle.
    const animal = this.view.cam.s > 46 ? this.animalAt(x, y) : null;
    if (animal !== null && herd.shown !== animal.kind) {
      if (animal === herd.rides) this.crystal.setsDown(0, 0);
      else herd.hop(animal.kind);
      return this.lookAnimal(animal.kind);
    }
    const slab = this.under(x, y);
    if (slab === null) return;
    this.lookAt(slab);
    this.crystal.send(slab);
  }

  private hovers(x: number, y: number): void {
    const { style } = this.canvas;
    const on = this.whatIsAt(x, y);
    const notices = this.crystal.home && (on === "crystal" || on === "table");
    if (notices !== this.top.noticed) {
      this.top.noticed = notices;
      this.wake();
    }
    if (on !== "floor") {
      const isPressed = on === "bell" || on === "mallet";
      style.cursor = on === "off" ? "" : isPressed ? "pointer" : "grab";
      return;
    }
    const slab = this.under(x, y);
    style.cursor = slab === null ? "" : "pointer";
    if (
      slab === null ||
      slab === this.looked ||
      this.playing !== null ||
      this.arriving > 0 ||
      this.top.stays
    )
      return;
    this.lookAt(slab);
    this.world.light(slab);
    this.wake();
  }

  private apart(): number {
    const [a, b] = [...this.grips.values()];
    return a === undefined || b === undefined
      ? 0
      : Math.hypot(a.x - b.x, a.y - b.y);
  }
  private between(): [number, number] {
    const all = [...this.grips.values()];
    return [
      all.reduce((sum, grip) => sum + grip.x, 0) / all.length,
      all.reduce((sum, grip) => sum + grip.y, 0) / all.length,
    ];
  }
  /** A second finger has come. */
  private pinches(): void {
    this.push.by = null;
    this.tilt.held = false;
    this.crystal.drop();
    if (this.crystal.home) this.top.raise(false);
    this.bell.pressed = false;
    this.hockey.forgets();
    // The table is let go, and until it is home again the view keeps still.
    if (this.rim.turned) {
      this.rim.letGo(0);
      return;
    }
    this.pinch = {
      apart: Math.max(20, this.apart()),
      s: this.view.cam.s,
      at: this.view.floorAt(...this.between()),
    };
  }
  /** Coming apart is closer, and with a puzzle in the hand further in; together is back. */
  private pinching(): void {
    const { pinch } = this;
    if (pinch === null || this.grips.size < 2) return;
    const by = this.apart() / pinch.apart;
    if (this.world.up !== null) {
      if (by < 0.8) this.putBack();
      else this.push.to("pinch", Math.log(by) / Math.log(1.7));
      return;
    }
    this.view.look(pinch.s * by, ...this.between(), pinch.at);
    this.tellNear();
  }
  private wheels(e: WheelEvent): void {
    if (!this.full) return;
    e.preventDefault();
    if (this.through !== null || this.hockey.isOn) return;
    this.stopPlaying();
    this.arrived();
    this.wake();
    const by = -e.deltaY * (e.deltaMode === 1 ? 16 : 1) * (e.ctrlKey ? 9 : 1);
    const { wheel } = this;
    // One push of a wheel does one thing: it does not put a puzzle back and then go on out.
    if (e.timeStamp - wheel.last > 160) wheel.spent = false;
    wheel.last = e.timeStamp;
    if (wheel.spent) return;
    if (this.world.up !== null) {
      if (by < -20) {
        wheel.spent = true;
        this.putBack();
      } else if (by > 0) this.push.to("wheel", this.push.effort + by / 620);
      return;
    }
    if (this.rim.turned) return;
    const [x, y] = this.point(e);
    const s = this.view.cam.s * Math.exp(by * 0.0022);
    this.view.look(s, x, y, this.view.floorAt(x, y));
    this.tellNear();
  }

  // The months (rings.ts)

  /** What a hand is at, for the month it may be asking for. A mouse that is only over the floor is no hand. */
  private get ringHand(): RingHand {
    const { world, crystal, rings } = this;
    const { table } = world;
    if (
      this.inGlass !== null ||
      crystal.sent ||
      this.playing !== null ||
      this.hockey.isOn ||
      this.hockey.isPressed
    )
      return { on: "other" };
    if (table.hand === "finger")
      return {
        on: "table",
        month: rings.months[table.there - 1] ?? null,
        speed: rings.rim,
      };
    const speed = Math.hypot(crystal.vx, crystal.vy) * this.view.cam.s;
    if (!crystal.held) return { on: speed > MONTHS.fast ? "other" : "nothing" };
    if (crystal.home)
      return { on: "table", month: rings.months.at(-1) ?? null, speed: 0 };
    const under = world.slabAt(crystal.x, crystal.y);
    return {
      on: "crystal",
      month: under === null ? null : (rings.months[under.number - 1] ?? null),
      speed,
      isBusy: (world.herd.rides?.high ?? 0) > 0,
    };
  }
  /** Where the table was turned to at the last step. */
  private turnedTo = 0;
  private stepRings(dt: number): boolean {
    const { rings, world } = this;
    rings.turns(world.table.turn - this.turnedTo, dt);
    this.turnedTo = world.table.turn;
    const { isNew } = rings;
    const busy = rings.step(dt, this.ringHand);
    if (isNew && !rings.isNew) this.events.monthSeen();
    this.tellMonth();
    return busy;
  }
  private toldMonth: number | null = null;
  private tellMonth(month = this.rings.asked ?? this.rings.month): void {
    if (month === this.toldMonth) return;
    this.toldMonth = month;
    this.events.month(month);
  }

  // Frames

  wake(): void {
    this.world.wake();
    if (this.raf !== 0 || this.off.signal.aborted) return;
    this.then = performance.now();
    this.raf = requestAnimationFrame((now) => this.tick(now));
  }
  private tick(now: number): void {
    const ms = now - this.then;
    this.keepUp(ms);
    this.then = now;
    this.raf = 0;
    if (
      this.wheel.last > 0 &&
      this.push.by === "wheel" &&
      now - this.wheel.last > 150
    )
      this.push.by = null;
    clearTimeout(this.wakes);
    if (this.advance(clamp(ms / 1000, 0.001, 0.05)))
      this.raf = requestAnimationFrame((next) => this.tick(next));
    else {
      // Something stands that is to go down by itself, and nothing is drawn until then.
      const { wakesAt } = this.hockey.play.door;
      if (wakesAt !== null)
        this.wakes = window.setTimeout(
          () => this.wake(),
          Math.max(0, wakesAt - clock()) * 1000 + 10,
        );
    }
  }
  private wakes = 0;
  /** One late frame is anything; a run of them is a slow chip. */
  private keepUp(ms: number): void {
    this.slow =
      ms > 21 && ms < 200 ? this.slow + 1 : Math.max(0, this.slow - 0.5);
    if (this.slow < 24 || this.density <= 1) return;
    this.slow = 0;
    this.density = Math.max(1, this.density - 0.35);
    const { w, h } = this.view.frame;
    this.painter.resize(w, h, this.density);
  }

  /** Step everything by `dt` seconds and draw it. False once nothing moves. */
  advance(dt: number): boolean {
    const { world, view } = this;
    if (this.hockey.isOn) return this.playsOn(dt);
    let busy = this.bellComes(dt, 1);
    if (this.arriving > 0) {
      this.arriving = Math.max(0, this.arriving - dt);
      busy = true;
    }
    busy = this.stepPush(dt) || busy;
    busy = this.stepPlaying(dt) || busy;
    busy = this.rim.step(dt) || busy;
    world.covered = this.top.up > 0.02;
    busy = this.bell.step(dt, world.still) || busy;
    busy = this.crystal.step(dt, this.sizes()) || busy;
    busy = this.hockey.step(dt, clock()) || busy;
    busy = this.stepRings(dt) || busy;
    const up = world.up;
    if (up !== null) busy = this.tilt.step(dt, up.at, world.still) || busy;
    if (this.inGlass !== null) busy = this.stepBack(dt) || busy;
    const under = this.crystal.home
      ? null
      : (this.inGlass ?? world.slabAt(this.crystal.x, this.crystal.y));
    const wide =
      this.arriving > 0 || (this.playing !== null && !this.playing.stopped);
    const tone = under?.tile == null ? null : this.painter.toneOf(under.tile);
    busy = this.glow.step(dt, wide, tone, world.still) || busy;
    // They step off while everything plays, and are back at the end.
    const here = this.playing === null ? 1 : 0;
    if (Math.abs(this.figuresHere - here) > 0.01) {
      this.figuresHere = ease(this.figuresHere, here, 9, dt);
      busy = true;
    } else this.figuresHere = here;
    world.scale = view.cam.s;
    const moves = world.step(dt) || view.moves || this.arriving > 0;
    this.goesHome();
    busy = this.hint(dt, moves) || moves || busy;
    this.paint();
    this.placePlate();
    this.drawn += 1;
    return busy;
  }
  /** One frame of it while the rink is up, or on its way: all else on the floor is still. */
  private playsOn(dt: number): boolean {
    const { world, view } = this;
    let busy = this.bellComes(dt, 0);
    busy = this.stepRings(dt) || busy;
    busy = this.hockey.step(dt, clock()) || busy;
    busy = this.bell.step(dt, world.still) || busy;
    // It is over puzzle after puzzle, and is not to flicker with the colour of each.
    busy = this.glow.step(dt, false, null, world.still) || busy;
    world.covered = false;
    world.scale = view.cam.s;
    busy = world.step(dt) || busy;
    this.paint();
    this.placePlate();
    this.drawn += 1;
    return busy;
  }
  private bellComes(dt: number, here: number): boolean {
    if (this.bellHere === here) return false;
    const isThere = this.world.still || Math.abs(this.bellHere - here) < 0.01;
    this.bellHere = isThere ? here : ease(this.bellHere, here, 14, dt);
    return true;
  }
  /** Once the floor has come to rest its rim rocks a little, once, for whoever has not seen that it turns. */
  private hint(dt: number, moves: boolean): boolean {
    if (this.rested === null) return false;
    if (moves || this.world.slabs.length === 0) this.rested = 0;
    this.rested += dt;
    if (this.rested < RESTS_FOR) return true;
    this.rested = null;
    this.teaches = false;
    this.world.table.rock();
    this.events.rim("shown");
    return true;
  }
  private stepPlaying(dt: number): boolean {
    const { playing } = this;
    if (playing === null) return false;
    // Not before the table is down again: the puzzles beside it are the first to turn over.
    if (!playing.stopped && this.top.up > 0.02 && !playing.started) return true;
    const before = playing.begun;
    if (!playing.step(dt)) {
      this.stopPlaying();
      this.playing = null;
      if (this.crystal.home) this.lookAt(this.world.newest);
    } else if (playing.begun > before) this.sound.square(playing.begun);
    return true;
  }
  private stepPush(dt: number): boolean {
    this.tellPress(dt);
    const { through } = this;
    const slab = this.world.up;
    if (through !== null) {
      through.k = Math.min(1, through.k + dt * (this.world.still ? 100 : 2.1));
      if (through.k > 0.7 && !through.told && slab?.tile != null) {
        through.told = true;
        this.events.open(slab.tile);
      }
      // Whoever opened it is on their way. If that came to nothing, here it is again.
      through.since += dt;
      if (through.since > 4) {
        this.through = null;
        this.push.end();
      }
      return true;
    }
    if (slab?.tile == null) return this.said !== null;
    const came = this.push.step(dt, slab.tile.open, this.world.still);
    if (came === "gives") this.goThrough();
    if (came === "stuck") this.sound.thud(0.5);
    // Pressed at, its squares come sharp.
    if (slab.at >= 1) {
      if (this.push.effort > 0.06 && slab.player === null)
        this.world.play(slab, "push", 1);
      if (this.push.effort <= 0.06 && slab.player === "push")
        this.world.letPlay(slab);
    }
    return this.push.moves || this.said !== null;
  }

  // What is to be seen

  private paint(): void {
    const { eye, world, view, playing } = this;
    const [sin, cos] = LEAN;
    const z: V3 = [0, -sin, cos];
    const { cam } = view;
    eye.look(add([cam.x, -cam.y, 0], z, eye.f / cam.s), z, [0, 1, 0]);
    const sizes = this.sizes();
    const low = this.lies(sizes);
    const { up, inGlass } = this;
    const glass = this.held(low);
    const picture = playing?.picture ?? 0;
    const slabs: SlabNow[] = [];
    const rink = this.full ? this.hockey.now() : null;
    const { game } = this.hockey.play;
    // Close up on the rink there are puzzles far out of view.
    const seen =
      game?.isUp === true
        ? { w: (eye.w / 2 / cam.s) * 1.12, h: (eye.h / 2 / cam.s) * 1.12 }
        : null;
    for (const slab of world.slabs) {
      if (slab.here < 0.01) continue;
      if (
        seen !== null &&
        (Math.abs(slab.x - cam.x) - slab.w / 2 > seen.w ||
          Math.abs(slab.y - cam.y) - slab.h / 2 > seen.h)
      )
        continue;
      if (slab === inGlass && up > 0) {
        if (up < GONE) slabs.push(this.onFoot(slab, glass, sizes));
        continue;
      }
      if (playing === null) slabs.push(this.slabNow(slab, this.poseNow(slab)));
      else {
        const as = playing.slab(slab.number - 1, this.top.up);
        slabs.push({
          ...this.slabNow(slab, this.poseNow(slab, as.up, as.flip)),
          at: as.at,
          settle: as.settle,
          colour: playing.stopped ? slab.colour : slab.tile === null ? 0 : 1,
        });
      }
    }
    this.painter.draw({
      eye,
      light: this.light(low, up),
      slabs,
      figures: this.figuresNow(),
      table: this.tablePose,
      turned: -world.table.turn,
      away: world.table.rocks ? 0 : Math.abs(world.table.turn),
      bell:
        this.full && this.bellHere > 0.01
          ? {
              pose: this.bellPose,
              down: this.bell.down,
              rocks: this.bell.shivers,
              sounds: this.bell.sounds,
            }
          : null,
      gem: this.gem(low, glass, up, sizes),
      picture:
        picture > 0
          ? { on: picture, kind: this.star(), at: this.pictureAt() }
          : null,
      dim: 0.42 * up,
      month: this.rings.lit(this.dark),
      rink,
    });
  }

  private readonly rests = new Map<Slab, Pose>();
  /** Nearly all of them lie as they lay a frame ago. */
  private poseNow(slab: Slab, up = 0, flip = 0): Pose {
    const { tiltX, tiltY, z, here } = slab;
    // Under the ice they lie dead flat.
    const { iced } = this.hockey.play;
    if (iced > 0) return poseOf(slab, 0, 0, 1 - iced);
    if (tiltX !== 0 || tiltY !== 0 || z + up !== 0 || flip !== 0 || here !== 1)
      return poseOf(slab, up, flip);
    let rest = this.rests.get(slab);
    if (rest === undefined) this.rests.set(slab, (rest = poseOf(slab)));
    return rest;
  }
  private slabNow(slab: Slab, pose: Pose): SlabNow {
    const ofMonth = this.rings.own(slab.number - 1);
    return {
      pose,
      size: [slab.w, slab.h],
      tile: slab.tile,
      at: slab.at,
      settle: slab.settle,
      colour: slab.colour + (1 - slab.colour) * ofMonth,
      ofMonth,
      alone: slab.alone,
      only: slab.only,
      ringed: slab.ringed,
      fade: slab.here,
    };
  }

  /** How the crystal is, wherever it is. */
  private held(low: Pose): Pose {
    return lifted(this.eye, low, this.hand, this.up, this.tilt);
  }
  /** Half the longer side of the front as that stands on the crystal's foot, in the crystal's radii. */
  private frontHalf(slab: Slab, sizes: Sizes): number {
    const { eye, hand } = this;
    const { at, k } = this.lies(sizes);
    return frontHalf(slab, { r: k, s: eye.see(at).s }, hand.r, slab.up);
  }
  /**
   * It is the same thing on the crystal's foot as on the floor, as it lay and as large as it was, and its shade stays
   * where it lay. Further up what is in the glass has come for it.
   */
  private onFoot(slab: Slab, glass: Pose, sizes: Sizes): SlabNow {
    const lay = this.poseNow(slab);
    const own = between(lay.q, LEVEL, smooth(0, 0.3, slab.up));
    const q = after(glass.q, own);
    const half = this.frontHalf(slab, sizes) * glass.k;
    return {
      ...this.slabNow(slab, {
        at: add(glass.at, spin(q, [0, 0, UNDER_GLASS]), -1),
        q,
        k: (2 * half) / Math.max(slab.w, slab.h),
      }),
      fade: 1 - clamp((slab.up - GOES) / (GONE - GOES), 0, 1),
      lay: { pose: lay, shade: 1 - smooth(0, 0.3, slab.up) },
    };
  }

  private gem(low: Pose, pose: Pose, up: number, sizes: Sizes): GemNow {
    const slab = this.inGlass;
    const { glow, tilt } = this;
    const { game, evened: even } = this.hockey.play;
    const strong =
      glow.strength *
      (1 + glow.reach * 0.8 + (game?.viewed ?? 0) * (this.dark ? 0.9 : 3)) *
      (1 - even * 0.86) *
      (this.dark ? 1 : 0.42) *
      (1 - smooth(0, 0.45, up));
    return {
      pose,
      lies:
        (pose.at[2] < -0.03 ? 0 : 1 - even) *
        (1 - smooth(0, 0.25, up)) *
        (1 - smooth(0.12, 0.5, this.crystal.z / Math.max(0.2, low.k))),
      holds:
        slab !== null && up > 0
          ? {
              ...this.slabNow(slab, pose),
              colour: 1,
              ofMonth: 0,
              ringed: false,
              // The light behind it, brightest where it has been turned toward.
              glow: [
                smooth(0.15, 0.8, up) *
                  (this.dark ? 0.92 : 0.72) *
                  glow.strength,
                clamp(0.5 - Math.sin(tilt.a) * 0.62, 0.02, 0.98),
                clamp(0.47 - Math.sin(tilt.b) * 0.7, 0.05, 0.95),
              ],
            }
          : null,
      shows: smooth(0, COMES_BY, up),
      front:
        slab === null
          ? null
          : { half: this.frontHalf(slab, sizes), share: shareOf(up) },
      back: tilt.backs,
      half: this.backHalf(slab),
      under: this.itsBack,
      glow: times(glow.tone, strong),
    };
  }

  /** At rest it is as large on the screen as the front is there, through the glass. */
  private backHalf(slab: Slab | null): readonly [number, number] {
    const { rows, cols } = slab?.tile ?? { rows: 1, cols: 1 };
    const { eye, hand, tilt } = this;
    return heldHalf(sidesOf(rows, cols), eye.f / hand.r, tilt.a);
  }
  private light(low: Pose, up: number): Light {
    const { frame, whole, cam } = this.view;
    const { glow } = this;
    const all = Math.hypot(frame.w, frame.h) / whole.s;
    const near = clamp(Math.min(frame.w, frame.h) * 0.46, 170, 360) / cam.s;
    const wide = glow.reach;
    const [x, y, z] = low.at;
    const lamp = [
      x,
      y,
      z + Math.max(0.42, low.k * 0.55 + wide * all * 0.1),
      mix(Math.max(2.3, near), all, clamp(wide, 0, 1)),
    ] as const;
    // Down under the ice it lights nothing.
    const { game, evened: even } = this.hockey.play;
    const strong =
      glow.strength * (1 - 0.72 * smooth(0, 0.8, up)) * (1 - (game?.down ?? 0));
    const by = (k: number): V3 => times(glow.tone, k * strong);
    const own: Light = this.dark
      ? {
          sun: SUN,
          sunCol: [0.17, 0.2, 0.29],
          sky: [0.115, 0.13, 0.19],
          earth: [0.05, 0.055, 0.08],
          shine: 0.24,
          lamp,
          lampCol: by(mix(2.5, 1.7, wide)),
        }
      : {
          sun: SUN,
          sunCol: [1.3, 1.23, 1.1],
          sky: [0.4, 0.42, 0.465],
          earth: [0.36, 0.35, 0.34],
          shine: 0,
          lamp,
          lampCol: by(mix(0.42, 0.34, wide)),
        };
    return evened(own, even, this.dark);
  }

  private footOf(animal: Animal): V3 {
    if (animal !== this.world.herd.rides)
      return [animal.x, -animal.y, 0.004 + animal.base];
    const size = this.crystal.size(this.sizes());
    return [
      this.crystal.x,
      -this.crystal.y - size * 0.12,
      this.crystal.z + size * HIGH * 0.97,
    ];
  }
  private figuresNow(): FigureNow[] {
    const { herd } = this.world;
    const wide = herd.width(this.view.cam.s);
    const table = this.tablePose;
    const { game, door } = this.hockey.play;
    // One goes down with its puzzle.
    const sinks = (a: Animal): number =>
      this.world.table.away ? sunk(a.here) : 0;
    // While the table is up they are under it.
    const clear = ({ x, y }: Animal): number =>
      1 -
      this.top.up * (1 - smooth(0, 0.3, clearOf(x, -y, table, this.chairs)));
    const { rings, dark } = this;
    const month = rings.lit(dark);
    // As much light as the puzzle it stands on has.
    const lit = (a: Animal): number => {
      if (month === null) return 1;
      const on = a === herd.rides ? null : this.world.slabAt(a.x, a.y);
      return on === null
        ? month.ground
        : Math.min(1, rings.light(on.number - 1, dark));
    };
    return [...herd.animals.values()].flatMap((a) =>
      a.home === null
        ? []
        : [
            {
              kind: a.kind,
              foot: add(this.footOf(a), [0, 0, sinks(a)]),
              wide,
              high: a.high,
              lean: a.lean,
              squash: clamp(a.squash, -0.3, 0.3),
              lit: lit(a),
              here:
                a.here *
                (game === null
                  ? this.figuresHere * clear(a)
                  : game.presence(a.kind)),
              // Whoever plays is over its mallet, and under a glass that is nearer. What one carries is before it.
              ...(game?.kind === a.kind && { near: 0.1, isBefore: true }),
              ...(game === null && door.carries(a.kind) && { near: 0 }),
            },
          ],
    );
  }
  /** The animal all of the squares make at the end: of those the crew has, one that is plain from far off. */
  private star(): string {
    const leads = this.world.slabs.map(({ tile }) => {
      const kind = tile?.lead?.kind ?? null;
      return kind !== null && this.painter.has(kind) ? kind : null;
    });
    const has = [...standingOn(leads).keys()];
    return PLAIN_ANIMALS.find((kind) => has.includes(kind)) ?? has[0] ?? "";
  }
  private pictureAt(): readonly [number, number, number] {
    const { x0, x1, y0, y1 } = this.edges;
    const { x, y, s } = this.eye.see([(x0 + x1) / 2, -(y0 + y1) / 2, 0]);
    return [x, y, Math.min(x1 - x0, y1 - y0) * s * 1.42];
  }

  // The words, on a small card that stands on the floor

  private plateFor: unknown = null;
  private placePlate(): void {
    const { plate } = this;
    const by =
      this.full &&
      this.playing === null &&
      this.through === null &&
      !this.hockey.isOn
        ? this.byPlate()
        : null;
    plate.style.visibility = by === null ? "hidden" : "visible";
    if (by === null) return void (this.plateFor = null);
    const { w, h, inset } = this.view.frame;
    // Then it is beside the bell, and no wider than the room there.
    plate.toggleAttribute("data-beside", by.under);
    const size = { w: plate.offsetWidth, h: plate.offsetHeight };
    const { keeps } = bellAt(this.view.frame);
    plate.style.setProperty("--most", `${keeps.x0 - 20}px`);
    const room = { w, h, top: inset.t * 0.6 };
    const at = plateAt(
      this.view.near ? room : { ...room, keeps },
      size,
      by,
      by.under,
    );
    plate.style.transform = `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px)`;
    plate.style.setProperty("--push", this.push.effort.toFixed(3));
    if (this.looked === this.plateFor) return;
    // Another card for another thing: it is stood up in its place.
    this.plateFor = this.looked;
    if (!this.world.still)
      plate.firstElementChild?.animate(
        [
          { transform: "perspective(500px) rotateX(-70deg)", opacity: 0.2 },
          { transform: "perspective(500px) rotateX(0)", opacity: 1 },
        ],
        { duration: 190, easing: "cubic-bezier(.2,.9,.3,1.15)" },
      );
  }
  private byPlate(): (By & { readonly under: boolean }) | null {
    const { looked, eye } = this;
    if (looked === "table" && (this.top.up > 0.5 || this.top.stays)) {
      // As the table is once it is up, so that the card is in its place before that and stays there.
      const { x, y, r } = this.rim.onScreen;
      const top = y - r * 1.38;
      // On the smallest phone there is no room over it, and the card stays in its place under all of them.
      if (top > PLATE_HIGH + this.view.frame.inset.t * 0.6)
        return { x, top, foot: y + r * 1.7, under: false };
    }
    const { up } = this;
    if (up > 0.5) {
      const { x, y, r } = this.hand;
      return { x, top: y - r * 1.04, foot: y + r * 1.04, under: false };
    }
    if (this.view.near && looked !== null && looked !== "table") {
      const half = looked.h / 2;
      const at = eye.see([looked.x, -looked.y, 0]);
      const { w, h } = this.view.frame;
      // Once it has gone out of view there is nothing here to say.
      if (at.x < 0 || at.x > w || at.y < 0 || at.y > h) return null;
      return {
        x: at.x,
        top: at.y - half * at.s,
        foot: at.y + half * at.s,
        under: false,
      };
    }
    // Always in the one place under all of it, so that it can be read while things move.
    const { x0, x1, y0, y1 } = this.edges;
    const foot = eye.see([(x0 + x1) / 2, -y1, 0]);
    const head = eye.see([(x0 + x1) / 2, -y0, 0]);
    const x = this.view.frame.w / 2;
    return {
      x,
      top: head.y,
      foot: Math.max(foot.y + 6, this.crystalFoot(x)),
      under: true,
    };
  }

  /** How far down the screen the crystal comes over a card with its middle here. It pushes the card along. */
  private crystalFoot(x: number): number {
    const low = this.lies();
    const at = this.eye.see(low.at);
    const r = low.k * at.s;
    const aside = Math.max(0, Math.abs(at.x - x) - this.plate.offsetWidth / 2);
    return aside >= r ? 0 : at.y + Math.sqrt(r * r - aside * aside);
  }

  dispose(): void {
    this.hockey.stop();
    this.off.abort();
    cancelAnimationFrame(this.raf);
    clearTimeout(this.wakes);
    this.sound.close();
    this.baker.close();
    this.painter.dispose();
    this.canvas.remove();
  }
}
