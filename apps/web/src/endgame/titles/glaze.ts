// Glaze: the deed's squares as porcelain tiles. With the deed they lift out of the board in the
// title's order as bisque, plain unglazed porcelain with no colour, and hang there through the
// beat. With the name, glaze runs over them in the person's colour, in the same order, quicker, and
// each drops back flush as its glaze lands, all within 600 ms of the name. A card's tiles leave
// with it in its gap, so no colour is on the board before the next name; at rest every earned
// square is a glazed tile again, so the board shows where each title came from.
//
// A title for two or more glazes each of its squares in all of its people's colours, in equal
// bands, so no one's share is larger. The room's own moment lifts its squares in bisque and glazes
// no one. Alone the title lands last, and the glaze with it.
//
// Reduce Motion: nothing lifts, turns or drops. The tiles crossfade in as bisque with the deed,
// then crossfade to glaze at the landing.
//
// Pure: where each tile is and how it looks, from the reveal's clock.
import { easeIn, easeOut, fade, startsOf, sweep } from "./ease";
import type { Pace } from "./ease";
import type { Card, Position, Sequence } from "./sequence";

export interface Tile {
  readonly cell: number;
  /** The tile's own opacity. */
  readonly opacity: number;
  /** How far up out of the board, 0 flush to 1 up. Drawn by transform alone. */
  readonly lift: number;
  /** How far glazed, 0 bisque to 1 glazed. */
  readonly glaze: number;
  /** The glaze's colours: one person's, or a shared title's in equal bands. Empty while bisque,
   * and always for the room's own moment. */
  readonly colors: readonly string[];
  /** A small hand-set turn while up, in degrees: the grid's own wobble. */
  readonly turn: number;
}

export interface TileClock {
  readonly seq: Sequence;
  readonly pos: Position;
  readonly t: number;
  readonly reduced: boolean;
  readonly colorOf: (userId: string | null) => string;
}

/** The drop back flush is over within this long of the landing. */
export const DROP_BUDGET = 0.6;

/** The lift runs with the replay's order and pace; the glaze with the flood's, quicker. */
const LIFT: Pace = { step: 0.12, most: 0.9, rise: 0.34 };
const GLAZE: Pace = { step: 0.05, most: 0.3, rise: 0.16 };
/** Each tile drops this long after its glaze starts, over this long. */
const DROP_AT = 0.1;
const DROP_FOR = 0.18;
/** Reduce Motion's crossfades. */
const CROSS_IN = 0.45;
const CROSS_GLAZE = 0.3;

/** A small turn per square, the same every time: at most a degree and a half either way. */
const turnOf = (cell: number): number => {
  const x = Math.sin(cell * 12.9898 + 4.1414) * 43758.5453;
  return ((x - Math.floor(x)) * 2 - 1) * 1.5;
};

/** The order a card's squares go up in: the title's own, once each. */
const cellsOf = (card: Card): number[] => [...new Set(card.cells)];

/** The tiles at rest: every square a person earned glazed and flush, a square earned twice in the
 * glaze it took last. No bisque at rest: the room's own moment names nobody, so it rests no tile
 * and takes no one's glaze away. */
export function restTiles(
  titles: readonly { userIds: readonly string[]; cells: readonly number[] }[],
  colorOf: (userId: string | null) => string,
): Tile[] {
  const at = new Map<number, readonly string[]>();
  for (const title of titles) {
    if (title.userIds.length === 0) continue;
    for (const cell of title.cells) {
      at.delete(cell);
      at.set(cell, title.userIds);
    }
  }
  return [...at].map(([cell, userIds]) => ({
    cell,
    opacity: 1,
    lift: 0,
    glaze: 1,
    colors: userIds.map((id) => colorOf(id)),
    turn: 0,
  }));
}

/** The tiles at rest while the board lights one person's squares (endgame/personalities): the ones
 * they earned among the squares they placed, each in their colour alone, since a lit square says who
 * and nothing else. */
export function litTiles(
  tiles: readonly Tile[],
  light: { readonly cells: ReadonlySet<number>; readonly color: string },
): Tile[] {
  return tiles
    .filter(
      (tile) => light.cells.has(tile.cell) && tile.colors.includes(light.color),
    )
    .map((tile) => ({ ...tile, colors: [light.color] }));
}

/** Every tile on the stage's board now. */
export function tilesOf(clock: TileClock): Tile[] {
  const { pos, reduced, t, seq } = clock;
  if (pos.phase === "rest")
    return restTiles(
      seq.cards.filter((c) => c.kind === "reveal"),
      clock.colorOf,
    );
  const card = pos.card;
  if (pos.phase === "lead" || card === null || card.kind !== "reveal")
    return [];
  const gapOut = pos.phase === "gap" ? 1 - easeOut(pos.progress * 1.4) : 1;
  return deedTilesOf(card, t, reduced, clock.colorOf).map((tile) => ({
    ...tile,
    opacity: tile.opacity * gapOut,
  }));
}

/** A reveal card's own tiles at `t`: up with the deed in bisque, glazed at the landing and
 * dropped back flush, where they stay (the kiln board keeps them; `tilesOf` fades them in the
 * card's gap). */
export function deedTilesOf(
  card: Card,
  t: number,
  reduced: boolean,
  colorOf: (userId: string | null) => string,
): Tile[] {
  const cells = cellsOf(card);
  if (cells.length === 0) return [];
  const deed = card.steps.find((s) => s.step === "deed");
  // The reveal's landing: the name, or alone, the title.
  const landing = card.steps.at(-1)!;
  if (deed === undefined) return [];
  const sinceDeed = t - deed.start;
  if (sinceDeed < 0) return [];
  const sinceLand = t - landing.start;
  const colors = card.userIds.map((id) => colorOf(id));

  if (reduced)
    return cells.map((cell) => {
      const g = sinceLand < 0 ? 0 : fade(sinceLand, 0, CROSS_GLAZE, true);
      return {
        cell,
        opacity: Math.min(1, sinceDeed / CROSS_IN),
        lift: 0,
        glaze: g,
        colors: g > 0 ? colors : [],
        turn: 0,
      };
    });

  const up = sweep(cells, sinceDeed, LIFT);
  const glazeStart = startsOf(cells, GLAZE);
  const glazed = sweep(cells, sinceLand, GLAZE);
  return cells.map((cell) => {
    const g = sinceLand < 0 ? 0 : (glazed.get(cell) ?? 0);
    const u = up.get(cell) ?? 0;
    const dropT =
      sinceLand < 0
        ? 0
        : (sinceLand - (glazeStart.get(cell) ?? 0) - DROP_AT) / DROP_FOR;
    const lift = u * (1 - easeIn(dropT));
    return {
      cell,
      opacity: Math.min(1, u * 3),
      lift,
      glaze: g,
      colors: g > 0 ? colors : [],
      turn: turnOf(cell) * lift,
    };
  });
}

/** When a card's squares start, in seconds after its deed (lifting) or its landing (glazing). */
export const liftStarts = (card: Card): Map<number, number> =>
  startsOf(cellsOf(card), LIFT);
export const glazeStarts = (card: Card): Map<number, number> =>
  startsOf(cellsOf(card), GLAZE);
