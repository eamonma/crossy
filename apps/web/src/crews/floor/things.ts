// The things on the floor as plain numbers, for what moves them (world.ts, herd.ts) and what draws them
// (painter.ts).
import type { CrewTile } from "@crossy/protocol";
import type { Table } from "./table";

export interface Slab {
  readonly x: number;
  readonly y: number;
  /** Null until its page has come: a white slab in its place. */
  tile: CrewTile | null;
  /** How it was set by hand: never quite level, and never the same as the next. */
  readonly levelX: number;
  readonly levelY: number;
  set: number;
  // How it stands now, and how fast that changes.
  tiltX: number;
  tiltY: number;
  tiltVX: number;
  tiltVY: number;
  z: number;
  zv: number;
  yaw: number;
  yawV: number;
  /** How far into the puzzle it shows, 0 to 1, and where that is going. */
  at: number;
  to: number;
  /** 0 while it is played, its squares sharp; 1 at rest, its colours run together. */
  settle: number;
  /** Whoever plays it: a finger, or the slider. */
  player: string | null;
  /** Colour a touch has brought up, how long that is kept, and how fast it goes after. */
  glow: number;
  keep: number;
  fade: number;
  /** The colour it shows, 0 to 1. */
  colour: number;
  /** Whose hand it is in, how far up it is, and where it is held. */
  held: string | null;
  up: number;
  upV: number;
  heldX: number;
  heldY: number;
  heldSize: number;
  /** Where it is drawn, and how large. */
  drawX: number;
  drawY: number;
  size: number;
  flip: number;
  flipV: number;
  flipTo: number;
  flippedAt: number;
  /** How much of it is there: 1, or less while the table is turned back to before it. */
  here: number;
  /** Whose squares alone it shows, one bit for each of its people, and how far it has come to. */
  only: number;
  wantsOnly: boolean;
  alone: number;
  /** The ring of whoever moves by keyboard. */
  ringed: boolean;
}

/** One finger on the floor, or the mouse. */
export interface Hand {
  readonly key: string;
  x: number;
  y: number;
  readonly x0: number;
  readonly y0: number;
  vx: number;
  vy: number;
  moved: boolean;
  mode: "slab" | "carry" | "ground" | "animal" | "table";
  slab: Slab | null;
  readonly animal: Animal | null;
  /** How fast it went sideways a moment ago, for what hangs from it. */
  wasVX: number;
  /** Pixels a place, when it came down. */
  readonly s: number;
  /** How large a slab is in this hand, and how far over the finger, so the finger does not hide it. */
  readonly big: number;
  readonly over: number;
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
  /** How it leans: swinging by its back, or from its feet. */
  lean: number;
  swing: number;
  swingV: number;
  squash: number;
  squashV: number;
  wriggle: number;
  /** 0 not there, 1 there. */
  here: number;
  /** Where somebody has put it: a spot on the floor, or one that turns with the table. */
  put:
    | { readonly x: number; readonly y: number }
    | { readonly far: number; readonly angle: number }
    | null;
  /** On its way over the glaze after it was let go. */
  slides: boolean;
  /** It was only pressed, so it goes nowhere. */
  pressed: boolean;
  held: string | null;
  /** Where it was taken hold of. */
  gripX: number;
  gripY: number;
  /** It is on the table and not on a slab. */
  onTable: boolean;
}

/** The floor, as an animal stands on it. */
export interface Ground {
  readonly table: Table;
  readonly hands: ReadonlyMap<string, Hand>;
  /** Less motion was asked for. */
  readonly still: boolean;
  /** Seconds since it began. */
  readonly time: number;
  slabAt(x: number, y: number): Slab | null;
  light(slab: Slab, wakes?: boolean): void;
}
