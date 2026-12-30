// Why a puzzle was not added: one plain sentence for each code POST /puzzles answers with, and never the
// code or the server's own prose. A file has sentences of its own where what is wrong is the file.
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

/** The same for a file. `facts` is the refusal's body, which may say more than its code. */
export function fileRejection(
  code: string,
  facts: Readonly<Record<string, unknown>> = {},
): string {
  const { file } = Copy.create;
  const { clues, kind } = facts;
  switch (code) {
    case "VALIDATION":
    case "UNKNOWN_FORMAT":
      return file.notAPuzzle;
    case "FILE_TOO_BIG":
      return file.tooBig;
    case "FILE_DAMAGED":
      return typeof clues === "number" && clues > 0
        ? file.cutShort({ count: clues })
        : file.damaged;
    case "PUZZLE_LOCKED":
      return file.locked;
    case "SOLUTION_MISSING":
      return file.noAnswers;
    case "NOT_A_CROSSWORD":
      return file.otherKind({ kind: typeof kind === "string" ? kind : "" });
    case "BARRED_GRID":
      return file.barred;
    case "CLUES_MISMATCH":
      return file.clues;
    default:
      return rejectionSentence(code);
  }
}

/** The same for pasted text, which may be a file's: what only a file can have wrong is said as a file's. */
export function textRejection(
  code: string,
  facts: Readonly<Record<string, unknown>> = {},
): string {
  const said = rejectionSentence(code);
  return said === Copy.create.error.notAdded
    ? fileRejection(code, facts)
    : said;
}
