// The things on the floor as plain numbers, for what moves them (world.ts, herd.ts) and what draws them
// (painter.ts).
import type { CrewTile } from "@crossy/protocol";
import type { Lot } from "./ground";
import type { Table } from "./table";

export interface Slab extends Lot {
  /** Its puzzle's place in the crew's, from one. */
  readonly number: number;
  /** Null until its page has come: a white slab in its place. */
  tile: CrewTile | null;
  /** How it was set by hand: never quite level, and never the same as the next. */
  readonly levelX: number;
  readonly levelY: number;
  readonly yaw: number;
  // How it stands now, and how fast that changes.
  tiltX: number;
  tiltY: number;
  tiltVX: number;
  tiltVY: number;
  z: number;
  zv: number;
  /** On its way down into its place, new to a floor somebody is looking at. */
  falls: boolean;
  /** How far into the puzzle it shows, 0 to 1, and where that is going. */
  at: number;
  to: number;
  /** 0 while it is played, its squares sharp; 1 at rest, its colours run together. */
  settle: number;
  /** Whoever plays it: a hand, or the slider. */
  player: string | null;
  /** Colour a touch has brought up, how long that is kept, and how fast it goes after. */
  glow: number;
  keep: number;
  /** The colour it shows, 0 to 1. */
  colour: number;
  /** Taken up off the floor, and how far up it is. */
  held: boolean;
  up: number;
  upV: number;
  /** How much of it is there: 1, or less while the table is turned back to before it. */
  here: number;
  /** Whose squares alone it shows, one bit for each of its people, and how far it has come to. */
  only: number;
  wantsOnly: boolean;
  alone: number;
  /** The ring of whoever moves by keyboard. */
  ringed: boolean;
}

export interface Animal {
  readonly kind: string;
  /** The puzzle it stands for, now. */
  home: Slab | null;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** How high it is off the ground, in places. */
  high: number;
  highV: number;
  /** How it leans, rocking on its feet. */
  lean: number;
  leanV: number;
  squash: number;
  squashV: number;
  /** 0 not there, 1 there. */
  here: number;
  /** Where it has been left, away from its own spot. */
  put: { readonly x: number; readonly y: number } | null;
  /** On its way over the glaze after something shoved it. */
  slides: boolean;
  /** A place on the floor's own ground that it keeps, whatever puzzle it stands for (hockey/furniture.ts). */
  post: { readonly x: number; readonly y: number } | null;
  /** Whoever keeps it there moves it, and it does not walk by itself. */
  led: boolean;
  /** How high what it stands on is, where that is not the floor. */
  base: number;
}

/** The floor, as an animal stands on it. */
export interface Under {
  readonly table: Table;
  /** Less motion was asked for. */
  readonly still: boolean;
  /** How large the crew's puzzles are (ground.ts, `grainOf`). */
  readonly grain: number;
  slabAt(x: number, y: number): Slab | null;
  /** The slab nearest this one that lies where it should. */
  beside(slab: Slab): Slab | null;
  light(slab: Slab, wakes?: boolean): void;
}
