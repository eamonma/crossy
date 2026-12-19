// The quiet mark a reduced-motion replay draws instead of stickers (PROTOCOL.md section 9 render
// guidance; D34): each log row wears the reactions made while the play stood on it. A reaction
// belongs to the last row at or before its time on the solve clock, the first row when it came
// before every row, and the end row when it is the curtain call. Pure.
import type { WireReaction } from "./wire";

/** What a row's mark says: its most-sent emoji (three at most) and how many stickers in all. */
export interface RowMark {
  readonly emojis: readonly string[];
  readonly count: number;
}

const MARK_EMOJIS = 3;

export function reactionMarks(
  rows: readonly { readonly kind: string; readonly t: number }[],
  reactions: readonly WireReaction[],
  keystrokes: number,
): Map<number, RowMark> {
  const tallies = new Map<number, Map<string, number>>();
  const end = rows.length - 1;
  for (const r of reactions) {
    let row: number;
    if (keystrokes > 0 && r.afterEvent >= keystrokes - 1) row = end;
    else {
      row = 0;
      for (let i = 0; i < end; i++)
        if ((rows[i] as { t: number }).t <= r.atSeconds) row = i;
    }
    if (row < 0) continue;
    const tally = tallies.get(row) ?? new Map<string, number>();
    tally.set(r.emoji, (tally.get(r.emoji) ?? 0) + r.count);
    tallies.set(row, tally);
  }
  const marks = new Map<number, RowMark>();
  for (const [row, tally] of tallies) {
    // Most stickers first; a tie keeps the order first sent (Map keeps insertion order).
    const ordered = [...tally].sort((a, b) => b[1] - a[1]);
    marks.set(row, {
      emojis: ordered.slice(0, MARK_EMOJIS).map(([emoji]) => emoji),
      count: ordered.reduce((n, [, c]) => n + c, 0),
    });
  }
  return marks;
}
