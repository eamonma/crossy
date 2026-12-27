// A hand on the table's rim. The one thing on the screen that answers it is the table's own angle: the view
// keeps still for as long as the table is turned, and so the rim's middle and size, which the finger is
// measured from, never depend on what the finger does. Close up, it shows all of the floor first. Pure.
import { toFloor, toScreen } from "./camera";
import { TABLE_TOP } from "./tabletop";
import type { Tabletop } from "./tabletop";
import type { View } from "./view";
import type { World } from "./world";

const GIVE_PX = 0.6;

export class Rim {
  /** Whoever is waiting for the view to have come out: a finger, where it is now, or the keyboard. */
  private waits: { x: number; y: number } | number | null = null;

  constructor(
    private readonly world: World,
    private readonly view: View,
    private readonly top: Tabletop,
  ) {}

  private get radius(): number {
    const { frame, whole } = this.view;
    return this.top.raised(
      whole.s,
      Math.min(frame.w, frame.h),
      this.view.tableRoom,
      this.world.grain,
    );
  }
  /** Its middle and its radius on the screen while it is up, whatever it is doing now. */
  get onScreen(): { x: number; y: number; r: number } {
    const k = this.radius;
    const { frame, whole } = this.view;
    const at = toScreen(frame, whole, { x: 0, y: 0, z: TABLE_TOP * k });
    return { x: at.x, y: at.y, r: k * at.s };
  }
  /** Which way from its middle a point of the screen is, on the table itself and not on the glass. */
  angleAt(x: number, y: number): number {
    const { frame, whole } = this.view;
    const at = toFloor(frame, whole, x, y, TABLE_TOP * this.radius);
    return Math.atan2(at.y, at.x);
  }

  /** A finger is never quite still, and this far to either side it is resting: about half a pixel at the rim. */
  get give(): number {
    return GIVE_PX / (this.onScreen.r * 0.75);
  }

  /** It is turned back, or held, or on its way to today: the view has to keep still. */
  get turned(): boolean {
    const { table } = this.world;
    const away = table.turn !== 0 && !table.rocks;
    return this.waits !== null || table.hand !== null || away;
  }

  take(x: number, y: number): void {
    this.waits = { x, y };
    if (this.view.near) this.view.showAll();
    this.begins();
  }
  drag(x: number, y: number): void {
    const { table } = this.world;
    if (this.waits !== null) this.waits = { x, y };
    else if (table.hand === "finger") table.drag(this.angleAt(x, y), this.give);
  }
  /** Let go here, the finger going at so many pixels a second. */
  letGo(speed: number): void {
    const { table } = this.world;
    if (this.waits !== null) this.waits = null;
    else if (table.hand !== null) table.letGo(speed);
  }
  /** By the keyboard, to where so many puzzles are; null lets it go. */
  hold(shown: number | null): void {
    if (shown === null) {
      if (this.waits !== null || this.world.table.hand === "keys")
        this.letGo(0);
      return;
    }
    this.waits = shown;
    if (this.view.near) this.view.showAll();
    this.begins();
  }
  /** Once all of the floor is in view, the table is in the hand. */
  private begins(): void {
    const { waits, world } = this;
    if (waits === null || this.view.moves) return;
    this.waits = null;
    if (typeof waits === "number") world.table.hold(waits);
    else world.table.take("finger", this.angleAt(waits.x, waits.y));
  }

  /** False once nothing moves. */
  step(dt: number): boolean {
    const { still } = this.world;
    const moves = this.view.step(dt, still);
    this.begins();
    return this.top.step(dt, this.turned, still) || moves;
  }
}
