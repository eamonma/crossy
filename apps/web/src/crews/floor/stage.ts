// The floor on the page: fingers, the mouse and the wheel in; the world stepped and drawn while anything
// moves and not at all when nothing does; and what is being looked at out, for the words (CrewFloor.tsx).
//
// One finger belongs to two things on a phone, the floor and the page that scrolls. So: up and down is
// always the page's (`touch-action: pan-y`), and the browser takes the finger back the moment it goes that
// way. Sideways plays a puzzle, and once it has begun it may go anywhere. A finger that keeps still picks
// a slab up, and then the page stays where it is until the slab is down. Two fingers are the floor's:
// closer, further and along. An animal follows the same rule: sideways or held still it comes up, and up
// and down is the page. The table alone is turned whichever way the finger goes, since a turn goes every
// way: that is the one small place a page cannot be scrolled from.
import type { CrewTile, TilePlace } from "@crossy/protocol";
import {
  clamp,
  colourAtRest,
  edgesOf,
  fit,
  inView,
  moveTo,
  toFloor,
  toScreen,
} from "./camera";
import type { Camera, Frame } from "./camera";
import { loadFigure, spotOn } from "./figures";
import type { Look, Pressed } from "./look";
import { Painter } from "./painter";
import type { Table } from "./painter";
import { Sound } from "./sound";
import { SLAB } from "./measures";
import { World, placedAt } from "./world";
import type { Hand, Slab } from "./things";
import type { Told } from "./world";

/** How long a finger keeps still to pick a slab up. */
const HOLD_MS = 360;
/** Two presses this close are one, that holds the slab up. */
const TWICE_MS = 380;
/** Two fingers that come down within this are two of one hand. */
const TOGETHER_MS = 420;
/** As fast as this sideways, in pixels a second, a slab in the hand turns over. */
const FLICK = 1250;
/** How near the canvas's edge a finger brings the floor along. */
const EDGE = 46;

/** What somebody is looking at. */
export interface Looking {
  readonly tile: CrewTile | null;
  /** How many squares are in while it is played, or null at rest. */
  readonly placed: number | null;
  /** Held up large. */
  readonly closer: boolean;
  /** An animal of this kind was touched, and `tile` is the puzzle it stands for. */
  readonly kind: string | null;
  /** The table is turned back, or was touched: how many puzzles are shown, `tile` the last of them. */
  readonly shown: number | null;
}

export interface StageEvents {
  look(looking: Looking): void;
  /** Whether the view is closer than the whole, and as close as it goes. */
  zoom(near: boolean): void;
  /** The words for an underside. */
  underside(tile: CrewTile): Pressed;
  /** The canvas can no longer be drawn on. */
  lost(): void;
}

interface Finger {
  readonly id: number;
  readonly key: string;
  readonly touch: boolean;
  readonly x0: number;
  readonly y0: number;
  readonly since: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  last: number;
  hold: number | undefined;
  mode: Hand["mode"] | "pair" | "pinned" | "spent";
  dragged: boolean;
  /** It kept still on an animal, so it may go any way now. */
  free: boolean;
}
interface Pair {
  readonly a: Finger;
  readonly b: Finger;
  readonly apart: number;
  readonly s: number;
  readonly held: TilePlace;
}

export class Stage {
  readonly world: World;
  readonly sound: Sound;
  readonly canvas: HTMLCanvasElement;
  private readonly painter: Painter;
  private readonly fingers = new Map<number, Finger>();
  private readonly off = new AbortController();
  private readonly asked = new Set<string>();
  private pair: Pair | null = null;
  private frame: Frame = { w: 1, h: 1, inset: { l: 0, r: 0, t: 0, b: 0 } };
  private places: readonly TilePlace[] = [];
  private cam: Camera = { x: 0, y: 0, s: 80 };
  private whole: Camera = this.cam;
  /** Where the view is gliding, from where, and how far it has got. */
  private glide: {
    from: Camera;
    to: Camera;
    k: number;
    seconds: number;
  } | null = null;
  private near = false;
  private pressed: { at: number; slab: Slab | null } = { at: 0, slab: null };
  private looked: Slab | null = null;
  /** The words are the table's. */
  private turning = false;
  private square = -1;
  private raf = 0;
  private then = 0;
  /** The Control key itself is down: a wheel is then the browser's own zoom, and not a trackpad's pinch. */
  private control = false;
  /** Frames drawn, for the checks that it stops. */
  drawn = 0;

  constructor(
    private readonly host: HTMLElement,
    private readonly events: StageEvents,
    { sound, still }: { sound: boolean; still: boolean },
  ) {
    this.canvas = document.createElement("canvas");
    this.canvas.className = "crew-floor-canvas";
    this.canvas.setAttribute("aria-hidden", "true");
    this.painter = new Painter(this.canvas);
    host.prepend(this.canvas);
    this.sound = new Sound(sound);
    this.world = new World((told) => this.heard(told), spotOn);
    this.world.still = still;
    this.listen();
  }

  // What is laid, and what it looks like

  lay(places: readonly TilePlace[], tiles: readonly CrewTile[]): void {
    const grew = this.places.length > 0 && places.length > this.places.length;
    this.places = places;
    this.world.lay(places, tiles);
    this.painter.lay(tiles);
    for (const kind of this.world.herd.animals.keys()) this.fetch(kind);
    this.refit(grew);
  }
  /** An animal comes when it comes, and stands up in its place. */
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
    this.painter.dress(look);
    for (const slab of this.world.slabs)
      if (slab.up > 0 && slab.tile !== null)
        this.painter.press(slab, this.events.underside(slab.tile));
    this.wake();
  }
  setTable(table: Table): void {
    this.painter.setTable(table);
    this.wake();
  }
  setStill(still: boolean): void {
    this.world.still = still;
  }
  /** The canvas's size, and what stands over its edges. */
  resize(frame: Frame): void {
    this.frame = frame;
    // Past two and a half a phone draws pixels nobody can see.
    this.painter.resize(frame, Math.min(devicePixelRatio || 1, 2.5));
    this.refit(false);
  }
  private refit(slowly: boolean): void {
    this.whole = fit(this.frame, edgesOf(this.places));
    // The words grow while a puzzle is held up, and the floor behind it stays as it was.
    if (this.world.pinned !== null) this.hold(this.world.pinned.slab);
    else if (!this.near) this.go(this.whole, slowly ? 0.7 : 0);
    this.wake();
  }

  // Words

  private show(slab: Slab | null, placed: number | null = null): void {
    this.looked = slab;
    this.turning = false;
    this.world.herd.shown = null;
    this.events.look({
      tile: slab?.tile ?? null,
      placed,
      closer: slab !== null && this.world.pinned?.slab === slab,
      kind: null,
      shown: null,
    });
  }
  /** An animal answers for the puzzle it stands for, which keeps only the squares of whoever it is for. */
  private showAnimal(kind: string): void {
    const home = this.world.herd.animals.get(kind)?.home;
    if (home == null) return;
    this.looked = home;
    this.turning = false;
    this.world.herd.shown = kind;
    this.events.look({
      tile: home.tile,
      placed: null,
      closer: false,
      kind,
      shown: null,
    });
  }
  private showNight(): void {
    const shown = Math.round(this.world.table.shown);
    this.looked = null;
    this.turning = true;
    this.world.herd.shown = null;
    this.events.look({
      tile:
        this.world.slabs.find((slab) => slab.tile?.number === shown)?.tile ??
        null,
      placed: null,
      closer: false,
      kind: null,
      shown,
    });
  }
  private slabOf(gameId: string): Slab | null {
    return (
      this.world.slabs.find((slab) => slab.tile?.gameId === gameId) ?? null
    );
  }

  // The controls and the keyboard

  /** Ring a puzzle for whoever moves by keyboard, or nobody. */
  ring(gameId: string | null): void {
    for (const slab of this.world.slabs) slab.ringed = false;
    const slab = gameId === null ? null : this.slabOf(gameId);
    if (slab !== null) {
      slab.ringed = true;
      this.world.light(slab);
      if (this.world.pinned === null) this.show(slab);
      const at = toScreen(this.frame, this.cam, slab);
      const { w, h, inset } = this.frame;
      if (
        this.near &&
        (at.x < 60 || at.y < 60 || at.x > w - 60 || at.y > h - inset.b - 40)
      )
        this.go({ x: slab.x, y: slab.y, s: this.cam.s }, 0.35);
    }
    this.wake();
  }
  /** Hold a puzzle up large, or put it back. */
  closer(gameId: string | null): void {
    const slab = gameId === null ? null : this.slabOf(gameId);
    if (slab === null) this.putBack();
    else this.hold(slab);
    this.wake();
  }
  turnOver(): void {
    if (this.world.pinned !== null) this.world.turnOver(this.world.pinned.slab);
    this.wake();
  }
  /** Show the held puzzle as far as `to`. At the end it is at rest again. */
  play(to: number): void {
    const slab = this.world.pinned?.slab;
    if (slab?.tile == null) return;
    if (to >= 1) this.world.letPlay(slab);
    else this.world.play(slab, "slider", to);
    this.show(slab, to >= 1 ? null : placedAt(slab.tile, to));
    this.wake();
  }
  /** An animal, for whoever moves by keyboard: what it stands for, and with `hops` it answers. */
  animal(kind: string | null, hops = false): void {
    if (kind === null) this.world.herd.shown = null;
    else this.showAnimal(kind);
    if (kind !== null && hops) this.world.herd.hop(kind);
    this.wake();
  }
  /** Hold the table where this many puzzles are shown, or let it wind forward. */
  turnTo(shown: number | null): void {
    if (shown === null) {
      if (this.world.table.hand === "keys") this.world.table.letGo(0);
    } else this.world.table.hold(shown);
    this.wake();
  }
  zoomBy(times: number): void {
    const { w, h, inset } = this.frame;
    const [px, py] = [w / 2, (h - inset.b + inset.t) / 2];
    const to = moveTo(
      this.frame,
      this.cam,
      this.whole,
      edgesOf(this.places),
      (this.glide?.to.s ?? this.cam.s) * times,
      px,
      py,
      toFloor(this.frame, this.cam, px, py),
    );
    this.setNear(to.s > this.whole.s * 1.001);
    this.go(to, 0.3);
  }
  showAll(): void {
    this.setNear(false);
    this.go(this.whole, 0.5);
  }

  private hold(slab: Slab): void {
    const { w, h, inset } = this.frame;
    const [wide, high] = [w - inset.l - inset.r, h - inset.t - inset.b];
    const at = toFloor(
      this.frame,
      this.cam,
      inset.l + wide / 2,
      inset.t + high / 2,
    );
    const size = Math.min(460, wide * 0.88, high * 0.9) / this.cam.s;
    const { pinned } = this.world;
    if (pinned?.slab === slab) Object.assign(pinned, { ...at, size });
    else this.world.pin(slab, at.x, at.y, size);
    this.show(slab);
  }
  private putBack(): void {
    const { pinned } = this.world;
    if (pinned === null) return;
    this.world.unpin();
    this.show(pinned.slab);
  }

  // Sound

  private heard(told: Told): void {
    if (told.what === "night") {
      const { table } = this.world;
      this.sound.hear(told, told.shown * 7, 0);
      // The words go forward with it, unless something else has been touched since.
      if (this.turning || table.hand !== null) this.showNight();
      return;
    }
    if ("kind" in told) {
      const animal = this.world.herd.animals.get(told.kind)!;
      return this.sound.hear(told, told.kind.length, this.panOf(animal));
    }
    const { tile } = told.slab;
    if (told.what === "lift" && tile !== null) {
      this.painter.press(told.slab, this.events.underside(tile));
      try {
        navigator.vibrate?.(8);
      } catch {
        // Not everywhere, and never needed.
      }
    }
    this.sound.hear(told, (tile?.number ?? 0) * 7, this.panOf(told.slab));
  }
  private panOf(at: TilePlace): number {
    const { x } = toScreen(this.frame, this.cam, at);
    return (x / this.frame.w) * 1.2 - 0.6;
  }

  // Fingers

  private listen(): void {
    const { canvas } = this;
    const { signal } = this.off;
    const on = <K extends keyof HTMLElementEventMap>(
      name: K,
      run: (e: HTMLElementEventMap[K]) => void,
      how: AddEventListenerOptions = {},
    ): void => canvas.addEventListener(name, run, { signal, ...how });
    on("pointerdown", (e) => this.comes(e));
    on("pointermove", (e) => this.moves(e));
    on("pointerup", (e) => this.goes(e, true));
    on("pointercancel", (e) => this.goes(e, false));
    on("contextmenu", (e) => e.preventDefault());
    // The browser is asked to leave a finger alone only while the floor has it.
    const keep = (e: TouchEvent): void => {
      if (e.cancelable && (e.touches.length > 1 || this.floorHasIt()))
        e.preventDefault();
    };
    on("touchstart", keep, { passive: false });
    on("touchmove", keep, { passive: false });
    on("wheel", (e) => this.wheels(e), { passive: false });
    // Safari's pinch, on a trackpad and on a phone, where the fingers themselves are read above.
    let from = 1;
    const pinch = (e: Event): void => {
      e.preventDefault();
      if (this.fingers.size > 0) return;
      const { scale, clientX, clientY } = e as Event & {
        scale: number;
        clientX: number;
        clientY: number;
      };
      if (e.type === "gesturestart") from = this.cam.s;
      else this.zoomAt(from * scale, ...this.point({ clientX, clientY }));
    };
    canvas.addEventListener("gesturestart", pinch, { signal, passive: false });
    canvas.addEventListener("gesturechange", pinch, { signal, passive: false });
    canvas.addEventListener(
      "webglcontextlost",
      (e) => {
        e.preventDefault();
        cancelAnimationFrame(this.raf);
        this.events.lost();
      },
      { signal },
    );
    const key = (e: KeyboardEvent): void => {
      this.control = e.ctrlKey || e.metaKey;
    };
    window.addEventListener("keydown", key, { signal });
    window.addEventListener("keyup", key, { signal });
    window.addEventListener("blur", () => (this.control = false), { signal });
  }

  private point(e: { clientX: number; clientY: number }): [number, number] {
    const box = this.canvas.getBoundingClientRect();
    return [e.clientX - box.left, e.clientY - box.top];
  }
  private floorHasIt(): boolean {
    for (const f of this.fingers.values())
      if (
        f.mode === "carry" ||
        f.mode === "pair" ||
        f.mode === "table" ||
        f.free ||
        (f.mode === "pinned" && f.dragged) ||
        this.world.hands.get(f.key)?.moved === true
      )
        return true;
    return false;
  }

  private comes(e: PointerEvent): void {
    if (e.button !== 0) return;
    this.sound.start();
    this.canvas.setPointerCapture(e.pointerId);
    const [x, y] = this.point(e);
    const now = e.timeStamp;
    const finger: Finger = {
      id: e.pointerId,
      key: `finger-${e.pointerId}`,
      touch: e.pointerType !== "mouse",
      x0: x,
      y0: y,
      since: now,
      x,
      y,
      vx: 0,
      vy: 0,
      last: now,
      hold: undefined,
      mode: "spent",
      dragged: false,
      free: false,
    };
    this.fingers.set(e.pointerId, finger);
    const { world, cam } = this;
    if (world.pinned !== null) {
      const on = this.onPinned(x, y);
      if (on === null) return this.putBack();
      finger.mode = "pinned";
      this.lean(on);
      return this.wake();
    }
    this.glide = null;
    const at = toFloor(this.frame, cam, x, y);
    // Large enough to read, whatever the view.
    const big = Math.max(
      SLAB * 1.3,
      clamp(Math.min(this.frame.w, this.frame.h) * 0.44, 150, 270) / cam.s,
    );
    const hand = world.down(finger.key, at.x, at.y, {
      s: cam.s,
      big,
      over: !finger.touch
        ? 0
        : world.herd.at(at.x, at.y, cam.s) !== null
          ? 62 / cam.s
          : big * 0.5 + 44 / cam.s,
    });
    finger.mode = hand.mode;
    // A touch may be the page about to scroll, so its words wait until it is not.
    if (!finger.touch && hand.slab !== null) this.show(hand.slab);
    if (hand.animal !== null && !finger.touch)
      this.showAnimal(hand.animal.kind);
    if (hand.animal !== null)
      finger.hold = window.setTimeout(() => {
        finger.free = true;
        this.showAnimal(hand.animal!.kind);
      }, HOLD_MS);
    if (hand.mode === "table") this.canvas.style.cursor = "grabbing";
    if (hand.mode === "slab")
      finger.hold = window.setTimeout(() => {
        if (hand.moved || finger.mode !== "slab" || this.pair !== null) return;
        const slab = world.lift(finger.key);
        if (slab === null) return;
        finger.mode = "carry";
        this.feed(finger);
        this.show(slab);
        this.wake();
      }, HOLD_MS);
    this.wake();
  }

  private moves(e: PointerEvent): void {
    const [x, y] = this.point(e);
    const finger = this.fingers.get(e.pointerId);
    if (finger === undefined) {
      if (e.pointerType === "mouse") this.hover(x, y);
      return;
    }
    const dt = Math.max(1, e.timeStamp - finger.last) / 1000;
    const k = 1 - Math.exp(-dt / 0.035);
    finger.vx += ((x - finger.x) / dt - finger.vx) * k;
    finger.vy += ((y - finger.y) / dt - finger.vy) * k;
    const [dx, dy] = [x - finger.x, y - finger.y];
    Object.assign(finger, { x, y, last: e.timeStamp });
    if (finger.mode === "pinned") this.playsPinned(finger);
    else if (this.pairs(finger)) this.movesPair();
    else if (finger.mode === "ground") {
      // A finger on bare ground is the page's, so only the mouse takes the floor along.
      if (!finger.touch && this.near) {
        const held = toFloor(this.frame, this.cam, x - dx, y - dy);
        this.lookFrom(this.cam.s, x, y, held);
      }
    } else if (finger.mode !== "spent" && finger.mode !== "pair")
      this.feed(finger);
    this.wake();
  }

  private goes(e: PointerEvent, itself: boolean): void {
    const finger = this.fingers.get(e.pointerId);
    if (finger === undefined) return;
    this.fingers.delete(e.pointerId);
    clearTimeout(finger.hold);
    // It stopped before it left.
    if (e.timeStamp - finger.last > 70) finger.vx = finger.vy = 0;
    const { world } = this;
    if (finger.mode === "pinned") {
      const { pinned } = world;
      if (pinned === null) return;
      pinned.leanX = pinned.leanY = 0;
      world.letPlay(pinned.slab);
      if (!finger.dragged && itself && e.timeStamp - this.pressed.at > 500)
        this.putBack();
      else this.show(pinned.slab);
      return this.wake();
    }
    if (finger.mode === "pair") {
      this.pair = null;
      for (const other of this.fingers.values())
        if (other.mode === "pair") other.mode = "spent";
      return;
    }
    const hand = world.hands.get(finger.key);
    if (hand === undefined) return;
    hand.vx = finger.vx / this.cam.s;
    hand.vy = finger.vy / this.cam.s;
    world.up(finger.key, itself);
    if (itself || hand.moved) this.wasOn(hand, e.timeStamp);
    this.wake();
  }

  /** The words stay on what was touched last. Two quick presses hold a slab up. */
  private wasOn({ mode, moved, slab, animal }: Hand, now: number): void {
    if (animal !== null) return this.showAnimal(animal.kind);
    if (mode === "table") return this.showNight();
    if (slab === null || mode === "ground") return;
    const twice =
      mode === "slab" &&
      !moved &&
      this.pressed.slab === slab &&
      now - this.pressed.at < TWICE_MS;
    this.pressed = { at: now, slab: twice || moved ? null : slab };
    if (twice) this.hold(slab);
    else this.show(slab);
  }

  /** A finger's place on the floor, given to the world. */
  private feed(finger: Finger): void {
    const { world, frame, cam } = this;
    const hand = world.hands.get(finger.key);
    if (hand === undefined) return;
    const carried = hand.mode === "carry";
    // A slab in the hand stays in sight.
    const { free } = finger;
    const half = carried
      ? Math.min(frame.w / 2, (hand.big * cam.s) / 2 - 8)
      : 0;
    const at = toFloor(
      frame,
      cam,
      clamp(finger.x, half, frame.w - half),
      carried ? Math.max(finger.y, half + hand.over * cam.s) : finger.y,
    );
    // A touch plays only once it has gone sideways: up and down is the page about to scroll.
    const sideways =
      !finger.touch ||
      free ||
      hand.mode === "table" ||
      hand.moved ||
      Math.abs(finger.x - finger.x0) > Math.abs(finger.y - finger.y0);
    world.move(
      finger.key,
      at.x,
      at.y,
      finger.vx / cam.s,
      finger.vy / cam.s,
      sideways,
    );
    if (hand.moved) clearTimeout(finger.hold);
    if (carried) {
      if (Math.abs(finger.vx) > FLICK && hand.slab !== null)
        world.turnOver(hand.slab);
    } else if (hand.moved && hand.animal !== null) {
      if (this.world.herd.shown !== hand.animal.kind)
        this.showAnimal(hand.animal.kind);
    } else if (hand.moved && hand.slab !== null) this.plays(hand.slab);
  }

  private plays(slab: Slab): void {
    if (slab.tile === null) return;
    const placed = placedAt(slab.tile, slab.to);
    if (placed === this.square && slab === this.looked) return;
    this.square = placed;
    const who = slab.tile.squares[slab.tile.order[Math.max(0, placed - 1)]!];
    this.sound.square(who ?? 0, this.panOf(slab));
    this.show(slab, placed);
  }

  // A slab held up

  private onPinned(x: number, y: number): { u: number; v: number } | null {
    const { pinned } = this.world;
    if (pinned === null) return null;
    const at = toScreen(this.frame, this.cam, pinned);
    const half = (pinned.size * at.s) / 2;
    const [u, v] = [(x - at.x) / half, (y - at.y) / half];
    return Math.abs(u) < 1.05 && Math.abs(v) < 1.05
      ? { u: clamp(u, -1, 1), v: clamp(v, -1, 1) }
      : null;
  }
  private lean({ u, v }: { u: number; v: number }): void {
    const { pinned } = this.world;
    if (pinned === null) return;
    pinned.leanX = -v * 0.12;
    pinned.leanY = u * 0.12;
  }
  private playsPinned(finger: Finger): void {
    const { pinned } = this.world;
    if (pinned?.slab.tile == null) return;
    const on = this.onPinned(finger.x, finger.y);
    if (on !== null) this.lean(on);
    const [ax, ay] = [
      Math.abs(finger.x - finger.x0),
      Math.abs(finger.y - finger.y0),
    ];
    if (!finger.dragged && !(ax > 6 && (!finger.touch || ax > ay))) return;
    finger.dragged = true;
    const at = toScreen(this.frame, this.cam, pinned);
    const u = (finger.x - at.x) / (pinned.size * at.s);
    this.world.play(pinned.slab, "pinned", (u + 0.44) / 0.88);
    this.plays(pinned.slab);
  }

  // Closer, further and along

  private setNear(near: boolean): void {
    if (this.near === near) return;
    this.near = near;
    this.events.zoom(near);
  }
  /** Two fingers that came down together are one hand, whatever each came down on. */
  private pairs(finger: Finger): boolean {
    if (this.pair !== null) return finger.mode === "pair";
    const free = [...this.fingers.values()].filter(
      (f) => f.mode === "slab" || f.mode === "ground",
    );
    const [a, b] = free;
    if (
      a === undefined ||
      b === undefined ||
      free.length > 2 ||
      Math.abs(a.since - b.since) > TOGETHER_MS ||
      Math.hypot(finger.x - finger.x0, finger.y - finger.y0) < 8
    )
      return false;
    for (const f of free) {
      clearTimeout(f.hold);
      this.world.up(f.key, false);
      f.mode = "pair";
    }
    this.glide = null;
    this.pair = {
      a,
      b,
      apart: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)),
      s: this.cam.s,
      held: toFloor(this.frame, this.cam, (a.x + b.x) / 2, (a.y + b.y) / 2),
    };
    return true;
  }
  private movesPair(): void {
    if (this.pair === null) return;
    const { a, b, apart, s, held } = this.pair;
    this.lookFrom(
      s * (Math.hypot(a.x - b.x, a.y - b.y) / apart),
      (a.x + b.x) / 2,
      (a.y + b.y) / 2,
      held,
    );
  }
  private wheels(e: WheelEvent): void {
    const [x, y] = this.point(e);
    // A trackpad's pinch says Control is down when it is not. The key itself is the browser's zoom.
    if (e.ctrlKey) {
      if (this.control) return;
      e.preventDefault();
      if (this.world.pinned === null)
        this.zoomAt(this.cam.s * Math.exp(-e.deltaY * 0.011), x, y);
      return;
    }
    // With the whole in view there is nowhere to go, and the wheel is the page's.
    if (!this.near || this.world.pinned !== null) return;
    e.preventDefault();
    const line = e.deltaMode === 1 ? 16 : 1;
    const held = toFloor(this.frame, this.cam, x, y);
    this.lookFrom(this.cam.s, x - e.deltaX * line, y - e.deltaY * line, held);
  }
  private zoomAt(s: number, x: number, y: number): void {
    this.lookFrom(s, x, y, toFloor(this.frame, this.cam, x, y));
  }
  private lookFrom(s: number, x: number, y: number, held: TilePlace): void {
    this.glide = null;
    this.cam = moveTo(
      this.frame,
      this.cam,
      this.whole,
      edgesOf(this.places),
      s,
      x,
      y,
      held,
    );
    this.setNear(this.cam.s > this.whole.s * 1.001);
    this.wake();
  }
  private go(to: Camera, seconds: number): void {
    if (this.world.still || seconds === 0) {
      this.glide = null;
      this.cam = to;
    } else this.glide = { from: this.cam, to, k: 0, seconds };
    this.wake();
  }

  private hover(x: number, y: number): void {
    const { world } = this;
    const at = toFloor(this.frame, this.cam, x, y);
    const held = world.pinned !== null;
    const thing = held ? "ground" : world.under(at.x, at.y, this.cam.s).mode;
    this.canvas.style.cursor =
      this.onPinned(x, y) !== null || thing === "slab"
        ? "pointer"
        : thing === "animal" || thing === "table" || (this.near && !held)
          ? "grab"
          : "";
  }

  // Frames

  private wake(): void {
    this.world.wake();
    if (this.raf !== 0 || this.off.signal.aborted) return;
    this.then = performance.now();
    this.raf = requestAnimationFrame((now) => this.tick(now));
  }
  private tick(now: number): void {
    const dt = clamp((now - this.then) / 1000, 0.001, 0.05);
    this.then = now;
    this.raf = 0;
    if (this.advance(dt))
      this.raf = requestAnimationFrame((next) => this.tick(next));
  }
  /** One step, drawn. Whether there is another. */
  advance(dt: number): boolean {
    if (this.glide !== null) {
      const g = this.glide;
      g.k = Math.min(1, g.k + dt / g.seconds);
      const e = 1 - (1 - g.k) ** 3.2;
      this.cam = {
        x: g.from.x + (g.to.x - g.from.x) * e,
        y: g.from.y + (g.to.y - g.from.y) * e,
        s: g.from.s * (g.to.s / g.from.s) ** e,
      };
      if (g.k === 1) this.glide = null;
      this.world.wake();
    }
    this.along(dt);
    this.world.atRest = colourAtRest(
      inView(this.frame, this.cam, this.places.length),
    );
    this.world.scale = this.cam.s;
    const more = this.world.step(dt);
    this.painter.draw(this.world, this.cam, this.frame);
    this.drawn += 1;
    return more || this.glide !== null;
  }
  /** Close in, a finger near the edge brings the floor along. */
  private along(dt: number): void {
    if (!this.near) return;
    const { w, h, inset } = this.frame;
    const push = (v: number, most: number): number =>
      v < EDGE
        ? (v - EDGE) / EDGE
        : v > most - EDGE
          ? (v - most + EDGE) / EDGE
          : 0;
    for (const finger of this.fingers.values()) {
      const hand = this.world.hands.get(finger.key);
      if (hand?.moved !== true) continue;
      const [ex, ey] = [push(finger.x, w), push(finger.y, h - inset.b)];
      if (ex === 0 && ey === 0) continue;
      const held = toFloor(this.frame, this.cam, finger.x, finger.y);
      this.lookFrom(
        this.cam.s,
        finger.x - clamp(ex, -1, 1) * dt * 420,
        finger.y - clamp(ey, -1, 1) * dt * 420,
        held,
      );
      this.feed(finger);
    }
  }

  dispose(): void {
    this.off.abort();
    cancelAnimationFrame(this.raf);
    for (const finger of this.fingers.values()) clearTimeout(finger.hold);
    this.sound.close();
    this.painter.dispose();
    this.canvas.remove();
  }
}
