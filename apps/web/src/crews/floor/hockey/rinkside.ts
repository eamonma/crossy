// Air hockey between the floor (stage.ts) and whoever plays it: which pointer has the mallet, when there is a hand at all,
// what is heard, what is written down and when, and what there is for the painter. The rules are match.ts, and how all of
// it moves is door.ts and game.ts.
import { AirHockey } from "./airHockey";
import type { DoorTold, Floor } from "./door";
import type { GameTold, RinkStands } from "./game";
import type { Fence } from "./fence";
import { CORNER, HALF, WALL, rinkView } from "./geometry";
import type { Stands } from "./geometry";
import { Hand } from "./hand";
import type { PointerKind } from "./hand";
import type { Read, Written } from "./keeps";
import { Match } from "./match";
import type { Score, Stopped } from "./match";
import type { MalletNow, RinkNow } from "./paint";

/** What is said of it while its wall is up. */
export interface HockeySeen {
  /** Whoever has the far end, by the title their animal stands for. */
  readonly kind: string | null;
  readonly score: Score;
  /** Whether the reader has won, once somebody has. */
  readonly hasWon: boolean | null;
  /** With floor enough at the rink's sides for what is written, half the rink's width in pixels. */
  readonly aside: number | null;
}
export interface HockeyEvents {
  /** Null once the wall is on its way down. The same thing is told once. */
  hockey(seen: HockeySeen | null): void;
  /** The mallets have come to the table, or the rink was asked for. */
  found(): void;
  /** The match that was on at this table, to be gone on with. */
  stopped(): Read | null;
  /** Null once there is none to go on with. */
  keep(stopped: Written | null): void;
  ended(score: Score, kind: string | null): void;
}
/** Seconds a rink that was asked for waits for the animals to be there. */
const WAITS = 2;
const HOLD_MS = 320;
/** The least there is of the way to the far mallet, in pixels. */
const PRESS = 24;

export type RinkPointer = Pick<PointerEvent, "pointerId" | "pointerType">;
const kindOf = ({ pointerType }: RinkPointer): PointerKind =>
  pointerType === "mouse" || pointerType === "pen" ? pointerType : "touch";

export class Rinkside {
  readonly play: AirHockey;
  /** Over the far mallet while another animal may be chosen for it. */
  chooser: HTMLElement | null = null;
  private readonly hand = new Hand();
  /** Where the mouse is, for what it looks like there. */
  private mouse: { readonly x: number; readonly y: number } | null = null;
  /** A finger that puts the glass back in its seat. */
  private slides: number | null = null;
  /** A pointer that is down on the reader's mallet beside the table, and where. */
  private takes: {
    readonly by: RinkPointer;
    x: number;
    y: number;
    readonly timer: ReturnType<typeof setTimeout>;
  } | null = null;
  /** The rink was asked for: until when it waits, once the floor has the whole screen. */
  private asked: number | "soon" | null = null;
  /** The floor has the whole screen. A picture in a page has neither wall nor mallets. */
  private isFull = false;
  private way = { isOn: false, isOut: false };
  private said = "null";
  private chooses = "";
  private isMenuOpen = false;

  constructor(
    private readonly floor: Floor,
    private readonly canvas: HTMLElement,
    private readonly events: HockeyEvents,
    private readonly hears: (told: DoorTold | GameTold) => void,
    private readonly wake: () => void,
    /** Whatever else a hand or the floor was doing is over. */
    private readonly clears: () => void,
  ) {
    this.play = new AirHockey(floor, (told) => {
      if (told.what === "out") {
        this.way = { ...this.way, isOut: true };
        this.events.found();
      }
      this.hears(told);
    });
  }

  /** The game is on, or on its way in or out. */
  get isOn(): boolean {
    return this.play.game !== null;
  }
  /** Whether there is any air hockey for whoever this is, and whether they have found it. */
  open(isOn: boolean, isOut: boolean): void {
    this.way = { isOn, isOut };
    if (!isOn) this.leave();
    this.opens();
  }
  /** The floor has the whole screen, or is a picture in its page again. */
  faces(isFull: boolean): void {
    this.isFull = isFull;
    if (!isFull) this.drop();
    this.opens();
  }
  private opens(): void {
    const { isOn, isOut } = this.way;
    this.play.door.open(isOn && this.isFull, isOut);
    this.wake();
  }
  /** The rink is what they came for, and comes up by itself once an animal is there to play. */
  ask(): void {
    this.asked = "soon";
    this.wake();
  }

  // Under a hand

  /** A pointer has come down on the reader's mallet beside the table. */
  presses(by: RinkPointer, x: number, y: number): void {
    this.play.door.press(true);
    // Kept down there it has taken it too.
    const timer = setTimeout(() => {
      if (this.takes !== null) this.takeUp(this.takes.x, this.takes.y);
    }, HOLD_MS);
    this.takes = { by, x, y, timer };
  }
  get isPressed(): boolean {
    return this.takes !== null;
  }
  /** It has moved there, or been let go: the mallet is taken. */
  takeUp(x: number, y: number, isUp = false): void {
    if (this.takes === null) return;
    const { by, timer } = this.takes;
    clearTimeout(timer);
    this.takes = null;
    this.play.door.press(false);
    this.take(by, x, y, isUp);
  }
  /** The press is over, and came to nothing. */
  forgets(): void {
    if (this.takes === null) return;
    clearTimeout(this.takes.timer);
    this.takes = null;
    this.play.door.press(false);
  }
  /** The wall comes up. `by` is what took the mallet, and `isUp` that it is no longer down. */
  private take(
    by: RinkPointer | null,
    x: number,
    y: number,
    isUp: boolean,
  ): void {
    if (this.isOn || !this.play.door.isOn) return;
    this.clears();
    this.hand.letGo();
    this.play.take(null, this.stopped);
    const { game } = this.play;
    if (game === null || by === null) return this.wake();
    const kind = kindOf(by);
    const now = performance.now() / 1000;
    if (kind === "mouse") {
      this.mouse = { x, y };
      game.points(this.hand.moves(by.pointerId, kind, x, y, now)!);
    } else if (!isUp) {
      this.hand.holds(by.pointerId, kind);
      game.points(this.hand.moves(by.pointerId, kind, x, y, now)!);
    }
    this.wake();
  }
  comes(e: RinkPointer, x: number, y: number, now: number): void {
    const { game } = this.play;
    if (game === null) return;
    const kind = kindOf(e);
    // A mouse is on the glass only by having hit it.
    if (kind !== "mouse" && game.isGlass(x, y)) {
      this.slides = e.pointerId;
      this.hand.rests(e.pointerId);
    } else {
      const aim = this.hand.comes(e.pointerId, kind, x, y, now);
      if (aim !== null) game.points(aim);
    }
    this.wake();
  }
  moves(e: RinkPointer, x: number, y: number, now: number): void {
    const { game } = this.play;
    if (game === null) return;
    const kind = kindOf(e);
    if (kind === "mouse") this.mouse = { x, y };
    if (this.slides === e.pointerId) game.slides(x, y);
    else {
      const aim = this.hand.moves(e.pointerId, kind, x, y, now);
      if (aim === null) return;
      game.points(aim);
    }
    this.wake();
  }
  goes(e: RinkPointer): void {
    this.hand.goes(e.pointerId, kindOf(e));
    const { game } = this.play;
    if (this.slides === e.pointerId) {
      this.slides = null;
      game?.letsGo();
      if (game?.isLeaving === true) this.events.keep(null);
    }
    this.wake();
  }
  /** The mouse is over something else, or over nothing of this page's. */
  leaves(): void {
    this.hand.leaves();
    this.mouse = null;
  }

  /** The way out: the wall goes down, and the match is over. */
  leave(): void {
    const { game } = this.play;
    if (game === null || game.isLeaving) return;
    this.hand.letGo();
    this.slides = null;
    game.leave();
    this.events.keep(null);
    this.canvas.style.cursor = "";
    this.says();
    this.wake();
  }
  /** The page is no longer looked at: nothing moves until there is a hand on it again. */
  stop(): void {
    this.forgets();
    if (this.play.game === null) return;
    this.hand.letGo();
    this.play.game.match.isHandDown = false;
    this.play.game.match.stop();
    this.keeps();
  }
  /** The page may be gone from here on without another word. */
  private keeps(): void {
    const stopped = this.play.game?.stopped ?? null;
    if (stopped === null) return;
    const { kind, match } = stopped;
    this.events.keep({ kind, match: match.keep() });
  }
  private drop(): void {
    this.forgets();
    this.keeps();
    this.hand.letGo();
    this.play.drop();
    this.canvas.style.cursor = "";
    this.says();
  }

  /** The menu over the far mallet is open, and nothing is played meanwhile. */
  menu(isOpen: boolean): void {
    this.isMenuOpen = isOpen;
    this.wake();
  }
  get players(): readonly string[] {
    return this.play.game?.players ?? [];
  }
  seat(kind: string): void {
    if (this.play.game?.seat(kind) !== true) return;
    // The match before it is over.
    this.events.keep(null);
    this.wake();
  }

  // Time

  step(dt: number, now: number): boolean {
    let busy = this.isAsked(now);
    const { game } = this.play;
    if (game !== null) {
      game.match.isHandDown = !this.isMenuOpen && this.hand.isThere(now);
      if (this.isMenuOpen) game.match.stop();
    }
    const hadWon = game?.match.winner ?? null;
    busy = this.play.step(dt, now) || busy;
    if (game !== null && hadWon === null && game.match.winner !== null) {
      this.events.ended(game.match.score, game.kind);
      this.events.keep(null);
    }
    this.says();
    this.looks();
    this.places();
    return busy;
  }
  private isAsked(now: number): boolean {
    const { world } = this.floor;
    if (this.asked === null || !this.isFull) return false;
    if (world.slabs.length === 0) return true;
    if (this.asked === "soon") this.asked = now + WAITS;
    const isHerdUp = [...world.herd.animals.values()].every(
      (one) =>
        one.home === null || (one.here > 0.5 && this.floor.canStand(one.kind)),
    );
    if (!isHerdUp && now < this.asked) return true;
    this.asked = null;
    this.take(null, 0, 0, true);
    return true;
  }
  private get stopped(): Stopped | null {
    const read = this.events.stopped();
    const match = read === null ? null : Match.from(read.match);
    return read === null || match === null ? null : { kind: read.kind, match };
  }
  private get aside(): number | null {
    const { cam, isBeside } = rinkView(this.floor.view.frame);
    return isBeside ? Math.ceil((HALF.x + WALL.thick) * cam.s) : null;
  }
  /** Only what has changed is told: nothing is rendered for a frame. */
  private says(): void {
    const { game } = this.play;
    const seen: HockeySeen | null =
      game === null || game.isLeaving
        ? null
        : {
            kind: game.kind,
            score: game.match.score,
            hasWon:
              game.match.winner === null ? null : game.match.winner === "near",
            aside: this.aside,
          };
    const said = JSON.stringify(seen);
    if (said === this.said) return;
    this.said = said;
    this.events.hockey(seen);
  }
  /** A mouse on its mallet is that mallet, and anywhere else it is itself. */
  private looks(): void {
    const { game } = this.play;
    if (game === null || this.mouse === null) return;
    const { x, y } = this.mouse;
    const isMallet = game.isUp && game.isWithin(x, y);
    this.canvas.style.cursor = isMallet ? "none" : "default";
  }
  private places(): void {
    const { chooser } = this;
    if (chooser === null) return;
    const far = this.play.game?.farMallet ?? null;
    const half = far === null ? 0 : Math.max(PRESS, far.r + 4);
    const at =
      far === null
        ? "hidden"
        : `${(far.x - half).toFixed(1)}px, ${(far.y - half).toFixed(1)}px`;
    const chooses = `${at} ${half.toFixed(1)}`;
    if (chooses === this.chooses) return;
    this.chooses = chooses;
    // The menu that is open stands by it, so it keeps its place.
    chooser.style.visibility = far === null ? "hidden" : "visible";
    if (far === null) return;
    chooser.style.width = chooser.style.height = `${(half * 2).toFixed(1)}px`;
    chooser.style.transform = `translate(${at})`;
  }

  // What is to be seen

  now(): RinkNow | null {
    const { door, game } = this.play;
    if (game === null && door.mallets === null && door.fence === null)
      return null;
    const mallet = (side: "near" | "far"): readonly MalletNow[] => {
      const stands: Stands | null = this.play.poseOf(side);
      if (stands === null) return [];
      const there = game?.thereOf(side) ?? door.mallets?.there ?? 0;
      return [{ side, stands, there }];
    };
    const mallets = [...mallet("far"), ...mallet("near")];
    if (game !== null)
      return {
        isGame: true,
        stands: game.rink,
        heights: game.heights,
        iced: game.iced,
        walled: game.walled,
        evened: game.lighted,
        veil: game.veil,
        mallets,
        isStoodOn: game.isStoodOn,
        lit: game.lit,
      };
    const { fence } = door;
    const heights =
      fence === null ? null : { wall: fence.profile, gaps: fence.profile };
    return {
      isGame: false,
      stands: this.standing(fence),
      heights,
      ...{ iced: 0, walled: 0, evened: 0, veil: 0, lit: null },
      mallets,
      isStoodOn: door.isStoodOn,
    };
  }
  /** A wall that shows itself is as thick on the screen as in play. */
  private standing(fence: Fence | null): RinkStands {
    if (fence === null)
      return { middle: { x: 0, y: 0 }, half: HALF, corner: CORNER, size: 1 };
    const { frame, cam } = this.floor.view;
    const size = rinkView(frame).cam.s / cam.s;
    const { middle, half } = fence;
    return { middle, half, corner: CORNER * size, size };
  }
}
