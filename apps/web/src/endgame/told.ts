// The rows the play tells (ENDGAME-SURFACE.md section 2.1), after iOS's EndgameRows.told: every
// pick one row as the wire sent it, and the finish taking in the words it reports. The opening is
// one row lighting its square (owner ruling 2026-12-13): which keystroke it marks is the pick's
// own, so the web renders what the pick says and splits nothing off it. Reads typed values the
// wire sent, never a pick's kind, and invents no moment. Built on the web's own logRows.
//
// Every pick the server sent has a row, whether or not this build can say it: one it cannot is
// unsaid, a moment with its squares and no sentence (vectors/endgame/log-rows.json). So the rows
// before the fold (`sharedRows`) are the same on every build and every device, and a position in
// a finished room is an index into them. The fold is the web's presentation; `toldIndex` maps
// the rows as told onto that shared index and back.
import { logRows, rowKey } from "./logRows";
import type { GridWord, LogRow } from "./logRows";
import type { PlayLog } from "./playLog";
import { playPicks, renderPicks } from "./sentences";
import type { RenderedPick } from "./sentences";
import type { ClueRef, FinishedRow, WirePick } from "./wire";

const key = (c: ClueRef) => `${c.number}-${c.direction}`;

/** The play's last pick: the latest `atSeconds`, and of picks at that second the last sent. */
function lastPick<T>(picks: readonly T[], at: (p: T) => number): T | null {
  let last: T | null = null;
  for (const p of picks) if (last === null || at(p) >= at(last)) last = p;
  return last;
}

/** The finish takes in the word rows finished at its own moment whose clue its sentences name. */
function foldFinish(
  log: PlayLog,
  finished: readonly FinishedRow[],
  picks: RenderedPick[],
  words: ReadonlyMap<string, GridWord>,
): LogRow[] {
  const last = lastPick(picks, (p) => p.pick.atSeconds);
  if (last === null) return logRows(log, finished, picks, words);
  const at = last.pick.atSeconds;
  const named = new Set(last.clues.map(key));
  const folded: ClueRef[] = [];
  const kept: FinishedRow[] = [];
  for (const row of finished) {
    const e = log.events[row.event];
    if (e === undefined || e.atSeconds !== at) {
      kept.push(row);
      continue;
    }
    folded.push(...row.clues.filter((c) => named.has(key(c))));
    const rest = row.clues.filter((c) => !named.has(key(c)));
    if (rest.length > 0) kept.push({ event: row.event, clues: rest });
  }
  if (folded.length === 0) return logRows(log, finished, picks, words);
  const cells = [...last.pick.cells];
  for (const c of folded)
    for (const cell of words.get(key(c))?.cells ?? [])
      if (!cells.includes(cell)) cells.push(cell);
  const finish: RenderedPick = { ...last, pick: { ...last.pick, cells } };
  return logRows(
    log,
    kept,
    picks.map((p) => (p === last ? finish : p)),
    words,
  );
}

/** The rows as the web draws and plays them: every pick, said or not, and the fold. */
export function toldRows(
  log: PlayLog,
  finished: readonly FinishedRow[],
  picks: readonly WirePick[],
  words: readonly GridWord[],
  nameOf: (userId: string) => string | null,
): LogRow[] {
  const index = new Map(words.map((w) => [key(w), w]));
  return foldFinish(log, finished, playPicks(picks, nameOf), index);
}

/** The log's rows before the fold: the rows the shared index counts (`rowKeys`). */
export function sharedRows(
  log: PlayLog,
  finished: readonly FinishedRow[],
  picks: readonly WirePick[],
  words: readonly GridWord[],
  nameOf: (userId: string) => string | null,
): LogRow[] {
  const index = new Map(words.map((w) => [key(w), w]));
  return logRows(log, finished, playPicks(picks, nameOf), index);
}

/** The rows as told against the shared index, both ways. */
export interface ToldIndex {
  /** Each displayed row's shared index: the row of the same key. */
  readonly toShared: readonly number[];
  /** Each shared index's displayed row: the row of the same key, or for a word row the finish
   * took in whole, the finish's row, which lights its squares and names it. */
  readonly toTold: readonly number[];
}

/**
 * The mapping between the web's rows (`toldRows`) and the shared rows (`sharedRows`) of one
 * room. The fold only removes word rows, or a clue from one, and never moves or rekeys a row, so
 * every displayed row has its shared row's key and both run in the same order. Pure; matched by
 * key, never by position.
 */
export function toldIndex(
  told: readonly LogRow[],
  shared: readonly LogRow[],
): ToldIndex {
  const sharedAt = new Map(shared.map((row, i) => [rowKey(row), i]));
  const toldAt = new Map(told.map((row, i) => [rowKey(row), i]));
  const picks = told.flatMap((row, i) =>
    row.kind === "pick" ? [{ i, at: row.pick.pick.atSeconds }] : [],
  );
  const finish = lastPick(picks, (p) => p.at)?.i ?? -1;
  return {
    toShared: told.map((row) => sharedAt.get(rowKey(row)) ?? -1),
    toTold: shared.map((row) => toldAt.get(rowKey(row)) ?? finish),
  };
}

/** One sentence of a pick, rendered alone: a caption's headline and deck are its first sentence
 * and the rest. */
export function sentencesOf(
  pick: WirePick,
  nameOf: (userId: string) => string | null,
): RenderedPick[] {
  return pick.sentences.flatMap((s) =>
    renderPicks([{ ...pick, sentences: [s] }], nameOf),
  );
}
