// Prototype only (`?demo=reveal`). What every stage shares at a moment, whatever its staging: the
// board's light on every square and how far each line has come in. A node decides where things
// sit and how big; this decides what is lit and when, so the specification holds in every node:
// nothing before the name wears anyone's colour, and the name floods the deed's squares in it.
import type { Puzzle } from "../../domain/types";
import type { Paint } from "./Board";
import type { Porcelain, Tiles } from "./tileTypes";
import { easeOut, fade, flood, replay } from "./paint";
import type { Form } from "./scenes";
import { TIMING } from "./sequence";
import type { Card, Position, Sequence } from "./sequence";
import type { TitlesRoom } from "../titles/rooms";

export type { Porcelain, Tiles } from "./tileTypes";

export interface StageCtx {
  readonly room: TitlesRoom;
  readonly seq: Sequence;
  readonly pos: Position;
  readonly t: number;
  readonly form: Form;
  readonly reduced: boolean;
  /** This screen's owner is the one named, at the name: the screen takes their colour. */
  readonly mine: boolean;
  /** Whose screen it is, if anyone's. */
  readonly self: string | null;
  /** The picker's Faces: the room's faces in a strip under the words, on every node. */
  readonly faces: boolean;
  /** The node's squares: flat (every node before Glaze) or porcelain tiles. */
  readonly tiles?: Tiles;
  /** Glaze's porcelain: rendered stills (the default) or drawn. */
  readonly porcelain?: Porcelain;
  readonly colorOf: (userId: string | null) => string;
  readonly nameOf: (userId: string) => string;
}

/** The lead-in's clock: the finish's bloom up and held (as the party TV's), then lifting. */
export const BLOOM_UP = 0.35;
export const BLOOM_HOLD = 2.4;
export const FINALE = TIMING.land + BLOOM_UP + BLOOM_HOLD;
/** The board moves from the finish's place to the stage's during the dimmed hold. */
export const MOVE_AT = FINALE + 0.2;
export const MOVE_FOR = 0.9;

/** How far the board has moved from the finish to the stage's place, and from there to rest. */
export function travel(ctx: StageCtx): { toStage: number; toRest: number } {
  const { t, seq, reduced } = ctx;
  if (reduced)
    return {
      toStage: t >= MOVE_AT ? 1 : 0,
      toRest: t >= seq.restAt ? 1 : 0,
    };
  return {
    toStage: Math.min(1, Math.max(0, (t - MOVE_AT) / MOVE_FOR)),
    toRest: Math.min(1, Math.max(0, (t - seq.restAt) / MOVE_FOR)),
  };
}

export interface Lines {
  /** The card on screen (fading out in its gap), if any. */
  readonly card: Card | null;
  /** How far each line has come in, 0 to 1, already faded out in a gap. */
  readonly title: number;
  readonly deed: number;
  readonly name: number;
  /** Through the beat, 0 to 1; 1 after it. */
  readonly beat: number;
  /** The finish's own lines: up through the bloom, gone by the first title. */
  readonly finish: number;
}

/** Each line's arrival, from where the card is. A card's lines leave together in its gap. */
export function linesOf(ctx: StageCtx): Lines {
  const { pos, reduced, seq, t } = ctx;
  const finish =
    t < TIMING.land
      ? 0
      : reduced
        ? t < FINALE + 0.6
          ? 1
          : 0
        : Math.min(
            easeOut((t - TIMING.land) / 0.6),
            1 - easeOut((t - FINALE) / 0.6),
          );
  const card = pos.card;
  if (card === null)
    return { card, title: 0, deed: 0, name: 0, beat: 0, finish };
  const out =
    pos.phase === "gap" ? (reduced ? 0 : 1 - easeOut(pos.progress * 1.4)) : 1;
  const since = t - card.start;
  if (card.steps.length === 0) {
    const up = fade(since, 0, 0.5, reduced) * out;
    return {
      card,
      title: up,
      deed: fade(since, 0.15, 0.5, reduced) * out,
      name: up,
      beat: 1,
      finish,
    };
  }
  const at = (step: string): number => {
    const s = card.steps.find((x) => x.step === step);
    return s === undefined ? 0 : s.start - card.start;
  };
  const beatSpan = card.steps.find((x) => x.step === "beat")!;
  const beat = Math.min(
    1,
    Math.max(0, (t - beatSpan.start) / (beatSpan.end - beatSpan.start)),
  );
  // The held beat: the words step back while the evidence stays lit, and come up with the name.
  const held =
    pos.step === "beat" ? 1 - 0.45 * (reduced ? 1 : easeOut(beat * 2.5)) : 1;
  return {
    card,
    title: fade(since, at("title"), 0.55, reduced) * out * held,
    deed: fade(since, at("deed"), 0.45, reduced) * out * held,
    name: seq.solo ? 1 * out : fade(since, at("name"), 0.32, reduced) * out,
    beat,
    finish,
  };
}

/** How far each face is lit in its person's colour, 0 to 1: dimmed and equal through every
 * title until the name lights one; the end cards light whom they name; the rest lets them go.
 * With `finish`, 1c's faces also show their colours through the finish and dim as the board moves
 * to the stage; the Faces strip stays dark until a name, so it never shows a colour early. */
export function faceLight(
  ctx: StageCtx,
  finish = false,
): (userId: string) => number {
  const { pos, seq } = ctx;
  const card = pos.card;
  const { toStage } = travel(ctx);
  const lines = linesOf(ctx);
  return (id) => {
    if (pos.phase === "lead") return finish ? 1 - toStage : 0;
    if (pos.phase === "rest" || card === null) return 0;
    if (card.kind === "reveal")
      // The room's moment names nobody, so the whole cast lights at its landing.
      return card.userIds.length === 0 || card.userIds.includes(id)
        ? seq.solo
          ? lines.title
          : lines.name
        : 0;
    return card.userIds.includes(id)
      ? lines.name
      : card.kind === "room"
        ? 0.35 * lines.title
        : 0;
  };
}

/** Everyone's colours together on the board, at `amount`: the closing line and the rest. */
const writerTint = (
  ctx: StageCtx,
  cell: number,
  amount: number,
): Partial<Paint> => {
  const who = ctx.room.writers.get(cell) ?? null;
  return who === null ? {} : { color: ctx.colorOf(who), tint: amount };
};

/** How dark a square's socket is, with its tile lifted out of it. */
const SOCKET = 0.92;

/** The board's light on every square, for a stage whose stepped-back squares sit at `dim` and
 * whose lead-in board shows at full. */
export function paintOf(ctx: StageCtx, dim: number): (cell: number) => Paint {
  const { t, pos, seq, reduced, room } = ctx;
  const base = (cell: number): Paint => ({
    veil: 0,
    lit: 0,
    color: null,
    tint: 0,
    gold: 0,
    letter: cell !== room.lastCell || t >= TIMING.land,
  });

  // The finish: the last square lands, the board blooms gold, lifts, and steps back.
  if (pos.phase === "lead") {
    const up = reduced
      ? t >= TIMING.land
        ? 1
        : 0
      : easeOut((t - TIMING.land) / BLOOM_UP);
    const lift = reduced ? (t >= FINALE ? 1 : 0) : easeOut((t - FINALE) / 0.6);
    const gold = t < TIMING.land ? 0 : 0.36 * up * (1 - lift);
    const veil = reduced
      ? t >= FINALE
        ? dim
        : 0
      : dim * easeOut((t - FINALE) / 1.2);
    return (cell) => {
      const p = base(cell);
      // The last square writes in with its own small flash of light.
      const last =
        cell === room.lastCell && t >= TIMING.land && !reduced
          ? Math.max(0, 1 - (t - TIMING.land) / 0.5)
          : 0;
      return { ...p, gold, lit: last, veil };
    };
  }

  // At rest, Place cards: the moonlit board, and each title's squares in its colour.
  if (pos.phase === "rest") {
    const k = travel(ctx).toRest;
    const titled = new Map<number, string>();
    for (const c of seq.cards)
      if (c.kind === "reveal")
        for (const cell of c.cells) {
          const who = room.writers.get(cell) ?? null;
          titled.set(
            cell,
            who !== null && c.userIds.includes(who)
              ? who
              : (c.userIds[0] ?? ""),
          );
        }
    const glaze = ctx.tiles === "glaze";
    return (cell) => {
      const who = titled.get(cell);
      // Under Glaze the earned squares are glazed tiles (glaze.ts), so the board under them stays plain.
      return who === undefined || glaze
        ? { ...base(cell), veil: dim * (1 - k) + 0.25 * k }
        : {
            ...base(cell),
            color: ctx.colorOf(who),
            tint: 0.55 * k,
            veil: dim * (1 - k),
          };
    };
  }

  const card = pos.card!;
  const since = t - card.start;
  const gapOut =
    pos.phase === "gap" ? (reduced ? 0 : 1 - easeOut(pos.progress * 1.4)) : 1;

  if (card.kind === "room") {
    const up = fade(since, 0, 0.6, reduced) * gapOut;
    const own = new Set(card.cells);
    const glaze = ctx.tiles === "glaze";
    return (cell) => ({
      ...base(cell),
      ...writerTint(ctx, cell, 0.4 * up),
      // Under Glaze its squares rise as bisque tiles out of dark sockets.
      lit: own.has(cell) && !glaze ? 0.25 * up : 0,
      veil: own.has(cell) && glaze ? SOCKET : dim * (1 - up),
      ...(own.has(cell) && glaze ? { color: null, tint: 0 } : {}),
    });
  }
  if (card.kind === "closing") {
    const up = fade(since, 0, 0.6, reduced);
    // Into the rest without a dip: the closing line hands its colours to Place cards.
    const keep = pos.phase === "gap" ? 1 - pos.progress * 0.2 : 1;
    return (cell) => ({
      ...base(cell),
      ...writerTint(ctx, cell, 0.45 * up * keep),
      veil: dim * (1 - up),
    });
  }
  if (card.kind === "bows") return (cell) => ({ ...base(cell), veil: dim });

  // A reveal.
  const deed = card.steps.find((s) => s.step === "deed")!;
  const landing = card.steps[card.steps.length - 1]!;
  const named = card.userIds;
  const own = new Set(card.cells);
  const lit = replay(card.cells, t - deed.start, reduced);
  const flooded = flood(card.cells, t - landing.start, reduced);
  // A shared credit's squares flood in whoever of them wrote each one.
  const colorAt = (cell: number): string => {
    const who = room.writers.get(cell) ?? null;
    return ctx.colorOf(
      who !== null && named.includes(who) ? who : (named[0] ?? null),
    );
  };
  // The beat holds the board dim, the deed's squares lit.
  const deeper =
    pos.step === "beat" && !reduced
      ? dim + (1 - dim) * 0.15 * pos.progress
      : dim;
  const glaze = ctx.tiles === "glaze";
  return (cell) => {
    const p = base(cell);
    if (!own.has(cell))
      return { ...p, veil: pos.step === "beat" ? deeper : dim };
    // Under Glaze the deed's squares are tiles (glaze.ts): the board under them is the socket each
    // rose out of, dark, with no light and no colour of its own.
    if (glaze)
      return {
        ...p,
        veil: t >= deed.start && pos.phase === "card" ? SOCKET : dim,
      };
    const l = (lit.get(cell) ?? 0) * gapOut;
    if (seq.solo)
      // Alone the name is never in doubt: the deed replays in the solver's colour.
      return { ...p, color: colorAt(cell), tint: l, veil: dim * (1 - l) };
    const f = (t >= landing.start ? (flooded.get(cell) ?? 0) : 0) * gapOut;
    const back = pos.phase === "gap" ? dim * (1 - gapOut) : 0;
    return {
      ...p,
      lit: l * (1 - f),
      color: f > 0 ? colorAt(cell) : null,
      tint: f,
      veil: Math.max(back, dim * (1 - l)),
    };
  };
}

/** The board's box on a stage, in the stage's units. */
export interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
}

/** The finish's board on a wide screen and on a phone, the same for every node. */
export const LEAD_WIDE: Box = { x: 34, y: 7.75, w: 52 };
export const LEAD_TALL: Box = { x: 3, y: 20, w: 34 };

/** The height of a screen in its own units: 120 across for a TV or a laptop, 40 for a phone. */
export const heightOf = (form: Form): number =>
  form === "tv" ? 67.5 : form === "laptop" ? 75 : 40 * (19.5 / 9);

/** The board's height for a box. */
export const boxH = (box: Box, puzzle: Puzzle): number =>
  (box.w * puzzle.rows) / puzzle.cols;
