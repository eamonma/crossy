// Air hockey at one crew's table, as the floor steps it (stage.ts): the way in while nobody plays, and the game while its
// wall is up. Pure: no canvas, and no clock of its own.
import type { Side } from "@crossy/air-hockey";
import { Door } from "./door";
import type { DoorTold, Floor } from "./door";
import { Game } from "./game";
import type { GameTold } from "./game";
import type { Stands } from "./geometry";
import type { Aim } from "./hand";
import type { Stopped } from "./match";

export class AirHockey {
  readonly door: Door;
  game: Game | null = null;

  constructor(
    private readonly floor: Floor,
    private readonly tell: (told: DoorTold | GameTold) => void,
    /** Another number for each match. */
    private seed = Math.floor(Math.random() * 0xffffffff),
  ) {
    this.door = new Door(floor, tell);
  }

  /** The mallet is taken, or the rink was asked for, and the wall comes up. `aim` is where a hand still is. */
  take(aim: Aim | null, again: Stopped | null): void {
    if (this.game !== null || !this.door.isOn) return;
    const { door, floor } = this;
    if (!door.isOut) {
      door.isOut = true;
      this.tell({ what: "out" });
    }
    floor.view.stay();
    floor.world.putDown();
    floor.crystal.setsDown(0, 0);
    this.seed = (Math.imul(this.seed, 1_664_525) + 1_013_904_223) >>> 0;
    this.game = new Game(floor, door, this.tell, this.seed, again);
    this.game.aim = aim;
    door.fence = null;
  }
  /** All of it is gone at once: the page has gone back to being a page. */
  drop(): void {
    this.game?.drop();
    this.game = null;
  }
  /** The screen is another size. */
  refit(): void {
    this.door.refit();
    this.game?.refit();
  }
  poseOf(side: Side): Stands | null {
    return this.game === null ? this.door.poseOf(side) : this.game.poseOf(side);
  }
  /** How much there is of the ice and of its light. */
  get iced(): number {
    return this.game?.iced ?? 0;
  }
  get evened(): number {
    return this.game?.lighted ?? 0;
  }

  /** So many seconds of it, at `now` by a clock. False once nothing of it moves. */
  step(dt: number, now: number): boolean {
    if (this.game === null) return this.door.step(dt, now);
    const busy = this.game.step(dt);
    if (this.game.isOver) this.game = null;
    return busy;
  }
}
