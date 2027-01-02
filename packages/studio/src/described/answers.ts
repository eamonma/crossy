// The squares of an answer in the grid, by its letters.
import { fromFill } from "@crossy/protocol/studio";
import type { StudioDocument } from "@crossy/protocol/studio";

/** Every square of every run of letters that spells it, Across and Down. */
export function answerLetters(
  { rows, cols, squares }: StudioDocument["grid"],
  answer: string,
): readonly number[] {
  const found = new Set<number>();
  const along = (
    lines: number,
    long: number,
    cellAt: (line: number, i: number) => number,
  ): void => {
    for (let line = 0; line < lines; line += 1) {
      let run: number[] = [];
      for (let i = 0; i <= long; i += 1) {
        const cell = i < long ? cellAt(line, i) : -1;
        const square = squares[cell];
        if (square?.kind === "open") {
          run.push(cell);
          continue;
        }
        const letters = run.map((at) => {
          const one = squares[at]!;
          return one.kind === "open" && one.fill !== undefined
            ? fromFill(one.fill)
            : ".";
        });
        if (letters.join("") === answer) for (const at of run) found.add(at);
        run = [];
      }
    }
  };
  along(rows, cols, (row, i) => row * cols + i);
  along(cols, rows, (col, i) => i * cols + col);
  return [...found].sort((a, b) => a - b);
}
