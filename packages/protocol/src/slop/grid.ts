// What a pattern of black squares says by itself: whether it is one, and where its entries are. Nothing
// here has anywhere to put a letter (INV-6).
import type { Mask } from "../puzzle";

/** Whether `mask` is a square pattern of this size with squares in it and nothing else (INV-6). */
export function isPattern(mask: Mask, size: number): boolean {
  return (
    mask.length === size &&
    mask.every((row) => row.length === size && /^[#.]*$/.test(row))
  );
}

export interface PatternEntry {
  /** Its number and direction: "12A". */
  readonly id: string;
  /** Row by row from 0, first letter first. */
  readonly cells: readonly number[];
}

/** Every entry of a pattern in number order, across before down where one number has both. */
export function entriesOf(mask: Mask): PatternEntry[] {
  const cols = mask[0]?.length ?? 0;
  const open = (row: number, col: number): boolean => mask[row]?.[col] === ".";
  const out: PatternEntry[] = [];
  let number = 0;
  for (let row = 0; row < mask.length; row += 1)
    for (let col = 0; col < cols; col += 1) {
      if (!open(row, col)) continue;
      const across = !open(row, col - 1) && open(row, col + 1);
      const down = !open(row - 1, col) && open(row + 1, col);
      if (!across && !down) continue;
      number += 1;
      if (across) {
        const cells: number[] = [];
        for (let c = col; open(row, c); c += 1) cells.push(row * cols + c);
        out.push({ id: `${number}A`, cells });
      }
      if (down) {
        const cells: number[] = [];
        for (let r = row; open(r, col); r += 1) cells.push(r * cols + col);
        out.push({ id: `${number}D`, cells });
      }
    }
  return out;
}
