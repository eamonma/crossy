// Why Crossy refused the page's crossword, keyed on the API's stable code (PROTOCOL.md section
// 12, apps/api/src/http/errors.ts), worded by the catalog. Servers send codes, clients own
// wording (docs/design/copy-catalog.md §9): the server's prose never reaches the popup or the
// pill. Shared by both, so the two surfaces say the same thing.

import * as Copy from "@crossy/copy/extension";

/** The ingest caps the rejections name (apps/api/src/puzzles/ingest.ts; no shared constant). */
const MAX_REBUS_LENGTH = 10;
const MAX_DIMENSION = 25;

/** One sentence per code `POST /puzzles` can answer with; one fallback for any other. */
export function rejectionSentence(code: string): string {
  const error = Copy.create.error;
  switch (code) {
    case "UNAUTHORIZED":
      return Copy.common.errors.unauthorized;
    case "FULL_ACCOUNT_REQUIRED":
      return Copy.common.errors.fullAccountRequired;
    case "VALIDATION":
      return error.invalidPuzzle;
    case "UNKNOWN_FORMAT":
      return error.unknownFormat;
    case "SOLUTION_MISSING":
      return error.solutionMissing;
    case "DIAGRAMLESS":
      return error.diagramless;
    case "OVERSIZE_GRID":
      return error.oversizeGrid({ size: MAX_DIMENSION });
    case "DEGENERATE_GRID":
      return error.degenerateGrid;
    case "REBUS_TOO_LONG":
      return error.rebusTooLong({ max: MAX_REBUS_LENGTH });
    case "UNSOLVABLE_CELL":
      return error.unsolvableSquare;
    case "AMBIGUOUS_SOLUTION":
      return error.ambiguousSolution;
    default:
      // INTERNAL, a bare HTTP status (HTTP_502), or a code newer than this extension.
      return Copy.common.errors.unknown;
  }
}
