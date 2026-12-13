// The rows the play tells (ENDGAME-SURFACE.md section 2.1), after iOS's EndgameRows.told: every
// pick one row as the wire sent it, and the finish taking in the words it reports. The opening is
// one row lighting its square (owner ruling 2026-12-13): which keystroke it marks is the pick's
// own, so the web renders what the pick says and splits nothing off it. Reads typed values the
// wire sent, never a pick's kind, and invents no moment. Built on the web's own logRows.
import { logRows } from "./logRows";
import type { GridWord, LogRow } from "./logRows";
import type { PlayLog } from "./playLog";
import { renderPicks } from "./sentences";
import type { RenderedPick } from "./sentences";
import type { ClueRef, FinishedRow, WirePick } from "./wire";

const key = (c: ClueRef) => `${c.number}-${c.direction}`;

/** The finish takes in the word rows finished at its own moment whose clue its sentences name. */
function foldFinish(
  log: PlayLog,
  finished: readonly FinishedRow[],
  picks: RenderedPick[],
  words: ReadonlyMap<string, GridWord>,
): LogRow[] {
  let last: RenderedPick | null = null;
  for (const p of picks)
    if (last === null || p.pick.atSeconds >= last.pick.atSeconds) last = p;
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
  const lastPick = last;
  return logRows(
    log,
    kept,
    picks.map((p) => (p === lastPick ? finish : p)),
    words,
  );
}

export function toldRows(
  log: PlayLog,
  finished: readonly FinishedRow[],
  picks: readonly WirePick[],
  words: readonly GridWord[],
  nameOf: (userId: string) => string | null,
): LogRow[] {
  const index = new Map(words.map((w) => [key(w), w]));
  const rendered = renderPicks(picks, nameOf);
  return foldFinish(log, finished, rendered, index);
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
