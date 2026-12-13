// Story's pager: "‹ 6 Down ›" moves to the real next word, in the order the room's clue list reads
// (Across by number, then Down by number), round the ends. Pure.
import type { GridWord } from "./logRows";
import type { ClueRef } from "./wire";

export function pagerOrder(words: readonly GridWord[]): GridWord[] {
  const side = (d: string) => (d === "across" ? 0 : 1);
  return [...words].sort(
    (a, b) => side(a.direction) - side(b.direction) || a.number - b.number,
  );
}

export function pageFrom(
  order: readonly GridWord[],
  from: ClueRef,
  delta: number,
): GridWord | null {
  const n = order.length;
  if (n === 0) return null;
  const i = order.findIndex(
    (w) => w.number === from.number && w.direction === from.direction,
  );
  return order[((((i < 0 ? 0 : i) + delta) % n) + n) % n] ?? null;
}
