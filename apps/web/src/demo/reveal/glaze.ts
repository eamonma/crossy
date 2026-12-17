// Prototype only (`?demo=reveal`). Node 1b.1.1 Glaze: the deed's squares as porcelain tiles. The title
// is Anvil's, flat type, step for step; only the squares change. With the deed they lift out of the
// board in the replay's order as bisque, plain unglazed porcelain with no colour, and hang there through
// the beat. With the name, glaze runs over them in the person's colour in the flood's order, and each
// drops back flush as its glaze lands, all within 600 ms of the name. A card's tiles leave with it in
// its gap; at rest every earned square is a glazed tile again, so the board shows where each title came
// from. A shared title glazes each of its squares in all of its people's colours, in equal bands, so no
// one's share is larger. A room title lifts its squares in bisque and glazes no one.
//
// Reduce Motion: nothing lifts, turns or drops. The tiles crossfade in as bisque with the deed, then
// crossfade to glaze at the name.
//
// Pure: where each tile is and how it looks, from the stage's clock. Board.tsx draws them.
import type { StageCtx } from "./moment";
import { travel } from "./moment";
import type { Tile } from "./tileTypes";
export type { Tile, Tiles } from "./tileTypes";
import { easeInOut, easeOut, fade, sweep } from "./paint";
import type { Card } from "./sequence";

/** The drop back flush is over within this long of the name. */
export const DROP_BUDGET = 0.6;

/** The lift runs with the replay's order and pace. */
const LIFT = { step: 0.12, most: 0.9, rise: 0.34 };
/** The glaze runs with the flood's order, a little quicker than it. */
const GLAZE = { step: 0.05, most: 0.3, rise: 0.16 };
/** Each tile drops this long after its glaze starts, over this long. */
const DROP_AT = 0.1;
const DROP_FOR = 0.18;
/** Reduce Motion's crossfades. */
const CROSS_IN = 0.45;
const CROSS_GLAZE = 0.3;
/** A room title's tiles settle back over the end of its card. */
const ROOM_DOWN = 0.5;

/** A small turn per square, the same every time: at most a degree and a half either way. */
const turnOf = (cell: number): number => {
  const x = Math.sin(cell * 12.9898 + 4.1414) * 43758.5453;
  return ((x - Math.floor(x)) * 2 - 1) * 1.5;
};

/** The order a card's squares go up in: the title's own, once each. */
const cellsOf = (card: Card): number[] => [...new Set(card.cells)];

/** A drop under gravity: slow to leave, quick to land. */
const easeIn = (x: number): number => {
  const c = Math.min(1, Math.max(0, x));
  return c * c * c;
};

/** Each square's place in a sweep's order: when it starts, seconds in. */
const startsOf = (
  cells: readonly number[],
  { step, most }: { step: number; most: number },
): Map<number, number> => {
  const gap = cells.length <= 1 ? 0 : Math.min(step, most / (cells.length - 1));
  return new Map(cells.map((c, i) => [c, i * gap]));
};

/** The tiles at rest: every earned square glazed, a square earned twice in the glaze it took last. */
function restTiles(ctx: StageCtx): Tile[] {
  const k = ctx.reduced ? 1 : travel(ctx).toRest;
  const at = new Map<number, Card>();
  for (const c of ctx.seq.cards)
    if (c.kind === "reveal") for (const cell of c.cells) at.set(cell, c);
  const show = ctx.reduced
    ? Math.min(1, ctx.pos.since / CROSS_IN)
    : easeOut(Math.max(k, Math.min(1, ctx.pos.since / 0.6)));
  return [...at].map(([cell, card]) => ({
    cell,
    opacity: show,
    lift: 0,
    glaze: 1,
    colors: card.userIds.map((id) => ctx.colorOf(id)),
    turn: 0,
  }));
}

/** Every tile on the board now. */
export function tilesOf(ctx: StageCtx): Tile[] {
  const { pos, reduced, t } = ctx;
  if (pos.phase === "rest") return restTiles(ctx);
  const card = pos.card;
  if (pos.phase === "lead" || card === null) return [];
  if (card.kind !== "reveal" && card.kind !== "room") return [];
  const cells = cellsOf(card);
  if (cells.length === 0) return [];
  const gapOut =
    pos.phase === "gap" ? (reduced ? 0 : 1 - easeOut(pos.progress * 1.4)) : 1;

  if (card.kind === "room") {
    // Up in bisque with the card, back down before it goes; no one's colour.
    const since = t - card.start;
    const len = card.end - card.start;
    const up = sweep(cells, since, reduced, LIFT);
    const down = reduced
      ? 0
      : easeInOut((since - (len - ROOM_DOWN - 0.3)) / 0.3);
    return cells.map((cell) => {
      const u = up.get(cell) ?? 0;
      const lift = reduced ? 0 : u * (1 - down);
      return {
        cell,
        opacity:
          (reduced ? fade(since, 0, CROSS_IN, false) : Math.min(1, u * 3)) *
          gapOut,
        lift,
        glaze: 0,
        colors: [],
        turn: reduced ? 0 : turnOf(cell) * lift,
      };
    });
  }

  const deed = card.steps.find((s) => s.step === "deed");
  // The reveal's landing: the name, or alone, the title.
  const landing = card.steps[card.steps.length - 1]!;
  if (deed === undefined) return [];
  const sinceDeed = t - deed.start;
  if (sinceDeed < 0) return [];
  const sinceLand = t - landing.start;
  const up = sweep(cells, sinceDeed, false, LIFT);
  const glazeStart = startsOf(cells, GLAZE);
  const glazed = sweep(cells, sinceLand, false, GLAZE);
  const colors = card.userIds.map((id) => ctx.colorOf(id));
  return cells.map((cell) => {
    const g =
      sinceLand < 0
        ? 0
        : reduced
          ? fade(sinceLand, 0, CROSS_GLAZE, false)
          : (glazed.get(cell) ?? 0);
    if (reduced)
      return {
        cell,
        opacity: fade(sinceDeed, 0, CROSS_IN, false) * gapOut,
        lift: 0,
        glaze: g,
        colors: g > 0 ? colors : [],
        turn: 0,
      };
    const u = up.get(cell) ?? 0;
    const dropT =
      sinceLand < 0
        ? 0
        : (sinceLand - (glazeStart.get(cell) ?? 0) - DROP_AT) / DROP_FOR;
    const lift = u * (1 - easeIn(dropT));
    return {
      cell,
      opacity: Math.min(1, u * 3) * gapOut,
      lift,
      glaze: g,
      colors: g > 0 ? colors : [],
      turn: turnOf(cell) * lift,
    };
  });
}
