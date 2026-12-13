// The rows iOS plays (ENDGAME-SURFACE.md section 2.1), a port of EndgameRows.told: the opening in
// two rows, and the finish taking in the words it reports. Both read typed values the wire sent,
// never a pick's kind, and invent no moment. Built on the web's own logRows.
import { logRows } from "./logRows";
import type { GridWord, LogRow } from "./logRows";
import type { PlayLog } from "./playLog";
import { renderPicks } from "./sentences";
import type { RenderedPick } from "./sentences";
import type { ClueRef, FinishedRow, WirePick } from "./wire";

const key = (c: ClueRef) => `${c.number}-${c.direction}`;

function seconds(value: unknown): number | null {
  if (typeof value !== "object" || value === null) return null;
  const t = (value as Record<string, unknown>)["time"];
  return typeof t === "number" && Number.isFinite(t) ? t : null;
}

function clueOf(value: unknown): ClueRef | null {
  if (typeof value !== "object" || value === null) return null;
  const c = (value as Record<string, unknown>)["clue"];
  if (typeof c !== "object" || c === null) return null;
  const { number, direction } = c as Record<string, unknown>;
  if (typeof number !== "number") return null;
  if (direction !== "across" && direction !== "down") return null;
  return { number, direction };
}

/** How the opening is told: the picks as sent in, the picks to tell out. The choice is made at
 * seams.ts. */
export type OpeningRule = (
  picks: readonly WirePick[],
  words: readonly GridWord[],
) => WirePick[];

/** The opening in two rows: a later sentence carrying a `time` at or after the pick's moment and
 * a `clue` splits the pick there; the rest become a row at that time lighting that clue. */
export function splitOpening(
  picks: readonly WirePick[],
  words: readonly GridWord[],
): WirePick[] {
  const index = new Map(words.map((w) => [key(w), w]));
  const out: WirePick[] = [];
  for (const pick of picks) {
    let cut = -1;
    for (let i = 1; i < pick.sentences.length; i++) {
      const s = pick.sentences[i]!;
      const t = seconds(s.args["time"]);
      const c = clueOf(s.args["clue"]);
      if (
        t !== null &&
        t >= pick.atSeconds &&
        c !== null &&
        index.has(key(c))
      ) {
        cut = i;
        break;
      }
    }
    if (cut < 0) {
      out.push(pick);
      continue;
    }
    const s = pick.sentences[cut]!;
    const at = seconds(s.args["time"]) as number;
    const lit = index.get(key(clueOf(s.args["clue"]) as ClueRef)) as GridWord;
    out.push({ ...pick, sentences: pick.sentences.slice(0, cut) });
    out.push({
      ...pick,
      atSeconds: at,
      playFromSeconds: at,
      cells: [...lit.cells],
      sentences: pick.sentences.slice(cut),
    });
  }
  return out;
}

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
  opening: OpeningRule,
): LogRow[] {
  const index = new Map(words.map((w) => [key(w), w]));
  const rendered = renderPicks(opening(picks, words), nameOf);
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
