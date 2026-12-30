// `cells-words` translator (PROTOCOL.md section 12; DESIGN.md section 7, D21). One document
// holding a flat cell list and a word list in; either an accepted internal `ServerPuzzle` or
// exactly one named rejection with a stable code. Same contract as the other translators: a
// fixed documented check order, and rejection messages never echo solution or document content
// (INV-6 discipline).
//
// The document shape, confirmed against real documents (test fixtures are synthetic, never real
// puzzle content, DESIGN.md section 7):
//   {title, description, creator, copyright, puzzleId, width, cells: [...], words: [...]}
// `cells` is row-major. There is no height: it is `cells.length / width`. A black square is
// `{type: "locked"}`; any other cell is `{answer, number?, circle?: true}` with no `type`.
// `words` entries are {clue, direction: "across"|"down", indexes: [cell indices]}, one per slot,
// with no number. A cell's `number` is unread: numbering is grid-derived (deriveWordRuns), then
// each word is matched cell-for-cell to a derived run.
//
// Nothing in the format is known to mark a barred or diagramless grid, so a `type` other than
// "locked" is rejected rather than guessed at.
//
// Clues are PLAIN TEXT carrying raw `&` and `<`, where the shared markup seam (clue-runs.ts)
// expects HTML: handed over raw, `a<b and c>d` would lose the span it reads as a <b> tag. So
// clues are escaped on the way in and the seam's own decode restores them literally. An empty
// clue is accepted and stays empty: real puzzles leave a slot unclued.
//
// UNVERIFIED: a multi-letter `answer` is read as a rebus under the shared cap, but no real
// document with a rebus has been seen, so how the format spells one is an assumption.
import type { ServerPuzzle } from "@crossy/protocol";
import { Answers } from "./answers";
import {
  buildRunClue,
  checkDimensions,
  checkSolutionGrid,
  deriveWordRuns,
  isObject,
  isPositiveInt,
  readMetadata,
  reject,
} from "./ingest";
import type { IngestResult, PuzzleFeatures, RunClue } from "./ingest";
import { NOTHING_PRINTED } from "./printed";

/** The one `type` value a cell may carry: a black square. */
const BLACK_CELL_TYPE = "locked";

/** One structurally validated word: its slot cells and its raw plain-text clue. */
interface Word {
  readonly clue: string;
  readonly direction: "across" | "down";
  readonly indexes: readonly number[];
}

/** Read one raw word into its validated shape, or null when malformed. Structure only. */
function readWord(raw: unknown, cellCount: number): Word | null {
  if (!isObject(raw)) return null;
  const { clue, direction, indexes } = raw;
  if (typeof clue !== "string") return null;
  if (direction !== "across" && direction !== "down") return null;
  if (!Array.isArray(indexes) || indexes.length === 0) return null;
  const inGrid = (i: unknown): i is number =>
    typeof i === "number" && Number.isInteger(i) && i >= 0 && i < cellCount;
  if (!indexes.every(inGrid)) return null;
  return { clue, direction, indexes };
}

/** Spell plain text as HTML, so the shared markup seam decodes it back to itself. */
function escapeMarkup(plain: string): string {
  return plain.replaceAll("&", "&amp;").replaceAll("<", "&lt;");
}

/**
 * Translate one `cells-words` document into an internal `ServerPuzzle`, or reject it with a
 * single named code. The check order is fixed so the same bad document always yields the same
 * code:
 *
 *  1. VALIDATION          document is a JSON object
 *  2. VALIDATION          `width` is a positive integer
 *  3. VALIDATION          `cells` is a non-empty array of whole rows (a multiple of `width`)
 *  4. OVERSIZE_GRID       width or height exceeds 25 (shared cap; bounds later per-cell work)
 *  5. VALIDATION          every cell is an object whose `type`, when present, is "locked"
 *  6. VALIDATION          `words` is an array of well-formed words (a string clue, which may be
 *                         empty; a direction; in-grid indexes)
 *  7. SOLUTION_MISSING    a playable cell's `answer` is absent, null, non-string, or empty
 *  8. DEGENERATE_GRID     zero playable cells (shared check)
 *  9. REBUS_TOO_LONG      shared check
 * 10. UNSOLVABLE_CELL     a cell outside A-Z0-9 after ASCII-uppercasing (shared check, D12)
 * 11. AMBIGUOUS_SOLUTION  two words claim one slot (same direction and start cell)
 * 12. VALIDATION          the words do not match the grid-derived runs cell-for-cell; else ACCEPT
 *
 * Structure is checked before semantics and each per-cell rule scans the whole grid before the
 * next code, so the code chosen never depends on cell or word order.
 */
export function translateCellsWords(body: unknown): IngestResult {
  // 1.
  if (!isObject(body)) {
    return reject("VALIDATION", "puzzle must be a JSON object");
  }

  // 2.
  const cols = body["width"];
  if (!isPositiveInt(cols)) {
    return reject("VALIDATION", "width must be a positive integer");
  }

  // 3.
  const rawCells = body["cells"];
  if (
    !Array.isArray(rawCells) ||
    rawCells.length === 0 ||
    rawCells.length % cols !== 0
  ) {
    return reject(
      "VALIDATION",
      "cells must be a non-empty array of whole rows of the declared width",
    );
  }
  const rows = rawCells.length / cols;

  // 4.
  const oversize = checkDimensions(rows, cols);
  if (oversize !== null) return oversize;

  // 5. A black square is null from here on.
  const cells: (Record<string, unknown> | null)[] = [];
  for (const raw of rawCells as unknown[]) {
    if (!isObject(raw)) {
      return reject("VALIDATION", "every cell must be an object");
    }
    if ("type" in raw && raw["type"] !== BLACK_CELL_TYPE) {
      return reject("VALIDATION", "a cell has a type that is not supported");
    }
    cells.push("type" in raw ? null : raw);
  }

  // 6.
  const rawWords = body["words"];
  if (!Array.isArray(rawWords)) {
    return reject("VALIDATION", "words must be an array");
  }
  const words: Word[] = [];
  for (const [i, raw] of rawWords.entries()) {
    const word = readWord(raw, cells.length);
    if (word === null) {
      return reject("VALIDATION", `word at index ${i} is not well-formed`);
    }
    words.push(word);
  }

  // 7. v1 requires solutions at ingest (D11). Blocks, circles, and the normalized
  //    (ASCII-uppercased, INV-1) solution grid materialize in the same scan.
  const blocks: number[] = [];
  const circles: number[] = [];
  const answers = new Answers();
  for (const [i, cell] of cells.entries()) {
    if (cell === null) {
      blocks.push(i);
      answers.block();
      continue;
    }
    const answer = cell["answer"];
    if (typeof answer !== "string" || answer === "") {
      return reject("SOLUTION_MISSING", "a playable cell carries no answer");
    }
    answers.square([answer]);
    if (cell["circle"] === true) circles.push(i);
  }
  const { solution } = answers;

  // 8, 9, 10. The shared per-cell domain checks (degenerate, rebus cap, enterability).
  const domain = checkSolutionGrid(solution);
  if (domain !== null) return domain;

  // 11.
  const bySlot = new Map<string, Word>();
  for (const word of words) {
    const key = `${word.direction}:${word.indexes[0]}`;
    if (bySlot.has(key)) {
      return reject(
        "AMBIGUOUS_SOLUTION",
        "a direction lists more than one word for a single slot",
      );
    }
    bySlot.set(key, word);
  }

  // 12. Slots are unique by now, so equal counts plus a match for every run is one to one.
  const runs = deriveWordRuns(rows, cols, (i) => solution[i] === null);
  const clues: { across: RunClue[]; down: RunClue[] } = {
    across: [],
    down: [],
  };
  let matches = runs.across.length + runs.down.length === words.length;
  for (const direction of ["across", "down"] as const) {
    for (const run of runs[direction]) {
      const word = bySlot.get(`${direction}:${run.cells[0]}`);
      if (
        word === undefined ||
        word.indexes.length !== run.cells.length ||
        !run.cells.every((cell, k) => word.indexes[k] === cell)
      ) {
        matches = false;
        continue;
      }
      clues[direction].push(
        buildRunClue(run.number, escapeMarkup(word.clue), run.cells),
      );
    }
  }
  if (!matches) {
    return reject("VALIDATION", "the words do not match the grid's word runs");
  }

  const puzzle: ServerPuzzle = {
    rows,
    cols,
    blocks,
    circles,
    clues,
    solution,
    ...answers.either,
  };

  const features: PuzzleFeatures = {
    rebus: solution.some((s) => s !== null && s.length > 1),
    circles: circles.length > 0,
    shadedCircles: false,
  };

  // Display metadata, parsed last: never affects acceptance or the chosen code. A themed puzzle
  // carries its name in `description`; `title` is only the generic name of the day's puzzle.
  const title =
    readMetadata(body["description"]) ?? readMetadata(body["title"]);
  const author = readMetadata(body["creator"]);

  // It has no date, number or editor. Its `copyright` is whose the rights are, which need not be who
  // published it, and its `puzzleId` is the site's own.
  return {
    ok: true,
    puzzle,
    features,
    title,
    author,
    printed: NOTHING_PRINTED,
  };
}
