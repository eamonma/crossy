// Prototype, throwaway: the finished board as kiln tiles, three directions. Nothing in production
// imports this. What each direction shows at a moment, from the clock that starts at the finish:
// the flat squares' tint, the veil the stage lays over the board, the tiles resting under the veil
// and the tiles lifted over it. The reveal's own modules (endgame/titles) decide the titles' timing
// and the deed's lift and glaze; this adds the finish, the rest and the quiet phone.
import { easeIn, easeOut } from "../../endgame/titles/ease";
import { restTiles, tilesOf } from "../../endgame/titles/glaze";
import type { Tile } from "../../endgame/titles/glaze";
import { LEAD_IN, endOf, paintOf } from "../../endgame/titles/light";
import { positionAt } from "../../endgame/titles/sequence";
import type { Card, Position, Sequence } from "../../endgame/titles/sequence";
import {
  BLOOM_SPREAD_MS,
  JITTER_MS,
  PEAK_HOLD_MS,
  WASH_ALPHA,
  bloomDelay,
} from "../../ui/mosaicReveal";

export type Direction = "mosaic" | "late" | "restrained";

export const DIRECTIONS: readonly { key: Direction; name: string }[] = [
  { key: "mosaic", name: "Porcelain mosaic" },
  { key: "late", name: "Fired late" },
  { key: "restrained", name: "Restrained" },
];

export interface Ctx {
  readonly cols: number;
  readonly rows: number;
  readonly blocks: ReadonlySet<number>;
  /** Who put each square right first. */
  readonly owner: ReadonlyMap<number, string>;
  readonly colorOf: (userId: string | null) => string;
  readonly seq: Sequence;
  /** A TV in the room stages the titles: this phone stays quiet and plain. */
  readonly quiet: boolean;
  readonly reduced: boolean;
  /** The wave's spread across the board, seconds, corner to corner. */
  readonly spread: number;
  /** The blocks' glaze: Crosstopher's ink. */
  readonly ink: string;
  /** The quiet phone's plain glaze in the mosaic: clear over white porcelain. */
  readonly white: string;
  /** Earned title tiles rest a hair proud of the board, or flush. */
  readonly proud: boolean;
  /** The board's own glaze: a person's colour thinned over the white body, so the earned titles,
   * glazed full, still stand out at rest. */
  readonly thin: (color: string) => string;
}

export interface Flat {
  readonly color: string | null;
  readonly tint: number;
  /** How far the letter shows, 0 to 1 (the bloom's field hides it). */
  readonly letter: number;
}

export interface Frame {
  readonly flat: (cell: number) => Flat;
  readonly veil: (cell: number) => number;
  readonly under: readonly Tile[];
  readonly over: readonly Tile[];
  /** Whether the titles' stage (band, title, tag) shows. */
  readonly stage: boolean;
  readonly pos: Position;
}

/** The dim the stage steps the board back to (RevealStage's DIM). */
const DIM = 0.84;
/** The finish: the last letter lands, then this long before the wave starts. */
export const F0 = 0.2;
/** A tile's wave: up, glazed at the top, back down flush. */
const RISE = 0.34;
const GLAZE_AT = 0.36;
const GLAZE_FOR = 0.22;
const DROP_AT = 0.46;
const DROP_FOR = 0.24;
/** A bisque-only wave hangs for less: nothing happens at the top. */
const BISQUE_DROP_AT = 0.3;
/** The quiet and closing glaze waves lift only this far: a dip, not a rise. */
const DIP = 0.45;
/** Proud title tiles at rest. */
const PROUD = 0.2;
const JITTER = JITTER_MS / 1000;

const PLAIN: Flat = { color: null, tint: 0, letter: 1 };

const frac = (x: number): number => x - Math.floor(x);
const hash = (cell: number): number =>
  frac(Math.sin(cell * 78.233 + 1.7) * 43758.5453);
/** The grid's own wobble while a tile is up, as Glaze turns its tiles. */
const turnOf = (cell: number): number =>
  (frac(Math.sin(cell * 12.9898 + 4.1414) * 43758.5453) * 2 - 1) * 1.5;

/** When a square's tile starts in a wave from the top left, seconds after the wave starts. */
function delayOf(cell: number, ctx: Ctx, spread = ctx.spread): number {
  const col = cell % ctx.cols;
  const row = Math.floor(cell / ctx.cols);
  return ((col + row) / (ctx.cols + ctx.rows)) * spread + hash(cell) * JITTER;
}

/** The last tile of a wave is flush this long after the wave starts. */
export const waveLength = (ctx: Ctx, spread = ctx.spread): number =>
  spread + JITTER + DROP_AT + DROP_FOR;

interface Dip {
  /** How far up at the top. */
  readonly peak: number;
  /** The glaze it takes at the top; null keeps it bisque. */
  readonly to: readonly string[] | null;
  /** The glaze it had before the wave reached it; null for none (bisque, or no tile yet). */
  readonly from: readonly string[] | null;
  /** The tile was there already, flush: it does not fade in. */
  readonly present: boolean;
}

/** One square's tile in a wave, `local` seconds after the wave reached it. */
function waveTile(
  cell: number,
  local: number,
  dip: Dip,
  reduced: boolean,
): Tile {
  const done = (colors: readonly string[] | null): Tile => ({
    cell,
    opacity: 1,
    lift: 0,
    glaze: colors === null ? 0 : 1,
    colors: colors ?? [],
    turn: 0,
  });
  if (local <= 0)
    return dip.present ? done(dip.from) : { ...done(null), opacity: 0 };
  if (reduced) {
    // Nothing lifts or turns: the tile crossfades in, then its glaze crossfades over.
    const inn = dip.present ? 1 : Math.min(1, local / 0.3);
    const at = dip.present ? 0 : 0.3;
    const g = Math.min(1, Math.max(0, (local - at) / 0.3));
    if (dip.to === null) return { ...done(dip.from), opacity: inn };
    if (dip.from !== null && g < 0.5)
      return { ...done(dip.from), glaze: 1 - g * 2 };
    return {
      ...done(dip.to),
      opacity: inn,
      glaze: dip.from !== null ? (g - 0.5) * 2 : g,
    };
  }
  const u = easeOut(local / RISE);
  const dropAt = dip.to === null ? BISQUE_DROP_AT : DROP_AT;
  const lift = dip.peak * u * (1 - easeIn((local - dropAt) / DROP_FOR));
  const opacity = dip.present ? 1 : Math.min(1, u * 3);
  if (dip.to === null)
    return {
      cell,
      opacity,
      lift,
      glaze: dip.from === null ? 0 : 1 - easeOut(local / RISE),
      colors: dip.from ?? [],
      turn: turnOf(cell) * lift,
    };
  // A glaze over another: the old one runs off on the way up, the new one runs on at the top.
  if (dip.from !== null && local < GLAZE_AT)
    return {
      cell,
      opacity,
      lift,
      glaze: 1 - easeOut(local / GLAZE_AT),
      colors: dip.from,
      turn: turnOf(cell) * lift,
    };
  return {
    cell,
    opacity,
    lift,
    glaze: easeOut((local - GLAZE_AT) / GLAZE_FOR),
    colors: dip.to,
    turn: turnOf(cell) * lift,
  };
}

/** Every square of the board, blocks included. */
const allCells = (ctx: Ctx): number[] =>
  Array.from({ length: ctx.cols * ctx.rows }, (_, i) => i);

/** A square's own glaze: its first solver's colour, or a block's ink. */
function ownGlaze(cell: number, ctx: Ctx): readonly string[] {
  if (ctx.blocks.has(cell)) return [ctx.ink];
  return [ctx.thin(ctx.colorOf(ctx.owner.get(cell) ?? null))];
}

/** The earned title glazes: each square a person earned, in its people's colours, the last
 * title's glaze on a square earned twice. The room's moment rests none (ruling 51). */
function titleGlazes(
  cards: readonly Card[],
  ctx: Ctx,
): Map<number, readonly string[]> {
  const out = new Map<number, readonly string[]>();
  for (const t of restTiles(cards, ctx.colorOf)) out.set(t.cell, t.colors);
  return out;
}

const reveals = (seq: Sequence): Card[] =>
  seq.cards.filter((c) => c.kind === "reveal");

/** The squares the card on screen has lifted out of the board: hidden under while it is up. */
function liftedNow(pos: Position, t: number): Set<number> {
  const card = pos.card;
  if (card === null || card.kind !== "reveal") return new Set();
  if (pos.phase !== "card" && pos.phase !== "gap") return new Set();
  const deed = card.steps.find((s) => s.step === "deed");
  if (deed === undefined || t < deed.start) return new Set();
  return new Set(card.cells);
}

/** The titles whose names have landed and whose cards are gone: they glaze the board under. */
function landedCards(seq: Sequence, pos: Position): Card[] {
  const shown = reveals(seq);
  if (pos.phase === "rest") return shown;
  if (pos.phase === "lead") return [];
  const at = seq.cards[pos.index];
  return shown.filter((c) => {
    const i = seq.cards.indexOf(c);
    return i < pos.index || (c === at && pos.phase === "gap");
  });
}

/** Where the quiet phone's reveal is over and the colours may come back. */
export const quietEnd = (seq: Sequence): number => endOf(seq);

/** The stage's veil on a square: the reveal's own light (light.ts), none on a quiet phone. */
function stageVeil(
  ctx: Ctx,
  pos: Position,
  t: number,
): (cell: number) => number {
  if (ctx.quiet) return () => 0;
  const paint = paintOf({ seq: ctx.seq, pos, t, reduced: ctx.reduced }, DIM);
  return (cell) => paint(cell).veil;
}

/** A proud rest for the earned titles: they come up a hair as the board settles. */
function proudOf(ctx: Ctx, since: number): number {
  if (!ctx.proud || since <= 0) return 0;
  return ctx.reduced ? 0 : PROUD * easeOut(since / 0.5);
}

function restBoard(
  ctx: Ctx,
  since: number,
  titles: Map<number, readonly string[]>,
): Tile[] {
  const proud = proudOf(ctx, since);
  return allCells(ctx).map((cell) => {
    const earned = titles.get(cell);
    return {
      cell,
      opacity: 1,
      lift: earned === undefined ? 0 : proud,
      glaze: 1,
      colors: earned ?? ownGlaze(cell, ctx),
      turn: 0,
    };
  });
}

/** A wave over every square from `start`, each tile's dip from `dipOf`. */
function wave(
  ctx: Ctx,
  t: number,
  start: number,
  dipOf: (cell: number) => Dip,
  spread = ctx.spread,
): Tile[] {
  return allCells(ctx).map((cell) =>
    waveTile(
      cell,
      t - start - delayOf(cell, ctx, spread),
      dipOf(cell),
      ctx.reduced,
    ),
  );
}

/** Split tiles: those up go over the veil, the flush ones under it. */
function split(tiles: readonly Tile[]): { under: Tile[]; over: Tile[] } {
  const under: Tile[] = [];
  const over: Tile[] = [];
  for (const tile of tiles) (tile.lift > 0.001 ? over : under).push(tile);
  return { under, over };
}

/** The deed's own tiles, from the reveal's Glaze (glaze.ts), while a card is up. */
function deedTiles(ctx: Ctx, pos: Position, t: number): Tile[] {
  if (pos.phase !== "card" && pos.phase !== "gap") return [];
  return tilesOf({
    seq: ctx.seq,
    pos,
    t,
    reduced: ctx.reduced,
    colorOf: ctx.colorOf,
  });
}

// ---- 1. Porcelain mosaic ------------------------------------------------------------------
// The finish rises as bisque and glazes in each square's colour; the board rests as porcelain.
// During the titles the board is veiled glaze and each deed lifts fresh bisque from its socket.
// On a quiet phone the wave glazes clear over white, and the colours dip on when the TV is done.

function mosaic(ctx: Ctx, t: number): Frame {
  const { seq } = ctx;
  const pos = positionAt(seq, t);
  const titles = titleGlazes(reveals(seq), ctx);
  if (ctx.quiet) {
    const end = quietEnd(seq);
    const tiles =
      t < end
        ? wave(ctx, t, F0, (cell) => ({
            peak: 1,
            to: ctx.blocks.has(cell) ? [ctx.ink] : [ctx.white],
            from: null,
            present: false,
          }))
        : wave(ctx, t, end, (cell) => ({
            peak: DIP,
            to: titles.get(cell) ?? ownGlaze(cell, ctx),
            from: ctx.blocks.has(cell) ? [ctx.ink] : [ctx.white],
            present: true,
          })).map((tile) =>
            titles.has(tile.cell) &&
            t > end + waveLength(ctx) &&
            tile.lift === 0
              ? { ...tile, lift: proudOf(ctx, t - end - waveLength(ctx)) }
              : tile,
          );
    return {
      flat: () => PLAIN,
      veil: () => 0,
      ...split(tiles),
      stage: false,
      pos,
    };
  }

  const veil = stageVeil(ctx, pos, t);
  const stageAt = seq.cards[0]!.start - LEAD_IN;
  if (t < stageAt) {
    const tiles = wave(ctx, t, F0, (cell) => ({
      peak: 1,
      to: ownGlaze(cell, ctx),
      from: null,
      present: false,
    }));
    return { flat: () => PLAIN, veil, ...split(tiles), stage: true, pos };
  }
  if (pos.phase === "rest") {
    return {
      flat: () => PLAIN,
      veil,
      under: restBoard(ctx, pos.since, titles),
      over: [],
      stage: true,
      pos,
    };
  }
  // Through the titles: the glazed board under the veil, the deed's squares lifted out of it.
  // From the closing line the earned titles take their glaze, as they rest.
  const closing = pos.card?.kind === "closing";
  const lifted = liftedNow(pos, t);
  const under = restBoard(ctx, 0, closing ? titles : new Map()).filter(
    (tile) => !lifted.has(tile.cell),
  );
  return {
    flat: () => PLAIN,
    veil,
    under,
    over: deedTiles(ctx, pos, t),
    stage: true,
    pos,
  };
}

// ---- 2. Fired late ------------------------------------------------------------------------
// The finish turns the board to bisque and it stays clay through the titles; each title glazes
// its own squares at the name and they stay glazed; the rest glazes in one wave under the closing
// line. On a quiet phone the board is bisque until the TV is done, then it glazes in one wave.

function late(ctx: Ctx, t: number): Frame {
  const { seq } = ctx;
  const pos = positionAt(seq, t);
  const titles = titleGlazes(reveals(seq), ctx);
  const bisqueWave = (cell: number): Dip => ({
    peak: 1,
    to: ctx.blocks.has(cell) ? [ctx.ink] : null,
    from: null,
    present: false,
  });
  if (ctx.quiet) {
    const end = quietEnd(seq);
    const tiles =
      t < end
        ? wave(ctx, t, F0, bisqueWave)
        : wave(ctx, t, end, (cell) => ({
            peak: DIP,
            to: titles.get(cell) ?? ownGlaze(cell, ctx),
            from: ctx.blocks.has(cell) ? [ctx.ink] : null,
            present: true,
          })).map((tile) =>
            titles.has(tile.cell) &&
            t > end + waveLength(ctx) &&
            tile.lift === 0
              ? { ...tile, lift: proudOf(ctx, t - end - waveLength(ctx)) }
              : tile,
          );
    return {
      flat: () => PLAIN,
      veil: () => 0,
      ...split(tiles),
      stage: false,
      pos,
    };
  }

  const veil = stageVeil(ctx, pos, t);
  const stageAt = seq.cards[0]!.start - LEAD_IN;
  if (t < stageAt) {
    const tiles = wave(ctx, t, F0, bisqueWave);
    return { flat: () => PLAIN, veil, ...split(tiles), stage: true, pos };
  }

  const closing = seq.cards.find((c) => c.kind === "closing")!;
  // The clay board with each landed title glazed in.
  const landed = titleGlazes(landedCards(seq, pos), ctx);
  const clay = (cell: number): readonly string[] | null =>
    landed.get(cell) ?? (ctx.blocks.has(cell) ? [ctx.ink] : null);

  if (t < closing.start) {
    const lifted = liftedNow(pos, t);
    const under: Tile[] = [];
    for (const cell of allCells(ctx)) {
      if (lifted.has(cell)) continue;
      const colors = clay(cell);
      under.push({
        cell,
        opacity: 1,
        lift: 0,
        glaze: colors === null ? 0 : 1,
        colors: colors ?? [],
        turn: 0,
      });
    }
    return {
      flat: () => PLAIN,
      veil,
      under,
      over: deedTiles(ctx, pos, t),
      stage: true,
      pos,
    };
  }

  // Under the closing line, everything still clay glazes in one wave, quicker than the finish's.
  const start = closing.start + 0.15;
  const spread = ctx.spread * 0.8;
  const fired = wave(
    ctx,
    t,
    start,
    (cell) => {
      const had = clay(cell);
      return had !== null
        ? { peak: 0, to: had, from: had, present: true }
        : { peak: DIP, to: ownGlaze(cell, ctx), from: null, present: true };
    },
    spread,
  ).map((tile) => {
    // Squares already glazed (titles, blocks) sit still through the wave.
    const had = clay(tile.cell);
    return had === null
      ? tile
      : { ...tile, lift: 0, glaze: 1, colors: had, turn: 0 };
  });
  const settled = start + waveLength(ctx, spread);
  if (pos.phase === "rest" && t > settled) {
    return {
      flat: () => PLAIN,
      veil,
      under: restBoard(ctx, t - settled, titles),
      over: [],
      stage: true,
      pos,
    };
  }
  return { flat: () => PLAIN, veil, ...split(fired), stage: true, pos };
}

// ---- 3. Restrained ------------------------------------------------------------------------
// Today's board with one change: the quiet phone's plain state is bisque in place of grey. A
// finish with no TV blooms flat as it does now; the titles are Glaze as shipped; the board rests
// as the flat mosaic with the earned squares glazed flush.

function restrained(ctx: Ctx, t: number): Frame {
  const { seq } = ctx;
  const pos = positionAt(seq, t);
  const rest = restTiles(reveals(seq), ctx.colorOf);
  const titled = new Set(rest.map((r) => r.cell));
  const wash = (cell: number, amount: number): Flat => {
    if (ctx.blocks.has(cell)) return PLAIN;
    return {
      color: ctx.colorOf(ctx.owner.get(cell) ?? null),
      tint: amount,
      letter: 1,
    };
  };

  if (ctx.quiet) {
    const end = quietEnd(seq);
    if (t < end) {
      const tiles = wave(ctx, t, F0, () => ({
        peak: 1,
        // The blocks stay the board's own flat blocks here: the porcelain is the plain state only.
        to: null,
        from: null,
        present: false,
      })).filter((tile) => !ctx.blocks.has(tile.cell));
      return {
        flat: () => PLAIN,
        veil: () => 0,
        ...split(tiles),
        stage: false,
        pos,
      };
    }
    // The TV is done: the clay lets go along the diagonal and the flat mosaic is under it; the
    // earned squares keep their tile and take their glaze.
    const glazes = titleGlazes(reveals(seq), ctx);
    const tiles: Tile[] = [];
    const flatAt = new Map<number, number>();
    for (const cell of allCells(ctx)) {
      if (ctx.blocks.has(cell)) continue;
      const local = t - end - delayOf(cell, ctx);
      const k = ctx.reduced
        ? Math.min(1, Math.max(0, local / 0.3))
        : easeOut(local / 0.4);
      flatAt.set(cell, k);
      const earned = glazes.get(cell);
      if (earned !== undefined)
        tiles.push({
          cell,
          opacity: 1,
          lift: 0,
          glaze: k,
          colors: earned,
          turn: 0,
        });
      else if (k < 1)
        tiles.push({
          cell,
          opacity: 1 - k,
          lift: 0,
          glaze: 0,
          colors: [],
          turn: 0,
        });
    }
    return {
      flat: (cell) => wash(cell, WASH_ALPHA * (flatAt.get(cell) ?? 0)),
      veil: () => 0,
      under: tiles,
      over: [],
      stage: false,
      pos,
    };
  }

  const veil = stageVeil(ctx, pos, t);
  const stageAt = seq.cards[0]!.start - LEAD_IN;
  // Today's bloom, drawn flat: ink, the sweep into the full field (letters hidden), the held peak,
  // then the settle to the wash; it lifts as the stage comes up.
  if (pos.phase === "lead") {
    const settleAt =
      F0 + (BLOOM_SPREAD_MS + JITTER_MS + 480 + PEAK_HOLD_MS) / 1000;
    const lift = 1 - easeOut((t - stageAt) / 0.5);
    return {
      flat: (cell) => {
        if (ctx.blocks.has(cell)) return PLAIN;
        const col = cell % ctx.cols;
        const row = Math.floor(cell / ctx.cols);
        const at =
          F0 + bloomDelay(col, row, ctx.cols, ctx.rows, hash(cell)) / 1000;
        const field = ctx.reduced
          ? t >= F0
            ? 1
            : 0
          : easeOut((t - at) / 0.48);
        const settle = ctx.reduced ? 0 : easeOut((t - settleAt) / 0.6);
        const tint = field * (1 - settle) + WASH_ALPHA * settle;
        const amount = ctx.reduced ? WASH_ALPHA * field : tint;
        return {
          color: ctx.colorOf(ctx.owner.get(cell) ?? null),
          tint: amount * lift,
          letter: ctx.reduced ? 1 : 1 - field * (1 - settle),
        };
      },
      veil,
      under: [],
      over: [],
      stage: true,
      pos,
    };
  }
  const closingOrRest = pos.phase === "rest" || pos.card?.kind === "closing";
  const up =
    pos.phase === "rest"
      ? 1
      : closingOrRest
        ? easeOut((t - pos.card!.start) / 0.6)
        : 0;
  return {
    flat: (cell) =>
      titled.has(cell) && pos.phase === "rest"
        ? PLAIN
        : // The stage's closing light, then the room's own board under it once the stage is gone.
          wash(cell, t >= endOf(seq) ? WASH_ALPHA : 0.45 * up),
    veil,
    under: pos.phase === "rest" ? rest : [],
    over: deedTiles(ctx, pos, t),
    stage: true,
    pos,
  };
}

export function frameAt(dir: Direction, ctx: Ctx, t: number): Frame {
  if (dir === "mosaic") return mosaic(ctx, t);
  if (dir === "late") return late(ctx, t);
  return restrained(ctx, t);
}

/** The clock's end: the reveal over, everything at rest, a beat to look at it. */
export const endAt = (ctx: Ctx): number =>
  endOf(ctx.seq) + waveLength(ctx) + 1.5;

/** Named moments on the clock, for stills: mid-wave at the finish, a title's name landing, the
 * closing line's wave, the rest. On a quiet phone `quietglaze` is its glaze wave after the TV. */
export function momentAt(name: string, ctx: Ctx): number | null {
  const shown = reveals(ctx.seq);
  const closing = ctx.seq.cards.find((c) => c.kind === "closing")!;
  switch (name) {
    case "finish":
      return F0 + ctx.spread * 0.5 + 0.25;
    case "mid": {
      const card = shown[Math.min(1, shown.length - 1)]!;
      return card.steps.at(-1)!.start + 0.45;
    }
    case "deed": {
      const card = shown[Math.min(1, shown.length - 1)]!;
      return card.steps.find((s) => s.step === "beat")!.start + 0.3;
    }
    case "closing":
      return closing.start + 0.15 + ctx.spread * 0.4 + 0.25;
    case "quietglaze":
      return quietEnd(ctx.seq) + ctx.spread * 0.5 + 0.25;
    case "rest":
      return endAt(ctx);
    default:
      return null;
  }
}
