// Puzzles that end with a show, for the lab behind `?demo=boards` (BoardsLab.tsx) and the browser tests. Slop wrote
// each and staged how it ends, alone. `packages/stage` has read them, and they are kept as a server would keep them.
// Nothing that people solve on reads this.
import type { Solved } from "./boardsFixture";
import kept from "./shows.json" with { type: "json" };

export interface Staged {
  readonly title: string;
  readonly grid: Solved;
  /** As it comes in the answer. */
  readonly show: unknown;
}
export type ShowName = keyof typeof kept;
export const SHOWS = Object.fromEntries(
  Object.entries(kept).map(([name, { title, rows, across, down, show }]) => {
    const letters = [...rows.join("")];
    const grid: Solved = {
      cols: rows[0]!.length,
      rows: rows.length,
      blocks: new Set(letters.flatMap((one, i) => (one === "#" ? [i] : []))),
      letters,
      across,
      down,
    };
    return [name, { title, grid, show }];
  }),
) as Readonly<Record<ShowName, Staged>>;
