// Why a puzzle was not added: one plain sentence for each code POST /puzzles answers with, and never the
// code or the server's own prose.
import { Copy } from "@crossy/copy/web";

/** The API's caps the refusals name (apps/api/src/puzzles/ingest.ts; no shared constant yet). */
const MAX_REBUS_LENGTH = 10;
const MAX_DIMENSION = 25;

export function rejectionSentence(code: string): string {
  const { error } = Copy.create;
  switch (code) {
    case "VALIDATION":
      return error.invalidPuzzle;
    case "UNKNOWN_FORMAT":
      return error.unknownFormat;
    case "SOLUTION_MISSING":
      return error.solutionMissing;
    case "UNSOLVABLE_CELL":
      return error.unsolvableSquare;
    case "REBUS_TOO_LONG":
      return error.rebusTooLong({ max: MAX_REBUS_LENGTH });
    case "OVERSIZE_GRID":
      return error.oversizeGrid({ size: MAX_DIMENSION });
    case "AMBIGUOUS_SOLUTION":
      return error.ambiguousSolution;
    case "DEGENERATE_GRID":
      return error.degenerateGrid;
    case "DIAGRAMLESS":
      return error.diagramless;
    case "FULL_ACCOUNT_REQUIRED":
      return error.fullAccountRequired;
    case "UNAUTHORIZED":
      return Copy.common.errors.unauthorized;
    default:
      return error.notAdded;
  }
}
