// Prototype only (`?demo=titles`). What the finale stages and for how long: the pure half of the
// titles prototype, so the order and the reading rule are tested apart from any drawing.
//
// The order is the server's: the reveal in playing order, the rarest last (ENDGAME.md section
// 5.9). A title naming one person is a credit; naming two or more, a shared card; a moment that
// is the whole room's is a shared card naming nobody. Every title is set the same size, whoever
// it names (ENDGAME-SURFACE.md 2.8 rule 19). Then one closing beat naming everyone who stayed.
// There are no bows and no room title in version 2: the closing beat carries everyone.
//
// The timing is the replay's reading rule (2.8 rules 5 and 6, endgame/clock.ts readTime on the
// TV's numbers): a card stands READ_LEAD plus its words at READ_RATE, between STAND_MIN and
// STAND_MAX, one at a time, each read whole. A rolling credit is in full view at least that
// long.
import { readTime, TV_NUMBERS } from "../../endgame/clock";
import type { TitleLine, WireTitle, WireTitles } from "./titlesWire";

/** The three directions the prototype stages. */
export type Direction = "curtain" | "cards" | "bow";

/** One thing the finale stages. `together` is the whole room at the end of Take a bow;
 * `company` the closing beat of the other two. The first titles' bows and room title are kinds
 * this build no longer stages. */
export interface FinaleCard {
  readonly kind:
    "credit" | "shared" | "bow" | "bows" | "room" | "together" | "company";
  readonly userIds: readonly string[];
  readonly cells: readonly number[];
  readonly name: TitleLine | null;
  /** The title's line, the counted fact said aloud. */
  readonly detail: TitleLine | null;
  /** The solve-clock moment it is about; null for the closing beat. */
  readonly atSeconds: number | null;
}

/** The dimmed board's hold, in seconds, between the finish and the first title. */
export const HOLD_BEFORE = 1.5;

/** The titles in the order the server sends them: the rarest last. */
export function appearance(titles: WireTitles): FinaleCard[] {
  return titles.reveal.map((t): FinaleCard => ({
    kind: t.userIds.length === 1 ? "credit" : "shared",
    userIds: t.userIds,
    cells: t.cells,
    name: t.name,
    detail: t.line,
    atSeconds: t.atSeconds,
  }));
}

/**
 * What the share card and the Rooms card carry, until the owner rules on it (ENDGAME.md section
 * 11, question 11): this prototype shows the rarest title that names nobody, or none.
 */
export function roomMoment(titles: WireTitles): WireTitle | null {
  const room = titles.reveal.filter((t) => t.userIds.length === 0);
  return room[room.length - 1] ?? null;
}

/** What a direction stages, in order: every title, then one beat naming everyone who stayed
 * (Curtain call and Place cards), or everyone together (Take a bow). */
export function finaleCards(
  direction: Direction,
  titles: WireTitles,
  members: readonly string[],
): FinaleCard[] {
  const cards = appearance(titles);
  const close: FinaleCard = {
    kind: direction === "bow" ? "together" : "company",
    userIds: members,
    cells: [],
    name: null,
    detail: null,
    atSeconds: null,
  };
  return [...cards, close];
}

/** The words a card puts on the screen: each name it shows, its title and its fact. */
export function wordsOn(said: {
  readonly names: readonly string[];
  readonly name: string | null;
  readonly detail: string | null;
}): number {
  const count = (s: string | null): number =>
    s === null ? 0 : s.split(/\s+/).filter((w) => w !== "").length;
  return (
    said.names.reduce((n, s) => n + count(s), 0) +
    count(said.name) +
    count(said.detail)
  );
}

/** A card's stand on the TV: the replay's reading time for its words (2.8 rule 5). */
export const standFor = (words: number): number => readTime(words, TV_NUMBERS);

/** One card at a time, each standing its whole reading time, `gap` between (its fade out and the
 * next one's arrival), the first after `lead`. */
export function timeline(
  stands: readonly number[],
  gap: number,
  lead = 0,
): { start: number; end: number }[] {
  const out: { start: number; end: number }[] = [];
  let t = lead;
  for (const stand of stands) {
    out.push({ start: round(t), end: round(t + stand) });
    t += stand + gap;
  }
  return out;
}

/** A roll's speed, in units a second: as fast as it can go while every card stays in full view of
 * the `window` for at least its reading time. The card with the least room to spare sets it. */
export function rollSpeed(
  window: number,
  items: readonly { readonly height: number; readonly read: number }[],
): number {
  let speed = Infinity;
  for (const it of items) {
    const room = Math.max(window - it.height, 0.001);
    speed = Math.min(speed, room / Math.max(it.read, 0.001));
  }
  return Number.isFinite(speed) ? speed : 1;
}

/** Reduce Motion's still roll: `perPage` cards a page, each page held for every card's reading on
 * it, since a viewer reads them in turn. */
export function pages(
  reads: readonly number[],
  perPage: number,
): { first: number; count: number; hold: number }[] {
  const out: { first: number; count: number; hold: number }[] = [];
  for (let first = 0; first < reads.length; first += perPage) {
    const page = reads.slice(first, first + perPage);
    out.push({
      first,
      count: page.length,
      hold: round(page.reduce((s, r) => s + r, 0)),
    });
  }
  return out;
}

const round = (x: number): number => Math.round(x * 1e6) / 1e6;
