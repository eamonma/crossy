// Fired late (design/post-game/ENDGAME.md 5.9, rulings 56 and 57; ENDGAME-SURFACE.md 2.8 rule
// 22): the whole finished board as kiln tiles, from the finish to the rest. Pure: what every square
// and every animal looks like at a moment. KilnBoard.tsx draws it into one canvas.
//
//   the finish     the board turns to bisque in a wave from the top left, the blocks to
//                  Crosstopher's ink; it is the quiet phone's plain state too, so nothing on it
//                  says who before the TV names them (rulings 50 and 52)
//   each title     its deed's squares lift out of the clay, its animal is thrown from the last of
//                  them, and at its name the squares and the animal take the glaze; in the card's
//                  gap the last tile comes back glazed and the animal goes to its black square at
//                  four fifths size (restSpots.ts). The room's own moment leaves its squares in
//                  bisque (ruling 51) and its animal wears everyone's colours; the veto's stays
//                  bisque. A title with no squares brings its own spare tile in the caption band.
//   the closing    under the closing line the rest of the clay glazes in one wave, thin, in each
//                  square's writer's colour, then lets go to the flat mosaic
//   the rest       the flat mosaic, the titles' squares glazed tiles, the animals on their squares
//
// Reduce Motion: no wave and no Thrown. The board crossfades to clay and back, and each animal
// appears on its black square at its name.
import { easeIn, easeInOut, easeOut } from "./ease";
import { ANIMALS } from "./animals";
import { deedTilesOf, glazeStarts, liftStarts, restTiles } from "./glaze";
import type { Tile } from "./glaze";
import { INK } from "./kilnColor";
import { paintOf } from "./light";
import type { Spot } from "./restSpots";
import { positionAt } from "./sequence";
import type { Card, Sequence } from "./sequence";

export interface KilnTitle {
  readonly kind: string;
  readonly userIds: readonly string[];
  readonly cells: readonly number[];
}

export interface KilnRoom {
  readonly cols: number;
  readonly rows: number;
  readonly blocks: ReadonlySet<number>;
  /** Who put each square right first, where known: its glaze in the closing wave and its wash. */
  readonly writers: ReadonlyMap<number, string> | null;
  readonly colorOf: (userId: string | null) => string;
  /** Everyone in the room: the room's own moment's animal wears all their colours. */
  readonly cast: readonly string[];
  /** The titles as sent, in playing order. */
  readonly titles: readonly KilnTitle[];
  readonly reduced: boolean;
}

export interface KilnTile extends Tile {
  /** The board's own thin glaze (kilnColor.ts `thinOf`), not a title's full one. */
  readonly thin?: boolean;
}

/** An animal now. Its foot, in squares from the board's top left. */
export interface AnimalPose {
  /** Its title: an index into the room's titles. */
  readonly title: number;
  readonly kind: string;
  readonly x: number;
  readonly y: number;
  /** Its size against a square's: 1 on its deed, four fifths at rest. */
  readonly scale: number;
  /** The glaze it wears, in equal bands; none stays bisque. */
  readonly colors: readonly string[];
  readonly glaze: number;
  /** While the glaze runs down it, how far, 0 to 1; null when it is not running. */
  readonly pour: number | null;
  /** A Thrown frame, bisque, while it comes up out of its tile; null for the still. */
  readonly frame: number | null;
  readonly opacity: number;
  readonly shadow: number;
  readonly sx: number;
  readonly sy: number;
  /** Drawn over the stage's veil: the animal of the title on screen. */
  readonly over: boolean;
}

/** The spare tile a squareless title brings to the caption band, its centre in squares. */
export interface BandTile {
  readonly x: number;
  readonly y: number;
  readonly size: number;
  readonly lift: number;
  readonly opacity: number;
}

export interface KilnFrame {
  /** Flush tiles, under the veil. */
  readonly under: readonly KilnTile[];
  /** The title on screen's tiles, and any tile up, over the veil. */
  readonly over: readonly KilnTile[];
  /** How far a square steps back to the ground, 0 to 1. */
  readonly veil: (cell: number) => number;
  /** How much of its writer's colour a square's flat face wears: the mosaic. */
  readonly wash: (cell: number) => number;
  readonly animals: readonly AnimalPose[];
  /** How many places the shelf under the board holds (0: no shelf). */
  readonly shelf: number;
  readonly band: BandTile | null;
}

// ---- the numbers ----

/** The finish's wave starts this long after the board takes it. */
export const F0 = 0.2;
/** A wave's spread across the board, corner to corner, seconds; each square's own jitter. */
export const SPREAD = 1.05;
const JITTER = 0.13;
/** A tile in a wave: up, glazed at the top, back down flush. */
const RISE = 0.34;
const GLAZE_AT = 0.36;
const GLAZE_FOR = 0.22;
const DROP_AT = 0.46;
const DROP_FOR = 0.24;
/** A bisque wave hangs for less: nothing happens at the top. */
const BISQUE_DROP_AT = 0.3;
/** The glaze waves lift only this far: a dip, not a rise. */
const DIP = 0.45;
/** A glazed wave tile lets go to the flat mosaic over this long once it is flush. */
const SETTLE = 0.35;
/** The closing wave starts this long into the closing line, quicker across than the finish's. */
export const CLOSING_AFTER = 0.15;
const CLOSING_SPREAD = SPREAD * 0.8;
/** Reduce Motion's crossfade. */
const CROSS = 0.3;

/** The flat mosaic's wash: the stage's (light.ts), and the room's own board's (StageBoard). */
export const STAGE_WASH = 0.45;
export const ROOM_WASH = 0.3;

/** Thrown: the animal comes up this long after the last tile starts up, over this long. The last
 * tile goes over the first share of it. */
export const THROWN_AFTER = 0.3;
export const THROWN_FOR = 0.95;
const TILE_GOES = 0.3;
/** At the name the glaze runs down the animal over this long; then it settles on its foot. */
const POUR = 0.42;
/** On its deed it stands a little below its square's centre; at rest smaller and lower, so it
 * stays inside its black square. */
const SIT = 0.12;
export const REST_SCALE = 0.8;
const REST_SIT = 0.3;
/** The shelf under a board with no black square free: its line, below the board, and the room
 * each animal takes along it. */
const SHELF_Y = 0.92;
const SHELF_STEP = 1.3;
/** On its way to its black square it hops this high, in squares. */
const HOP = 0.35;
/** On a quiet phone the animals stand up on their squares as the glaze wave passes. */
const POP = 0.4;

const frac = (x: number): number => x - Math.floor(x);
const hash = (cell: number): number =>
  frac(Math.sin(cell * 78.233 + 1.7) * 43758.5453);
/** The grid's own wobble while a tile is up, as Glaze turns its tiles. */
const turnOf = (cell: number): number =>
  (frac(Math.sin(cell * 12.9898 + 4.1414) * 43758.5453) * 2 - 1) * 1.5;
const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));

/** 0 until `up`, then out to 1, back to 0 by `over`: a small squash as it settles. */
function bump(x: number, over: number, up: number): number {
  if (x <= 0 || x >= over) return 0;
  return x < up ? easeOut(x / up) : 1 - easeInOut((x - up) / (over - up));
}

/** When a square's tile starts in a wave from the top left, seconds after the wave starts. */
function delayOf(cell: number, room: KilnRoom, spread: number): number {
  const col = cell % room.cols;
  const row = Math.floor(cell / room.cols);
  return ((col + row) / (room.cols + room.rows)) * spread + hash(cell) * JITTER;
}

/** The last tile of a wave is flush this long after the wave starts. */
export const waveLength = (spread = SPREAD): number =>
  spread + JITTER + DROP_AT + DROP_FOR;

/** A quiet phone's glaze wave, from its start until the board rests. */
export const finishLength = (): number => waveLength() + SETTLE + POP;

const cellsOf = (room: KilnRoom): number[] =>
  Array.from({ length: room.cols * room.rows }, (_, i) => i);

// ---- a wave's tile ----

/** A bisque wave's tile: up out of the board as clay, back down; a block takes the ink. */
function bisqueTile(cell: number, local: number, room: KilnRoom): KilnTile {
  const block = room.blocks.has(cell);
  const colors = block ? [INK] : [];
  if (local <= 0)
    return { cell, opacity: 0, lift: 0, glaze: 0, colors, turn: 0 };
  if (room.reduced) {
    const k = clamp01(local / CROSS);
    return { cell, opacity: k, lift: 0, glaze: block ? 1 : 0, colors, turn: 0 };
  }
  const u = easeOut(local / RISE);
  const lift = u * (1 - easeIn((local - BISQUE_DROP_AT) / DROP_FOR));
  return {
    cell,
    opacity: Math.min(1, u * 3),
    lift,
    glaze: block ? easeOut((local - GLAZE_AT) / GLAZE_FOR) : 0,
    colors,
    turn: turnOf(cell) * lift,
  };
}

/** A glaze wave's tile over clay already there: a dip, the glaze running on at the top, flush,
 * then letting go to the flat mosaic. A block's ink lets go to the board's own block. Null once
 * it has let go. */
function glazeTile(
  cell: number,
  local: number,
  room: KilnRoom,
): KilnTile | null {
  const block = room.blocks.has(cell);
  const who = room.writers?.get(cell) ?? null;
  const colors = block ? [INK] : [room.colorOf(who)];
  const clay: KilnTile = {
    cell,
    opacity: 1,
    lift: 0,
    glaze: block ? 1 : 0,
    colors,
    turn: 0,
  };
  if (local <= 0) return clay;
  if (room.reduced) {
    const g = clamp01(local / CROSS);
    const go = clamp01((local - CROSS) / CROSS);
    if (go >= 1) return null;
    return { ...clay, glaze: block ? 1 : g, thin: !block, opacity: 1 - go };
  }
  const u = easeOut(local / RISE);
  const lift = DIP * u * (1 - easeIn((local - DROP_AT) / DROP_FOR));
  const go = clamp01((local - DROP_AT - DROP_FOR) / SETTLE);
  if (go >= 1) return null;
  return {
    cell,
    opacity: 1 - easeIn(go),
    lift,
    glaze: block ? 1 : easeOut((local - GLAZE_AT) / GLAZE_FOR),
    colors,
    thin: !block,
    turn: turnOf(cell) * lift,
  };
}

/** How far a square's flat face shows its writer's colour, as its wave tile lets go. */
function washAt(local: number, room: KilnRoom, amount: number): number {
  if (local <= 0) return 0;
  if (room.reduced) return amount * clamp01((local - CROSS) / CROSS);
  return amount * easeOut((local - DROP_AT - DROP_FOR) / SETTLE);
}

// ---- the animals ----

/** What an animal wears: the people its title names; the room's own moment, everyone; the veto,
 * nobody (it stays bisque). */
function colorsOf(room: KilnRoom, title: KilnTitle): string[] {
  if (ANIMALS.kinds[title.kind]?.wears === "nobody") return [];
  const ids = title.userIds.length > 0 ? title.userIds : room.cast;
  return ids.map((id) => room.colorOf(id));
}

const shelfCount = (spots: readonly (Spot | null)[]): number =>
  spots.reduce((n, s) => n + (s !== null && "shelf" in s ? 1 : 0), 0);

/** A spot's foot, in squares. */
function footOf(
  room: KilnRoom,
  spot: Spot,
  shelf: number,
): { x: number; y: number } {
  if ("block" in spot)
    return {
      x: (spot.block % room.cols) + 0.5,
      y: Math.floor(spot.block / room.cols) + 0.5 + REST_SIT,
    };
  const step = Math.min(SHELF_STEP, room.cols / Math.max(1, shelf));
  return { x: (spot.shelf + 0.5) * step, y: room.rows + SHELF_Y };
}

function restPose(
  room: KilnRoom,
  spots: readonly (Spot | null)[],
  i: number,
): AnimalPose | null {
  const spot = spots[i];
  const title = room.titles[i];
  if (spot === null || spot === undefined || title === undefined) return null;
  const colors = colorsOf(room, title);
  return {
    title: i,
    kind: title.kind,
    ...footOf(room, spot, shelfCount(spots)),
    scale: REST_SCALE,
    colors,
    glaze: colors.length > 0 ? 1 : 0,
    pour: null,
    frame: null,
    opacity: 1,
    shadow: 1,
    sx: 1,
    sy: 1,
    over: false,
  };
}

/** Every animal at rest, on its spot. */
export function restPoses(
  room: KilnRoom,
  spots: readonly (Spot | null)[],
): AnimalPose[] {
  return room.titles.flatMap((_, i) => {
    const p = restPose(room, spots, i);
    return p === null ? [] : [p];
  });
}

// ---- the finish, on the room's own board ----

/** The room's own board from the finish: `s` seconds since it took the board. It turns to clay
 * and holds there; on a quiet phone, from `glazeAt` (the reveal over on the TV), it glazes in one
 * wave and rests on the flat mosaic with the titles' squares glazed and the animals standing.
 * Null `glazeAt`: still clay. */
export function finishFrame(
  room: KilnRoom,
  spots: readonly (Spot | null)[],
  s: number,
  glazeAt: number | null,
): KilnFrame {
  const none = () => 0;
  const shelf = shelfCount(spots);
  if (glazeAt === null || s < glazeAt) {
    const under: KilnTile[] = [];
    const over: KilnTile[] = [];
    for (const cell of cellsOf(room)) {
      const t = bisqueTile(cell, s - F0 - delayOf(cell, room, SPREAD), room);
      (t.lift > 0.001 ? over : under).push(t);
    }
    return {
      under,
      over,
      veil: none,
      wash: none,
      animals: [],
      shelf,
      band: null,
    };
  }
  const since = s - glazeAt;
  const kept = new Map(
    restTiles(room.titles, room.colorOf).map((t) => [t.cell, t]),
  );
  const under: KilnTile[] = [];
  const over: KilnTile[] = [];
  const locals = new Map<number, number>();
  for (const cell of cellsOf(room)) {
    const local = since - delayOf(cell, room, SPREAD);
    locals.set(cell, local);
    const title = kept.get(cell);
    let t: KilnTile | null;
    if (title !== undefined) {
      // A title's square takes its full glaze in the wave, and keeps its tile.
      const g = glazeTile(cell, local, room);
      t =
        g === null || local > DROP_AT + DROP_FOR
          ? title
          : { ...g, colors: title.colors, thin: false, opacity: 1 };
    } else t = glazeTile(cell, local, room);
    if (t !== null) (t.lift > 0.001 ? over : under).push(t);
  }
  const animals = restPoses(room, spots).map((a) => {
    const at = spotCell(room, spots[a.title]!);
    const local = since - delayOf(at, room, SPREAD) - DROP_AT - DROP_FOR;
    const k = room.reduced ? clamp01(local / CROSS) : clamp01(local / POP);
    const up = room.reduced ? 1 : easeOut(k);
    const settle = room.reduced ? 0 : bump(local - POP * 0.6, 0.3, 0.08);
    return {
      ...a,
      opacity: k,
      shadow: k,
      scale: REST_SCALE * (0.6 + 0.4 * up),
      sx: 1 + 0.03 * settle,
      sy: 1 - 0.05 * settle,
    };
  });
  return {
    under,
    over,
    veil: none,
    wash: (cell) =>
      room.blocks.has(cell) || kept.has(cell)
        ? 0
        : washAt(locals.get(cell) ?? 0, room, ROOM_WASH),
    animals: since >= finishLength() ? restPoses(room, spots) : animals,
    shelf,
    band: null,
  };
}

/** The square a spot's wave reaches it by: its block, or the board's bottom left for the shelf. */
const spotCell = (room: KilnRoom, spot: Spot): number =>
  "block" in spot ? spot.block : (room.rows - 1) * room.cols;

// ---- the stage ----

export interface StageOptions {
  readonly spots: readonly (Spot | null)[];
  /** Where a squareless title's spare tile stands in the caption band, in squares. */
  readonly band?: {
    readonly x: number;
    readonly y: number;
    readonly size: number;
  } | null;
  /** One title's moment alone (the Marquee): its index into the room's titles. The board starts
   * at rest, and there is no closing line. */
  readonly only?: number | null;
  /** The stage's dim (RevealStage). */
  readonly dim?: number;
}

const DIM = 0.84;

/** The stage's board at `t` on the reveal's clock. */
export function stageFrame(
  room: KilnRoom,
  seq: Sequence,
  t: number,
  opts: StageOptions,
): KilnFrame {
  const { spots } = opts;
  const only = opts.only ?? null;
  const pos = positionAt(seq, t);
  const shelf = shelfCount(spots);
  const veilOf = paintOf(
    { seq, pos, t, reduced: room.reduced },
    opts.dim ?? DIM,
  );
  const veil = (cell: number) => veilOf(cell).veil;
  // Each card's title: its index into the room's titles.
  const reveals = seq.cards.filter((c) => c.kind === "reveal");
  const titleOf = (card: Card): number =>
    only !== null ? only : reveals.indexOf(card);
  const at = pos.card === null ? -1 : seq.cards.indexOf(pos.card);
  const current =
    pos.card !== null && pos.card.kind === "reveal" ? pos.card : null;
  // Titles that have landed and whose cards are over: glazed on the board, their animals home.
  const home = new Set<number>();
  if (only !== null) {
    room.titles.forEach((_, i) => {
      if (i !== only || pos.phase === "rest") home.add(i);
    });
  } else
    reveals.forEach((card) => {
      const i = seq.cards.indexOf(card);
      if (pos.phase === "rest" || (pos.phase !== "lead" && i < at))
        home.add(reveals.indexOf(card));
    });
  const homeTiles = new Map(
    restTiles(
      room.titles.filter((_, i) => home.has(i)),
      room.colorOf,
    ).map((t) => [t.cell, t]),
  );

  const closing = seq.cards.find((c) => c.kind === "closing") ?? null;
  const rested = only !== null;
  const waveStart = closing === null ? Infinity : closing.start + CLOSING_AFTER;
  const under: KilnTile[] = [];
  const over: KilnTile[] = [];
  const locals = new Map<number, number>();

  // The deed on screen, its last tile handed to its animal.
  const deedTiles = new Map<number, Tile>();
  let animal: AnimalPose | null = null;
  let band: BandTile | null = null;
  if (current !== null) {
    const i = titleOf(current);
    const title = room.titles[i];
    const r = arrival(
      room,
      spots,
      current,
      t,
      pos.phase,
      pos.progress,
      i,
      opts.band ?? null,
    );
    animal = r.animal;
    band = r.band;
    // The room's own moment glazes no one: its tiles stay bisque (ruling 51), and alone, where
    // no clay waits under them, they go with its card.
    const room0 = current.userIds.length === 0;
    const out =
      rested && room0 && pos.phase === "gap" ? 1 - easeOut(pos.progress) : 1;
    for (const tile of deedTilesOf(current, t, room.reduced, room.colorOf)) {
      const last = tile.cell === current.cells.at(-1);
      const bare = tile.colors.length === 0 ? { ...tile, glaze: 0 } : tile;
      deedTiles.set(tile.cell, {
        ...bare,
        opacity:
          bare.opacity * out * (last && title !== undefined ? r.lastTile : 1),
      });
    }
  }

  for (const cell of cellsOf(room)) {
    const deed = deedTiles.get(cell);
    if (deed !== undefined) {
      over.push(deed);
      continue;
    }
    const kept = homeTiles.get(cell);
    if (kept !== undefined) {
      under.push(kept);
      continue;
    }
    if (rested) continue;
    const local = t - waveStart - delayOf(cell, room, CLOSING_SPREAD);
    locals.set(cell, local);
    // The clay, or under the closing line its glaze wave.
    const tile = glazeTile(cell, local, room);
    if (tile !== null) (tile.lift > 0.001 ? over : under).push(tile);
  }

  const wash = (cell: number): number => {
    if (room.blocks.has(cell) || homeTiles.has(cell) || deedTiles.has(cell))
      return 0;
    if (rested) return STAGE_WASH;
    return washAt(locals.get(cell) ?? 0, room, STAGE_WASH);
  };

  const animals: AnimalPose[] = [];
  for (const i of home) {
    const p = restPose(room, spots, i);
    if (p !== null) animals.push(p);
  }
  if (animal !== null) animals.push(animal);
  animals.sort((a, b) => a.title - b.title);
  return { under, over, veil, wash, animals, shelf, band };
}

/** A reveal card's animal now, the share of its last tile still showing, and its spare tile in
 * the band for a squareless title. */
function arrival(
  room: KilnRoom,
  spots: readonly (Spot | null)[],
  card: Card,
  t: number,
  phase: string,
  progress: number,
  i: number,
  bandAt: { x: number; y: number; size: number } | null,
): { animal: AnimalPose | null; lastTile: number; band: BandTile | null } {
  const title = room.titles[i];
  const spot = spots[i] ?? null;
  const deed = card.steps.find((s) => s.step === "deed");
  const landing = card.steps.at(-1)!;
  if (title === undefined || deed === undefined)
    return { animal: null, lastTile: 1, band: null };
  const colors = colorsOf(room, title);
  const last = card.cells.at(-1);
  const squareless = last === undefined;
  const gap = phase === "gap";

  // Reduce Motion: it appears on its black square at its name.
  if (room.reduced) {
    const rest = restPose(room, spots, i);
    if (rest === null || t < landing.start)
      return { animal: null, lastTile: 1, band: null };
    const k = clamp01((t - landing.start) / CROSS);
    return {
      animal: { ...rest, opacity: k, shadow: k, over: !gap || progress < 1 },
      lastTile: 1,
      band: null,
    };
  }

  const startsUp = squareless ? 0 : (liftStarts(card).get(last) ?? 0);
  const rise = deed.start + startsUp + THROWN_AFTER;
  const r = (t - rise) / THROWN_FOR;
  // Where it is thrown: its deed's last square, or the spare tile in the band.
  const from =
    last !== undefined
      ? {
          x: (last % room.cols) + 0.5,
          y: Math.floor(last / room.cols) + 0.5 + SIT,
          scale: 1,
        }
      : bandAt !== null
        ? { x: bandAt.x, y: bandAt.y + SIT * bandAt.size, scale: bandAt.size }
        : null;
  let band: BandTile | null = null;
  if (squareless && bandAt !== null && t >= deed.start) {
    const up = easeOut((t - deed.start) / RISE);
    const goes = r > 0 ? 1 - easeOut(r / TILE_GOES) : 1;
    const out = gap ? 1 - easeOut(progress * 1.4) : 1;
    band = {
      ...bandAt,
      lift: up,
      opacity: Math.min(1, up * 3) * goes * out,
    };
    if (band.opacity <= 0) band = null;
  }
  if (from === null || r < 0) return { animal: null, lastTile: 1, band };

  const glazeAt =
    landing.start +
    (last === undefined ? 0 : (glazeStarts(card).get(last) ?? 0));
  const pour = clamp01((t - glazeAt) / POUR);
  const glazed = colors.length > 0 && t >= glazeAt;
  const base: AnimalPose = {
    title: i,
    kind: title.kind,
    x: from.x,
    y: from.y,
    scale: from.scale,
    colors: glazed ? colors : [],
    glaze: glazed ? 1 : 0,
    pour: glazed && pour < 1 ? pour : null,
    frame:
      r < 1
        ? Math.min(
            ANIMALS.thrown.frames - 1,
            Math.round(r * (ANIMALS.thrown.frames - 1)),
          )
        : null,
    opacity: 1,
    shadow: easeOut(r),
    sx: 1,
    sy: 1,
    over: true,
  };
  const goes = 1 - easeOut(r / TILE_GOES);
  if (!gap) {
    const land = t > glazeAt ? bump(t - glazeAt - 0.3, 0.24, 0.06) : 0;
    return {
      animal: { ...base, sx: 1 + 0.03 * land, sy: 1 - 0.05 * land },
      lastTile: goes,
      band,
    };
  }
  // The gap: home to its black square, hopping, shrinking to four fifths; the last tile back.
  const rest = restPose(room, spots, i);
  if (rest === null || spot === null)
    return {
      animal: { ...base, opacity: 1 - easeOut(progress * 1.4) },
      lastTile: easeOut(progress),
      band,
    };
  const k = easeInOut(progress);
  return {
    animal: {
      ...rest,
      x: from.x + (rest.x - from.x) * k,
      y: from.y + (rest.y - from.y) * k - HOP * Math.sin(Math.PI * k),
      scale: from.scale + (REST_SCALE - from.scale) * k,
      colors: base.colors,
      glaze: base.glaze,
      over: true,
    },
    lastTile: easeOut(progress),
    band,
  };
}
