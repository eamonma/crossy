// What the titles reveal stages and when (design/post-game/ENDGAME.md section 5.9): the pure half,
// so the order, the steps and the clock are tested apart from any drawing.
//
// One title is a delayed reveal: its name, as the award's; its line, the deed, as the evidence, its
// squares lifting in bisque; a held beat, neutral; then who it is, in their colour. Nothing before
// the name says who. Every title gets the same steps, beat and name, whoever it is and however big
// (ENDGAME-SURFACE.md 2.8 rule 19). Alone the name is never in doubt, so it flips: the line, the
// beat, then the title.
//
// Titles play in the order the server sends them, the rarest last; nothing here re-sorts them. A
// moment that is the whole room's names nobody: no screen takes a colour or a buzz, and at its
// landing the whole cast stands. After the last title, the closing line over the cast's names, then
// the board rests with every earned square glazed.
//
// Every screen of a room reads one clock from the finish: no screen tells another when to move
// (ENDGAME-SURFACE.md 2.8 rule 14), so the same titles give the same timeline everywhere.
import { TV_NUMBERS, readTime, wordsOf } from "../clock";
import type { SaidTitle } from "./reader";

export const TIMING = {
  /** On a finish seen live: the first title lands after the finish's bloom (0.35 s up, 2.4 s
   * held, as the party TV's) and a 1.5 s dimmed hold. */
  liveFirst: 0.35 + 2.4 + 1.5,
  /** Played again on demand: the stage comes up over the finished board, and the first title
   * lands shortly after. */
  againFirst: 1.6,
  /** The held beat before the name. */
  beat: 1,
  /** Played again, the same sequence, quicker to the name. */
  againBeat: 0.4,
  /** The name's stand. */
  name: 1.5,
  /** Between one card and the next: its fade out. */
  gap: 0.4,
  /** The closing line stands this much past its reading time. */
  closingHold: 0.6,
} as const;

/** The swell rises for this long before the name it lands on (a cue point; the reveal is silent). */
export const SWELL = 0.95;

export type Step = "title" | "deed" | "beat" | "name";

export interface StepSpan {
  readonly step: Step;
  readonly start: number;
  readonly end: number;
}

export interface Card {
  readonly kind: "reveal" | "closing";
  /** Whom it names: one person, two or more together, none for the room's own moment; the
   * closing line names the whole cast. */
  readonly userIds: readonly string[];
  /** The squares it is about, in the order the title lists them. */
  readonly cells: readonly number[];
  /** The title's name, or the closing line. */
  readonly title: string;
  /** The title's line; null on the closing line. */
  readonly deed: string | null;
  readonly start: number;
  readonly end: number;
  /** A reveal's steps; the closing line has none. */
  readonly steps: readonly StepSpan[];
}

export interface Sequence {
  readonly cards: readonly Card[];
  readonly restAt: number;
  readonly solo: boolean;
  readonly beat: number;
  /** Everyone in the room, for the room's moment and the closing line. */
  readonly cast: readonly string[];
}

/** A line's reading time on a stage: 0.5 s plus its words at 2.8 a second, 1.6 to 4.5 s. */
export const readFor = (text: string | null): number =>
  readTime(text === null ? 0 : wordsOf(text), TV_NUMBERS);

const round = (x: number): number => Math.round(x * 1e6) / 1e6;

/** The reveal for these titles, or null for a room with none: its endgame is as it was. */
export function buildSequence({
  titles,
  solo,
  beat,
  first,
  closing,
  cast,
  nameOf,
  alone = false,
}: {
  titles: readonly SaidTitle[];
  solo: boolean;
  beat: number;
  /** When the first title starts on this clock. */
  first: number;
  /** The closing line, the room's or the solver's own. */
  closing: string;
  cast: readonly string[];
  nameOf: (userId: string) => string;
  /** One title's moment alone (the Marquee): no closing line after it. */
  alone?: boolean;
}): Sequence | null {
  if (titles.length === 0) return null;
  const cards: Card[] = [];
  let t = first;

  for (const title of titles) {
    const lengths: [Step, number][] = solo
      ? [
          ["deed", readFor(title.line)],
          ["beat", beat],
          ["title", Math.max(TIMING.name, readFor(title.name))],
        ]
      : [
          ["title", readFor(title.name)],
          ["deed", readFor(title.line)],
          ["beat", beat],
          ["name", TIMING.name],
        ];
    const start = t;
    const steps: StepSpan[] = [];
    for (const [step, len] of lengths) {
      steps.push({ step, start: round(t), end: round(t + len) });
      t += len;
    }
    cards.push({
      kind: "reveal",
      userIds: title.userIds,
      cells: title.cells,
      title: title.name,
      deed: title.line,
      start: round(start),
      end: round(t),
      steps,
    });
    t += TIMING.gap;
  }

  if (alone) return { cards, restAt: round(t), solo, beat, cast };

  // The closing line: a room's names everyone under it; a solver's is the line alone.
  const words = solo ? closing : [closing, ...cast.map(nameOf)].join(" ");
  const start = t;
  t += readFor(words) + TIMING.closingHold;
  cards.push({
    kind: "closing",
    userIds: cast,
    cells: [],
    title: closing,
    deed: null,
    start: round(start),
    end: round(t),
    steps: [],
  });
  t += TIMING.gap;

  return { cards, restAt: round(t), solo, beat, cast };
}

export interface Position {
  readonly phase: "lead" | "card" | "gap" | "rest";
  /** The card on screen, or fading in its gap; -1 before the first and at rest. */
  readonly index: number;
  readonly card: Card | null;
  readonly step: Step | null;
  /** Seconds since the step began (the card, for the closing line; the gap, in a gap). */
  readonly since: number;
  /** How far through the step, 0 to 1. */
  readonly progress: number;
}

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));

export function positionAt(seq: Sequence, t: number): Position {
  const { cards } = seq;
  const first = cards[0]!;
  if (t < first.start)
    return {
      phase: "lead",
      index: -1,
      card: null,
      step: null,
      since: t,
      progress: clamp01(t / Math.max(first.start, 1e-6)),
    };
  if (t >= seq.restAt)
    return {
      phase: "rest",
      index: -1,
      card: null,
      step: null,
      since: t - seq.restAt,
      progress: 1,
    };
  for (let i = cards.length - 1; i >= 0; i--) {
    const card = cards[i]!;
    if (t < card.start) continue;
    if (t >= card.end) {
      const to = cards[i + 1]?.start ?? seq.restAt;
      return {
        phase: "gap",
        index: i,
        card,
        step: card.steps.at(-1)?.step ?? null,
        since: t - card.end,
        progress: clamp01((t - card.end) / Math.max(to - card.end, 1e-6)),
      };
    }
    const span = card.steps.find((s) => t >= s.start && t < s.end);
    return {
      phase: "card",
      index: i,
      card,
      step: span?.step ?? null,
      since: t - (span?.start ?? card.start),
      progress:
        span === undefined
          ? clamp01((t - card.start) / (card.end - card.start))
          : clamp01((t - span.start) / (span.end - span.start)),
    };
  }
  return {
    phase: "lead",
    index: -1,
    card: null,
    step: null,
    since: t,
    progress: 0,
  };
}

export type Cue = "rise" | "land" | "close";

/** Where the reveal's sound would sit: a swell rising into each landing, a bell on it, and a quiet
 * close under the closing line. Kept as cue points; the reveal plays silent. */
export function cuesOf(
  seq: Sequence,
): { at: number; cue: Cue; card: number }[] {
  const out: { at: number; cue: Cue; card: number }[] = [];
  seq.cards.forEach((card, i) => {
    if (card.kind === "reveal") {
      const landing = card.steps.at(-1)!;
      out.push({ at: round(landing.start - SWELL), cue: "rise", card: i });
      out.push({ at: landing.start, cue: "land", card: i });
    } else out.push({ at: card.start, cue: "close", card: i });
  });
  return out;
}
