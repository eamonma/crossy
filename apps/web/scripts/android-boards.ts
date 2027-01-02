// The lab's dressed puzzles (src/demo/boardsFixture.ts) as the server would tell them, one file each, for the Android
// app's tests and its debug builds: the app holds no look and cuts no strip. Run again after a look changes:
//
//   pnpm --filter @crossy/web android-boards
import { writeFileSync } from "node:fs";
import { GRIDS, dressed } from "../src/demo/boardsFixture";
import type { Look, Solved } from "../src/demo/boardsFixture";

const SAMPLES: Readonly<Record<string, readonly [Look, Solved]>> = {
  current: ["current", GRIDS[15]],
  "window-box": ["windowBox", GRIDS[15]],
  lanterns: ["lanterns", GRIDS[15]],
  quilt: ["quilt", GRIDS[15]],
  "window-box-21": ["windowBox", GRIDS[21]],
  "window-box-25": ["windowBox", GRIDS[25]],
};

/** Each word by where it starts, numbered as every crossword is. */
function cluesOf({ cols, rows, blocks, across, down }: Solved) {
  const isOpen = (row: number, col: number): boolean =>
    row >= 0 &&
    row < rows &&
    col >= 0 &&
    col < cols &&
    !blocks.has(row * cols + col);
  const clues = { across: [] as object[], down: [] as object[] };
  let number = 0;
  for (let row = 0; row < rows; row++)
    for (let col = 0; col < cols; col++) {
      if (!isOpen(row, col)) continue;
      const wordFrom = (by: readonly [number, number]): number[] => {
        const cells: number[] = [];
        for (let i = 0; isOpen(row + i * by[0], col + i * by[1]); i++)
          cells.push((row + i * by[0]) * cols + col + i * by[1]);
        const isStart = !isOpen(row - by[0], col - by[1]);
        return isStart && cells.length > 1 ? cells : [];
      };
      const words = { across: wordFrom([0, 1]), down: wordFrom([1, 0]) };
      if (words.across.length + words.down.length === 0) continue;
      number++;
      const texts = { across, down };
      for (const way of ["across", "down"] as const)
        if (words[way].length > 0)
          clues[way].push({
            number,
            text: texts[way][number] ?? `Word ${number}`,
            cellIndices: words[way],
          });
    }
  return clues;
}

for (const [name, [look, grid]] of Object.entries(SAMPLES)) {
  const { art, ending } = dressed(look, grid);
  const puzzle = {
    rows: grid.rows,
    cols: grid.cols,
    blocks: [...grid.blocks],
    circles: [],
    clues: cluesOf(grid),
    art,
  };
  writeFileSync(
    new URL(`../../android/fixtures/boards/${name}.json`, import.meta.url),
    `${JSON.stringify({ puzzle, letters: grid.letters.join(""), ending })}\n`,
  );
}
