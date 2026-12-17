// Prototype only (`?demo=titles`). What the finale stages and for how long: the pure half of the
// titles prototype, so the order and the reading rule are tested apart from any drawing.
//
// The order is order of appearance: each credit at the solve-clock moment its title is about,
// a tie in the room's member order. Never by squares or any count, so the order of the credits
// can never read as a ranking (ENDGAME-SURFACE.md 2.8 rule 19). Shared credits follow in their
// own time order, then the bows, who placed nothing, in member order.
//
// The timing is the replay's reading rule (2.8 rules 5 and 6, endgame/clock.ts readTime on the
// TV's numbers): a card stands READ_LEAD plus its words at READ_RATE, between STAND_MIN and
// STAND_MAX, one at a time, each read whole. A rolling credit is in full view at least that
// long.
import { readTime, TV_NUMBERS } from "../../endgame/clock";
import type { TitleLine, WireTitles } from "./titlesWire";

/** The three directions the prototype stages. */
export type Direction = "curtain" | "cards" | "bow";

/** One thing the finale stages. A bow and a group of bows have no words; `together` is the whole
 * room at the end of Take a bow, under the room title when there is one. */
export interface FinaleCard {
  readonly kind: "credit" | "shared" | "bow" | "bows" | "room" | "together";
  readonly userIds: readonly string[];
  readonly cells: readonly number[];
  readonly name: TitleLine | null;
  readonly detail: TitleLine | null;
  /** The solve-clock moment it is about; null for a bow. */
  readonly atSeconds: number | null;
}

export interface Appearance {
  readonly credits: readonly FinaleCard[];
  readonly shared: readonly FinaleCard[];
  readonly bows: readonly FinaleCard[];
  readonly room: FinaleCard | null;
}

/** The titles in order of appearance. `members` is the room's member order. */
export function appearance(
  titles: WireTitles,
  members: readonly string[],
): Appearance {
  const seat = (userId: string): number => {
    const i = members.indexOf(userId);
    return i === -1 ? members.length : i;
  };
  const credits = titles.credits
    .map((c): FinaleCard => ({
      kind: "credit",
      userIds: [c.userId],
      cells: c.cells,
      name: c.name,
      detail: c.detail,
      atSeconds: c.atSeconds,
    }))
    .sort(
      (a, b) =>
        (a.atSeconds ?? 0) - (b.atSeconds ?? 0) ||
        seat(a.userIds[0] ?? "") - seat(b.userIds[0] ?? ""),
    );
  const shared = titles.shared
    .map((s): FinaleCard => ({
      kind: "shared",
      userIds: s.userIds,
      cells: s.cells,
      name: s.name,
      detail: s.detail,
      atSeconds: s.atSeconds,
    }))
    // A stable sort: shared credits at one moment keep the order they were sent in.
    .sort((a, b) => (a.atSeconds ?? 0) - (b.atSeconds ?? 0));
  const bows = [...titles.bows]
    .sort((a, b) => seat(a) - seat(b))
    .map((userId): FinaleCard => ({
      kind: "bow",
      userIds: [userId],
      cells: [],
      name: null,
      detail: null,
      atSeconds: null,
    }));
  const room: FinaleCard | null =
    titles.room === null
      ? null
      : {
          kind: "room",
          userIds: [],
          cells: titles.room.cells,
          name: titles.room.name,
          detail: titles.room.detail,
          atSeconds: titles.room.atSeconds,
        };
  return { credits, shared, bows, room };
}

/** What a direction stages, in order. Curtain call closes on the room title; Place cards
 * captions the board with it first; Take a bow ends with everyone together under it. */
export function finaleCards(
  direction: Direction,
  titles: WireTitles,
  members: readonly string[],
): FinaleCard[] {
  const a = appearance(titles, members);
  const people = [...a.credits, ...a.shared];
  const bowed: FinaleCard[] =
    a.bows.length === 0
      ? []
      : [
          {
            kind: "bows",
            userIds: a.bows.flatMap((b) => b.userIds),
            cells: [],
            name: null,
            detail: null,
            atSeconds: null,
          },
        ];
  switch (direction) {
    case "curtain":
      return [...people, ...bowed, ...(a.room === null ? [] : [a.room])];
    case "cards":
      return [...(a.room === null ? [] : [a.room]), ...people, ...bowed];
    case "bow":
      return [
        ...people,
        ...a.bows,
        {
          kind: "together",
          userIds: members,
          cells: [],
          name: a.room?.name ?? null,
          detail: a.room?.detail ?? null,
          atSeconds: null,
        },
      ];
  }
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
 * next one's arrival). */
export function timeline(
  stands: readonly number[],
  gap: number,
): { start: number; end: number }[] {
  const out: { start: number; end: number }[] = [];
  let t = 0;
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
