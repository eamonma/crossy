// Roll call (owner ruling 2026-12-19): the TV's everyday solve screen. The strip becomes a roll
// beside the board: each person present keeps a row, in room order, with the clue they are on in
// their colour. Two on one word share it once: the first in room order carries the clue, the next
// reads "Sena with Bartholomew, 18 Across". The roll is a column of fixed height, so a long clue
// takes two lines only while everyone fits; past that it takes one, and past that the roll counts
// the people it cannot seat. Pure.
import type { Clue, Puzzle } from "../../domain/types";
import type { StripMember } from "./strip";
import { textEms } from "./layout";
import type { NewestWord } from "./words";

/** The roll's height under its head, in TV units (the 58-unit column less the head and its gap):
 * what decides two lines or one. */
export const ROLL_UNITS = 49;

/** A row's height in TV units, gap included, as tv.css draws them at 1080p: a slim row (a face and a
 * name), a lit row's name line and one clue line's height, and the QR's seat. */
const SLIM = 4.55;
const LIT_META = 3.75;
const LINE = 2.83;
const SEAT = 10.9;
/** What a second line of somebody's name adds to a slim row, whose face is taller than one line, and to a
 * lit one. */
const NAME_LINE = { slim: 1.12, lit: 2.16 } as const;
/** A name's line: its type size and its width, the column's less the face and the gap after it. */
const NAME = { em: 1.8, w: 45 } as const;
/** The most lines a name and what follows it are drawn on (tv.css .tv-roll-meta). */
const NAME_LINES = 3;
/** About this many characters of the serif at 2.4 units fill one line of the roll. */
const CHARS_PER_LINE = 40;

export interface RollPerson {
  readonly userId: string;
  /** Their name, whole. */
  readonly name: string;
  /** The wire colour. */
  readonly color: string;
}

/** A clue someone is on now, with its people newest first. */
export interface LitClue {
  /** `18A`, `2D`. */
  readonly key: string;
  readonly clue: Clue;
  readonly people: readonly RollPerson[];
  /** Everyone on it rests (the activity glow): it stays, quietly. */
  readonly resting: boolean;
}

export interface RollRow {
  readonly member: StripMember;
  readonly lit: LitClue | null;
  /** This row carries the clue: the first in room order on that word. */
  readonly first: boolean;
  /** On a word someone above carries: the newest other person on it, by name. */
  readonly partner: string | null;
}

export function clueKey(c: Pick<Clue, "number" | "direction">): string {
  return `${c.number}${c.direction === "across" ? "A" : "D"}`;
}

/**
 * The clues the people are on, from each person's newest word (words.ts), newest first. `recency`
 * is each person's last moment (activity.ts); `active` who is lit now.
 */
export function litClues(
  puzzle: Pick<Puzzle, "acrossClues" | "downClues">,
  words: readonly NewestWord[],
  members: readonly StripMember[],
  recency: ReadonlyMap<string, number>,
  active: ReadonlySet<string>,
): LitClue[] {
  const all = [...puzzle.acrossClues, ...puzzle.downClues];
  const byKey = new Map<string, { clue: Clue; people: RollPerson[] }>();
  for (const w of words) {
    const clue = all.find(
      (c) =>
        c.cells.length === w.cells.length &&
        c.cells.every((cell, i) => cell === w.cells[i]),
    );
    const m = members.find((x) => x.userId === w.userId);
    if (clue === undefined || m === undefined) continue;
    const key = clueKey(clue);
    const entry = byKey.get(key) ?? { clue, people: [] };
    entry.people.push({ userId: m.userId, name: m.name, color: m.color });
    byKey.set(key, entry);
  }
  const at = (userId: string): number => recency.get(userId) ?? 0;
  return [...byKey.entries()]
    .map(([key, e]) => {
      const people = [...e.people].sort((a, b) => at(b.userId) - at(a.userId));
      return {
        key,
        clue: e.clue,
        people,
        resting: people.every((p) => !active.has(p.userId)),
        newest: Math.max(...people.map((p) => at(p.userId))),
      };
    })
    .sort((a, b) => b.newest - a.newest)
    .map(({ newest, ...lit }) => {
      void newest;
      return lit;
    });
}

/** One row per person, in room order. */
export function rollRows(
  members: readonly StripMember[],
  lit: readonly LitClue[],
): RollRow[] {
  const carried = new Set<string>();
  return members.map((member) => {
    const on =
      lit.find((l) => l.people.some((p) => p.userId === member.userId)) ?? null;
    if (on === null) return { member, lit: null, first: false, partner: null };
    if (!carried.has(on.key)) {
      carried.add(on.key);
      return { member, lit: on, first: true, partner: null };
    }
    const other =
      on.people.find((p) => p.userId !== member.userId) ?? on.people[0];
    return { member, lit: on, first: false, partner: other?.name ?? null };
  });
}

/** The lines somebody's name takes with what the row says after it, "with Sena, 18 Across". */
function nameLines({ member, lit, partner }: RollRow): number {
  const said = [
    member.name,
    ...(partner === null ? [] : ["with", `${partner},`]),
    ...(lit === null ? [] : [`${lit.clue.number} ${lit.clue.direction}`]),
  ].join(" ");
  return Math.min(NAME_LINES, Math.ceil((textEms(said) * NAME.em) / NAME.w));
}

function rowUnits(row: RollRow, lines: number): number {
  const more = nameLines(row) - 1;
  if (!row.first || row.lit === null)
    return SLIM + (more > 0 ? NAME_LINE.slim + (more - 1) * NAME_LINE.lit : 0);
  const text = row.lit.clue.text ?? "";
  const n = Math.max(
    1,
    Math.min(lines, Math.ceil(text.length / CHARS_PER_LINE)),
  );
  return LIT_META + more * NAME_LINE.lit + n * LINE;
}

function units(rows: readonly RollRow[], lines: number, qr: boolean): number {
  return rows.reduce((h, r) => h + rowUnits(r, lines), 0) + (qr ? SEAT : 0);
}

/**
 * How the roll fits its column: a clue's lines (two while everyone fits, else one) and how many
 * rows it shows. Past one line each, it shows as many as fit with a line counting the rest.
 */
export function rollFit(
  rows: readonly RollRow[],
  qr: boolean,
): { lines: 1 | 2; shown: number } {
  if (units(rows, 2, qr) <= ROLL_UNITS) return { lines: 2, shown: rows.length };
  if (units(rows, 1, qr) <= ROLL_UNITS) return { lines: 1, shown: rows.length };
  let shown = rows.length - 1;
  while (shown > 0 && units(rows.slice(0, shown), 1, qr) + SLIM > ROLL_UNITS)
    shown -= 1;
  return { lines: 1, shown };
}
