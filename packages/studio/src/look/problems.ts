// What of a look would be refused where it is published, or would not be seen, said before anybody asks. Each is about
// one thing on one board.
import { LIMITS, overLimits } from "@crossy/boards";
import type { StudioDocument } from "@crossy/protocol/studio";
import { flatOf, litOf } from "./flat";
import { BOARD, keyOf } from "./keys";
import { lengthOf } from "./times";
import { spell } from "./spell";
import { stripOf } from "./strip";

/** As `check` has them (../check.ts). */
export interface LookProblem {
  readonly code: "LOOK_LINE_NOT_IN_GRID" | "LOOK_TOO_LONG" | "LOOK_TOO_MUCH";
  readonly letters?: readonly string[];
  readonly data?: Readonly<Record<string, string | number>>;
}

export function checkLook({
  look,
  grid,
}: StudioDocument): readonly LookProblem[] {
  if (look === undefined) return [];
  const problems: LookProblem[] = [];
  // Until every square has a letter, a line that cannot be read yet is no news.
  const isFilled = grid.squares.every(
    (square) => square.kind !== "open" || square.fill !== undefined,
  );
  if (isFilled)
    for (const [k, board] of look.boards.entries()) {
      const line =
        board.own?.[keyOf(BOARD, "lit")] !== undefined
          ? litOf(flatOf(look, k))?.line
          : undefined;
      if (line === undefined) continue;
      const { missing } = spell(line, grid);
      if (missing.length > 0)
        problems.push({
          code: "LOOK_LINE_NOT_IN_GRID",
          letters: missing,
          data: { board: board.id, line },
        });
    }
  const ms = lengthOf(look, grid);
  if (ms > LIMITS.ms)
    problems.push({
      code: "LOOK_TOO_LONG",
      data: { seconds: Math.ceil(ms / 100) / 10, max: LIMITS.ms / 1000 },
    });
  if (overLimits(stripOf(look, grid)).some((limit) => limit !== "ms"))
    problems.push({ code: "LOOK_TOO_MUCH" });
  return problems;
}
