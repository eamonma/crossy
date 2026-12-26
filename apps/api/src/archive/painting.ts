// Who first placed each square of a finished game, and in what order: the `owners` and `sequence` of the
// analysis bundle (analysis.ts) and nothing else of it, for a crew's tiles (PROTOCOL.md section 12d,
// "Puzzles laid out"). It reads one game's whole log, so its caller keeps the answer.
//
// INV-6: the log holds letters and the inputs the solution, and both are dropped here. The result is
// squares and user ids.
import { collapseIdle, solveSequence, solveTrace } from "@crossy/engine";
import type { Db } from "../db/client";
import { playLogInputs } from "./play-log-inputs";

export async function firstPlaced(
  db: Db,
  gameId: string,
): Promise<readonly { readonly cell: number; readonly userId: string }[]> {
  const inputs = await playLogInputs(db, gameId);
  if (inputs === null) return [];
  const trace = solveTrace(collapseIdle(inputs.events), inputs.solution);
  const owner = new Map(trace.map((e) => [e.cell, e.userId]));
  return solveSequence(trace).map(({ cell }) => ({
    cell,
    userId: owner.get(cell)!,
  }));
}
