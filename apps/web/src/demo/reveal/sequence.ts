// Prototype only (`?demo=reveal`). What the reveal stages and when: the pure half of the reveal
// prototype, so the order, the steps and the clock are tested apart from any drawing.
//
// One title is a delayed reveal, five to six seconds: the title, as the award's name; the deed, as
// the evidence, its squares replaying in neutral ink; a held beat with the sound rising; then the
// name, in its colour. Nothing before the name says who. Every title gets the same steps and the
// same beat and name, whoever it is and however big (ENDGAME-SURFACE.md 2.8 rule 19). Solo flips
// it: the name is never in doubt, so the title is the reveal.
//
// Titles run in the order the server sends them, the rarest last (ENDGAME.md 5.9). A moment that
// is the whole room's names nobody: no screen takes a colour or a buzz, and at its landing the
// whole cast stands.
// After the titles, the closing line naming everyone (alone, the solver's own line;
// endgame.reveal.closing); then the board rests with every title beside its squares (Place
// cards). Version 2 has no room title and no bows; their card kinds stay for the stagings that
// still draw them, and nothing here builds one.
//
// The scene's screens all read one clock. Next moves that clock to the next step, so every screen
// moves at once, whoever pressed.
import { readTime, TV_NUMBERS } from "../../endgame/clock";
import { sayClosing } from "../titles/say";
import type { TitleLine, WireTitles } from "../titles/titlesWire";

export const TIMING = {
  /** The last square lands this long into the scene's clock. */
  land: 0.8,
  /** The first title: after the finish's bloom (0.35 s up, 2.4 s held, as the party TV's) and a
   * 1.5 s dimmed hold. */
  first: 0.8 + 2.75 + 1.5,
  /** The held beat before the name. */
  beat: 1,
  /** The held beat later and alone: the same sequence, quicker to the name. */
  laterBeat: 0.4,
  /** The name's stand. */
  name: 1.5,
  /** Between one card and the next: its fade out. */
  gap: 0.4,
} as const;

/** Gilt's swell grows for this long before it lets go: it starts here before the name. */
export const SWELL = 0.95;

export type Step = "title" | "deed" | "beat" | "name";

export interface StepSpan {
  readonly step: Step;
  readonly start: number;
  readonly end: number;
}

export type CardKind = "reveal" | "room" | "bows" | "closing";

export interface Card {
  readonly kind: CardKind;
  /** Whom it names: one person, two or more together, or nobody for the room's moment. */
  readonly userIds: readonly string[];
  /** The squares it is about, in the order the title lists them. */
  readonly cells: readonly number[];
  /** The award's name: a title, or the room title. Null for the bows and the closing line. */
  readonly title: string | null;
  /** The evidence, the title's fact; the room title's detail. */
  readonly deed: string | null;
  /** The moment it is about on the solve clock; null for the bows and the closing line. */
  readonly atSeconds: number | null;
  readonly shared: boolean;
  readonly start: number;
  readonly end: number;
  /** A reveal's steps; the end cards have none. */
  readonly steps: readonly StepSpan[];
}

export interface Sequence {
  readonly cards: readonly Card[];
  readonly restAt: number;
  readonly solo: boolean;
  readonly beat: number;
}

/** A line's reading time on the TV: 0.5 s plus its words at 2.8 a second, 1.6 to 4.5 s. */
export const readFor = (text: string | null): number =>
  readTime(
    text === null ? 0 : text.split(/\s+/).filter((w) => w !== "").length,
    TV_NUMBERS,
  );

/** The prototype's own words for the end cards, not in the catalog. */
export const PROTO_LEAD = {
  bows: "Also in the room",
} as const;

export function buildSequence({
  titles,
  members,
  nameOf,
  say,
  beat,
  closing = sayClosing,
}: {
  titles: WireTitles;
  members: readonly string[];
  nameOf: (userId: string) => string;
  say: (line: TitleLine) => string | null;
  beat: number;
  /** The closing line, from the catalog: the room's, or the solver's alone. */
  closing?: (solo: boolean) => string;
}): Sequence {
  const solo = members.length === 1;
  const cards: Card[] = [];
  let t: number = TIMING.first;

  const push = (
    card: Omit<Card, "start" | "end" | "steps">,
    lengths: readonly (readonly [Step, number])[] | number,
  ): void => {
    const start = t;
    const steps: StepSpan[] = [];
    if (typeof lengths === "number") t += lengths;
    else
      for (const [step, len] of lengths) {
        steps.push({ step, start: round(t), end: round(t + len) });
        t += len;
      }
    cards.push({ ...card, start: round(start), end: round(t), steps });
    t += TIMING.gap;
  };

  for (const title of titles.reveal) {
    const name = say(title.name);
    const deed = say(title.line);
    // The room's moment names nobody: no screen is singled out, and the cast stands at its
    // landing (NameOf).
    const card = {
      kind: "reveal" as const,
      userIds: title.userIds,
      cells: title.cells,
      title: name,
      deed,
      atSeconds: title.atSeconds,
      shared: title.userIds.length > 1,
    };
    push(
      card,
      solo
        ? [
            ["deed", readFor(deed)],
            ["beat", beat],
            ["title", Math.max(TIMING.name, readFor(name))],
          ]
        : [
            ["title", readFor(name)],
            ["deed", readFor(deed)],
            ["beat", beat],
            ["name", TIMING.name],
          ],
    );
  }

  // The closing line: a room's names everyone under it; a solo's is the line alone.
  const last = closing(solo);
  push(
    {
      kind: "closing",
      userIds: members,
      cells: [],
      title: last,
      deed: null,
      atSeconds: null,
      shared: false,
    },
    readFor(solo ? last : [last, ...members.map(nameOf)].join(" ")) + 0.6,
  );

  return { cards, restAt: round(t), solo, beat };
}

export interface Position {
  readonly phase: "lead" | "card" | "gap" | "rest";
  /** The card on screen, or fading in its gap; -1 before the first and at rest. */
  readonly index: number;
  readonly card: Card | null;
  readonly step: Step | null;
  /** Seconds since the step began (the card, for an end card; the gap, in a gap). */
  readonly since: number;
  /** How far through the step, 0 to 1. */
  readonly progress: number;
}

export function positionAt(seq: Sequence, t: number): Position {
  const { cards } = seq;
  const first = cards[0];
  if (first === undefined || t < first.start)
    return {
      phase: t >= seq.restAt && first === undefined ? "rest" : "lead",
      index: -1,
      card: null,
      step: null,
      since: t,
      progress: first === undefined ? 1 : clamp01(t / first.start),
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
      const next = cards[i + 1];
      const to = next?.start ?? seq.restAt;
      return {
        phase: "gap",
        index: i,
        card,
        step: card.steps[card.steps.length - 1]?.step ?? null,
        since: t - card.end,
        progress: clamp01((t - card.end) / Math.max(to - card.end, 1e-6)),
      };
    }
    const span = card.steps.find((s) => t >= s.start && t < s.end);
    if (span === undefined)
      return {
        phase: "card",
        index: i,
        card,
        step: null,
        since: t - card.start,
        progress: clamp01((t - card.start) / (card.end - card.start)),
      };
    return {
      phase: "card",
      index: i,
      card,
      step: span.step,
      since: t - span.start,
      progress: clamp01((t - span.start) / (span.end - span.start)),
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

/** Where Next takes the clock from `t`: the start of the next step, the next card, or the rest. */
export function nextAt(seq: Sequence, t: number): number {
  if (t >= seq.restAt) return t;
  const marks: number[] = [];
  for (const card of seq.cards) {
    marks.push(card.start);
    for (const s of card.steps) marks.push(s.start);
  }
  marks.push(seq.restAt);
  const eps = 1e-6;
  return marks.find((m) => m > t + eps) ?? seq.restAt;
}

/** The scene's one clock: every screen reads `wall + shift`. */
export interface SceneClock {
  readonly shift: number;
}

export const sceneTime = (clock: SceneClock, wall: number): number =>
  wall + clock.shift;

/** Next, pressed by anyone at `wall`: the clock moves on to the next step, for every screen. */
export function press(
  clock: SceneClock,
  seq: Sequence,
  wall: number,
): SceneClock {
  const t = sceneTime(clock, wall);
  return { shift: clock.shift + (nextAt(seq, t) - t) };
}

export type Cue = "rise" | "land" | "close";

/** Where Gilt sounds: the swell rising into each name, the bell landing on it, and a quiet close
 * as the room's line comes up. */
export function cuesOf(
  seq: Sequence,
): { at: number; cue: Cue; card: number }[] {
  const out: { at: number; cue: Cue; card: number }[] = [];
  seq.cards.forEach((card, i) => {
    if (card.kind === "reveal") {
      const landing = card.steps[card.steps.length - 1]!;
      out.push({ at: round(landing.start - SWELL), cue: "rise", card: i });
      out.push({ at: landing.start, cue: "land", card: i });
    } else if (card.kind === "closing") {
      out.push({ at: card.start, cue: "close", card: i });
    }
  });
  return out;
}

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
const round = (x: number): number => Math.round(x * 1e6) / 1e6;
