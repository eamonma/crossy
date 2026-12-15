// The log's rows (design/post-game/ENDGAME-SURFACE.md section 2.1): one word row for each entry
// of the keystrokes route's `rows`, one pick row for each pick it is given, one end row at the
// solve length. Pure: two payloads and the grid's words in, rows out. The play gives it every
// pick the server sent, said or not (told.ts), so its rows and their keys (`rowKeys`) are the
// shared index of vectors/endgame/log-rows.json.
//
// Which keystroke finished a word and which moments have a sentence are the server's to say.
// This only sorts what it was sent and reads each word's letters off the log.
import type { PlayLog } from "./playLog";
import type { RenderedPick } from "./sentences";
import type { ClueRef, FinishedRow, WirePick } from "./wire";

/** A word of the grid, as the game view holds it. */
export interface GridWord {
  readonly number: number;
  readonly direction: "across" | "down";
  readonly cells: readonly number[];
  /** Clue prose, when the puzzle carries it. */
  readonly text?: string;
}

export const wordKey = (clue: ClueRef): string =>
  `${clue.number}-${clue.direction}`;

/** The grid's words by `wordKey`, for the lookups a row and a sentence need. */
export function indexWords(
  across: readonly GridWord[],
  down: readonly GridWord[],
): ReadonlyMap<string, GridWord> {
  const index = new Map<string, GridWord>();
  for (const word of [...across, ...down]) index.set(wordKey(word), word);
  return index;
}

/** One square of a finished word: the letter that stood when the word was finished, and the
 * person who placed the square. A word row names nobody; the owner is only a tint. */
export interface Chip {
  readonly letter: string;
  readonly owner: string | null;
}

export interface RowWord {
  readonly clue: ClueRef;
  readonly cells: readonly number[];
  readonly chips: readonly Chip[];
}

export type LogRow =
  | {
      readonly kind: "word";
      /** The solve-clock time of the keystroke that finished the words. */
      readonly t: number;
      readonly event: number;
      readonly words: readonly RowWord[];
    }
  | {
      readonly kind: "pick";
      /** Where the row sits in the log (`pickRowSeconds`). Its moment is the pick's own
       * `atSeconds`, which pacing reads from the pick and never assumes equal to this. */
      readonly t: number;
      readonly pick: RenderedPick;
    }
  | { readonly kind: "end"; readonly t: number };

/**
 * Where a pick's row sits on the solve clock: the one place that decides how a pick sorts into
 * the log. Today it sits at its moment (ENDGAME-SURFACE.md section 2.1).
 *
 * A rule under trial (2026-12-11, not adopted) would sit it where its lead-in starts,
 * `pick.playFromSeconds`, so that nothing a sentence describes happens on the board before
 * the sentence is at rest. That switch is this function's body and nothing else: `logRows`
 * sorts by it, and pacing takes a pick's moment from the pick, so the schedule plays the
 * whole lead-in under the resting row either way (pace.test.ts holds both).
 */
export function pickRowSeconds(pick: WirePick): number {
  return pick.atSeconds;
}

/**
 * The rows in time order. At one instant a word row comes before a pick row, and pick rows
 * keep the order of `picks`. The end row is last, at the solve length. `rowSeconds` places
 * each pick's row; it is `pickRowSeconds` everywhere but in the tests that hold the other
 * placement sound.
 */
export function logRows(
  log: PlayLog,
  finished: readonly FinishedRow[],
  picks: readonly RenderedPick[],
  words: ReadonlyMap<string, GridWord>,
  rowSeconds: (pick: WirePick) => number = pickRowSeconds,
): LogRow[] {
  const wordRows: LogRow[] = finished.map((row) => ({
    kind: "word",
    t: log.events[row.event]?.atSeconds ?? 0,
    event: row.event,
    words: row.clues.map((clue) => {
      const cells = words.get(wordKey(clue))?.cells ?? [];
      return {
        clue,
        cells,
        // As the word stood when it was finished: after the finishing keystroke landed.
        chips: cells.map((cell) => ({
          letter: log.standing(cell, row.event + 1)?.value ?? "",
          owner: log.ownerOf(cell),
        })),
      };
    }),
  }));
  const pickRows: LogRow[] = picks.map((pick) => ({
    kind: "pick",
    t: rowSeconds(pick.pick),
    pick,
  }));
  // A stable sort: equal times keep word rows in keystroke order and picks in the order sent.
  const rows = [...wordRows, ...pickRows].sort(
    (a, b) => a.t - b.t || (a.kind === b.kind ? 0 : a.kind === "word" ? -1 : 1),
  );
  return [...rows, { kind: "end", t: log.durationSeconds }];
}

/** Seconds as whole milliseconds, as vectors/endgame/log-rows.json reads a time: rounded to
 * nearest on the double as parsed, never truncated, never summed. */
const ms = (seconds: number): number => Math.round(seconds * 1000);

/**
 * A row's key in the shared index (vectors/endgame/log-rows.json), built only from what the
 * server sent: `w:<event>` for a word row, `p:<slot>:<ms>` for a pick row at its `atSeconds`,
 * `e:<ms>` for the end at the solve length.
 */
export function rowKey(row: LogRow): string {
  switch (row.kind) {
    case "word":
      return `w:${row.event}`;
    case "pick":
      return `p:${row.pick.pick.slot}:${ms(row.pick.pick.atSeconds)}`;
    case "end":
      return `e:${ms(row.t)}`;
  }
}

/** FNV-1a 32-bit over the UTF-8 bytes of `text`, as 8 lowercase hex digits. */
function fnv1a(text: string): string {
  let hash = 0x811c9dc5;
  for (const byte of new TextEncoder().encode(text))
    hash = Math.imul(hash ^ byte, 0x01000193);
  return (hash >>> 0).toString(16).padStart(8, "0");
}

/** The rows' keys in order and their fingerprint, `<count>-<hash>`: what two devices compare to
 * know they built the same rows. */
export interface LogKeys {
  readonly rows: readonly string[];
  readonly fingerprint: string;
}

/** The shared index of the log's rows as `logRows` builds them, before any fold of
 * presentation (told.ts maps the rows as told onto it). */
export function rowKeys(rows: readonly LogRow[]): LogKeys {
  const keys = rows.map(rowKey);
  return {
    rows: keys,
    fingerprint: `${keys.length}-${fnv1a(keys.join("|"))}`,
  };
}

/** Every word a row can open, in the order the log meets them. */
export function wordsInOrder(rows: readonly LogRow[]): RowWord[] {
  const seen = new Set<string>();
  const out: RowWord[] = [];
  for (const row of rows)
    if (row.kind === "word")
      for (const word of row.words) {
        const key = wordKey(word.clue);
        if (seen.has(key) || word.cells.length === 0) continue;
        seen.add(key);
        out.push(word);
      }
  return out;
}

/**
 * The picks that belong to a word (ENDGAME-SURFACE.md section 5): a pick with this word among
 * its sentences' clue values, or a pick of one or two squares whose first square is in it.
 * This reads values and squares, never a pick's kind.
 */
export function picksOfWord(
  picks: readonly RenderedPick[],
  word: { readonly clue: ClueRef; readonly cells: readonly number[] },
): RenderedPick[] {
  const key = wordKey(word.clue);
  return picks.filter((p) => {
    if (p.clues.some((clue) => wordKey(clue) === key)) return true;
    const first = p.pick.cells[0];
    return (
      first !== undefined &&
      p.pick.cells.length <= 2 &&
      word.cells.includes(first)
    );
  });
}
