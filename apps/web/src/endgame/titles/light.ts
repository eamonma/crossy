// What the stage shows at a moment, whatever screen it is on: how far each line has come in, the
// light on every square of the board, the screen's own colour at its owner's name, and the stage
// itself coming up and going. Pure. The rule it keeps: nothing before the name wears anyone's
// colour, and the name glazes the deed's squares in it (glaze.ts).
import { clamp01, easeOut, fade } from "./ease";
import type { Card, Position, Sequence } from "./sequence";

export interface StageClock {
  readonly seq: Sequence;
  readonly pos: Position;
  readonly t: number;
  readonly reduced: boolean;
}

/** The stage comes up this long before the first title, over the lifting bloom, and fades in
 * over UP; the board steps back over DIM_FOR once it is up. */
export const LEAD_IN = 1.5;
const UP = 0.5;
const DIM_FOR = 0.9;
/** At rest the stage holds the glazed board this long, then fades out over OUT to the room's own
 * board, which keeps the glaze. */
export const REST_HOLD = 1.4;
export const OUT = 0.6;

/** Where the reveal is over on this clock: the stage gone, the room's own board under it. */
export const endOf = (seq: Sequence): number => seq.restAt + REST_HOLD + OUT;

/** When the stage's curtain is all the way up, covering the room under it. */
export const coverAt = (seq: Sequence): number =>
  seq.cards[0]!.start - LEAD_IN + UP;

/** The stage's own opacity: up before the first title, down after the rest's hold. */
export function curtainOf(seq: Sequence, t: number): number {
  const first = seq.cards[0]!.start;
  const up = easeOut((t - (first - LEAD_IN)) / UP);
  const down = 1 - easeOut((t - (seq.restAt + REST_HOLD)) / OUT);
  return Math.min(up, down);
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
}

const out = (pos: Position): number =>
  pos.phase === "gap" ? 1 - easeOut(pos.progress * 1.4) : 1;

/** Each line's arrival, from where the card is. A card's lines leave together in its gap. */
export function linesOf({ pos, reduced, t, seq }: StageClock): Lines {
  const card = pos.card;
  if (card === null) return { card, title: 0, deed: 0, name: 0, beat: 0 };
  const gone = out(pos);
  const since = t - card.start;
  if (card.steps.length === 0) {
    const up = fade(since, 0, 0.5, reduced) * gone;
    return {
      card,
      title: up,
      deed: 0,
      name: fade(since, 0.25, 0.5, reduced) * gone,
      beat: 1,
    };
  }
  const at = (step: string): number => {
    const s = card.steps.find((x) => x.step === step);
    return s === undefined ? 0 : s.start - card.start;
  };
  const beatSpan = card.steps.find((x) => x.step === "beat")!;
  const beat = clamp01((t - beatSpan.start) / (beatSpan.end - beatSpan.start));
  // The held beat: the words step back while the evidence stays up, and come up with the name.
  const held =
    pos.step === "beat" ? 1 - 0.45 * (reduced ? 1 : easeOut(beat * 2.5)) : 1;
  const name =
    seq.solo || !card.steps.some((s) => s.step === "name")
      ? 0
      : t < card.start + at("name")
        ? 0
        : fade(since, at("name"), 0.32, reduced) * gone;
  return {
    card,
    title: fade(since, at("title"), 0.55, reduced) * gone * held,
    deed: fade(since, at("deed"), 0.45, reduced) * gone * held,
    name,
    beat,
  };
}

/** How far this screen's owner's colour washes it: at their own name, never for the room's
 * moment, never alone. */
export function mineOf(clock: StageClock, self: string | null): number {
  const card = clock.pos.card;
  if (self === null || card === null || card.kind !== "reveal") return 0;
  if (clock.seq.solo || !card.userIds.includes(self)) return 0;
  return linesOf(clock).name;
}

/** A square's light on the stage's board. */
export interface Paint {
  /** How far the square steps back, 0 to 1. */
  readonly veil: number;
  /** A person's colour over the square, and how much. */
  readonly color: string | null;
  readonly tint: number;
}

/** How dark a square's socket is, with its tile lifted out of it. */
const SOCKET = 0.92;

const PLAIN: Paint = { veil: 0, color: null, tint: 0 };

/** The board's light on every square, its stepped-back squares at `dim`. `writers` and `colorOf`
 * give the closing line and the rest everyone's colours together, as the finished board has them;
 * no reveal step reads them. */
export function paintOf(
  clock: StageClock,
  dim: number,
  writers: ReadonlyMap<number, string> | null = null,
  colorOf: (userId: string | null) => string = () => "transparent",
): (cell: number) => Paint {
  const { t, pos, seq, reduced } = clock;
  const writerTint = (cell: number, amount: number): Paint => {
    const who = writers?.get(cell) ?? null;
    return who === null || amount <= 0
      ? PLAIN
      : { veil: 0, color: colorOf(who), tint: amount };
  };

  // The lead: the stage comes up on the finished board, which then steps back.
  if (pos.phase === "lead") {
    const from = seq.cards[0]!.start - LEAD_IN + UP;
    const veil = dim * fade(t, from, DIM_FOR, reduced);
    return () => ({ ...PLAIN, veil });
  }

  // At rest: the board comes back up, everyone's colours under the glazed tiles.
  if (pos.phase === "rest") {
    const k = fade(pos.since, 0, 0.6, reduced);
    return (cell) => ({ ...writerTint(cell, 0.45), veil: dim * (1 - k) });
  }

  const card = pos.card!;
  const since = t - card.start;
  const gone = out(pos);

  if (card.kind === "closing") {
    const up = fade(since, 0, 0.6, reduced);
    return (cell) => ({ ...writerTint(cell, 0.45 * up), veil: dim * (1 - up) });
  }

  // A reveal. Its squares are tiles (glaze.ts): the board under them is the socket each rose
  // out of, dark, with no light and no colour of its own.
  const deed = card.steps.find((s) => s.step === "deed");
  const own = new Set(card.cells);
  const deeper =
    pos.step === "beat" && !reduced
      ? dim + (1 - dim) * 0.15 * pos.progress
      : dim;
  const socket =
    pos.phase === "gap"
      ? dim + (SOCKET - dim) * gone
      : deed !== undefined && t >= deed.start
        ? SOCKET
        : dim;
  return (cell) => {
    if (!own.has(cell))
      return { ...PLAIN, veil: pos.step === "beat" ? deeper : dim };
    return { ...PLAIN, veil: socket };
  };
}
