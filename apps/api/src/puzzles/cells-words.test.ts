/**
 * `cells-words` translator unit vectors (PROTOCOL.md section 12; DESIGN.md section 7, D21).
 * `translateCellsWords` is pure, so these run with no infrastructure. They pin the flat-cells
 * document -> ServerPuzzle translation: height from the cell count, grid-derived numbering
 * matched cell-for-cell against the document's words, plain-text clues that survive the shared
 * markup seam literally, and the shared domain checks.
 *
 * Every fixture is SYNTHETIC (DESIGN.md section 7 firm rule): invented grids and clue text.
 *
 * Test names cite the invariant they defend so coverage is greppable.
 */
import { describe, expect, it } from "vitest";
import { toClientPuzzle } from "@crossy/protocol";
import { translateCellsWords } from "./cells-words";
import { puzzleDigest } from "./digest";
import { dispatchIngest } from "./dispatch";
import type { IngestErrorCode } from "./ingest";

type Json = Record<string, unknown>;
interface Doc extends Json {
  cells: Json[];
  words: Json[];
}

const LOCKED = { type: "locked" };

/**
 * A synthetic 3x3 with a center block, CAT / U#A / DOG. The cell numbers are sabotaged
 * (numbering must be grid-derived) and the words are out of order.
 */
function doc(patch: Json = {}): Doc {
  return {
    title: "Synthetic Daily",
    description: "",
    creator: "Synthia Synthetic",
    copyright: "Synthetic",
    puzzleId: "synthetic-1",
    width: 3,
    cells: [
      { answer: "C", number: "99" },
      { answer: "A" },
      { answer: "T", number: "99" },
      { answer: "U" },
      { ...LOCKED },
      { answer: "A" },
      { answer: "D", number: "99" },
      { answer: "O" },
      { answer: "G" },
    ],
    words: [
      { clue: "Label", direction: "down", indexes: [2, 5, 8] },
      { clue: "Canine", direction: "across", indexes: [6, 7, 8] },
      { clue: "Feline", direction: "across", indexes: [0, 1, 2] },
      { clue: "Chewed morsel", direction: "down", indexes: [0, 3, 6] },
    ],
    ...patch,
  };
}

/** A fresh doc with one cell replaced. */
function withCell(index: number, cell: unknown): Doc {
  const d = doc();
  (d.cells as unknown[])[index] = cell;
  return d;
}

/** A fresh doc with 1-Across ("Feline", cells 0-2) patched. */
function withWord(patch: Json): Doc {
  const d = doc();
  d.words[2] = { ...d.words[2], ...patch };
  return d;
}

/** A block-free grid of the given size, every cell "A", with one word per row and column. */
function openGrid(rows: number, cols: number): Doc {
  const row = [...Array(rows).keys()];
  const col = [...Array(cols).keys()];
  return doc({
    width: cols,
    cells: row.flatMap(() => col.map(() => ({ answer: "A" }))),
    words: [
      ...row.map((r) => ({
        clue: `Row ${r}`,
        direction: "across",
        indexes: col.map((c) => r * cols + c),
      })),
      ...col.map((c) => ({
        clue: `Column ${c}`,
        direction: "down",
        indexes: row.map((r) => r * cols + c),
      })),
    ],
  });
}

function accept(body: unknown) {
  const r = translateCellsWords(body);
  if (!r.ok) throw new Error(`expected accept, got ${r.code}: ${r.message}`);
  return r;
}

/** Assert exactly this rejection code; return the message for content checks. */
function expectReject(body: unknown, code: IngestErrorCode): string {
  const r = translateCellsWords(body);
  expect(r.ok ? "ACCEPTED" : r.code).toBe(code);
  return r.ok ? "" : r.message;
}

/** The text 1-Across ends up with when the document's clue is `clue`. */
function translatedClue(clue: string) {
  return accept(withWord({ clue })).puzzle.clues.across[0];
}

describe("cells-words translator: happy path (PROTOCOL.md section 12)", () => {
  it("translates the grid, numbering from geometry and never from the document", () => {
    const r = accept(doc());
    expect(r.puzzle).toEqual({
      rows: 3,
      cols: 3,
      blocks: [4],
      circles: [],
      clues: {
        across: [
          { number: 1, text: "Feline", cellIndices: [0, 1, 2] },
          { number: 3, text: "Canine", cellIndices: [6, 7, 8] },
        ],
        down: [
          { number: 1, text: "Chewed morsel", cellIndices: [0, 3, 6] },
          { number: 2, text: "Label", cellIndices: [2, 5, 8] },
        ],
      },
      solution: ["C", "A", "T", "U", null, "A", "D", "O", "G"],
    });
    expect(r.features).toEqual({
      rebus: false,
      circles: false,
      shadedCircles: false,
    });
  });

  it("is registered as cells-words", () => {
    const r = dispatchIngest({ format: "cells-words", document: doc() });
    expect(r.ok && r.format).toBe("cells-words");
  });

  it("accepts a non-square grid, reading the height from the cell count", () => {
    const wide = accept(openGrid(15, 16)).puzzle;
    expect([wide.rows, wide.cols]).toEqual([15, 16]);
    expect(wide.clues.across[1]?.cellIndices[0]).toBe(16);
    const tall = accept(openGrid(16, 15)).puzzle;
    expect([tall.rows, tall.cols]).toEqual([16, 15]);
  });

  it("reads circle: true as a circle, and nothing else as one", () => {
    const d = doc();
    d.cells[0] = { answer: "C", number: "1", circle: true };
    d.cells[5] = { answer: "A", circle: true };
    d.cells[7] = { answer: "O", circle: false };
    const r = accept(d);
    expect(r.puzzle.circles).toEqual([0, 5]);
    expect(r.features.circles).toBe(true);
  });

  it("titles the puzzle from a non-blank description, else the title", () => {
    expect(accept(doc({ description: "A THEME" })).title).toBe("A THEME");
    for (const description of ["", "  ", null, undefined, 7]) {
      expect(accept(doc({ description })).title).toBe("Synthetic Daily");
    }
    expect(accept(doc({ title: "" })).title).toBeNull();
  });

  it("takes the author from creator, and malformed metadata never rejects", () => {
    expect(accept(doc({ creator: "Ada & Bo / Ed. Cy " })).author).toBe(
      "Ada & Bo / Ed. Cy",
    );
    expect(accept(doc({ creator: 7 })).author).toBeNull();
  });

  it("accepts a multi-letter answer as a rebus under the shared cap", () => {
    const r = accept(withCell(0, { answer: "CAB" }));
    expect(r.puzzle.solution[0]).toBe("CAB");
    expect(r.features.rebus).toBe(true);
  });

  it("ASCII-uppercases answers (INV-1)", () => {
    expect(accept(withCell(0, { answer: "c" })).puzzle.solution[0]).toBe("C");
    expectReject(withCell(0, { answer: "\u00e9" }), "UNSOLVABLE_CELL");
  });

  it("projects to a client view with no answers in it (INV-6)", () => {
    const { puzzle } = accept(withCell(0, { answer: "MARKERWORD" }));
    const view = toClientPuzzle(puzzle);
    expect(view).not.toHaveProperty("solution");
    expect(JSON.stringify(view)).not.toMatch(/MARKERWORD|answer/);
  });
});

describe("cells-words translator: clues are plain text", () => {
  it("accepts an empty clue and keeps it empty, digest included", () => {
    expect(translatedClue("")).toEqual({
      number: 1,
      text: "",
      cellIndices: [0, 1, 2],
    });
    const { puzzle } = accept(withWord({ clue: "" }));
    expect(puzzleDigest(puzzle)).toMatch(/^[0-9a-f]{64}$/);
    expect(puzzleDigest(puzzle)).not.toBe(puzzleDigest(accept(doc()).puzzle));
  });

  it.each([
    "Salt & pepper",
    "3 < 4",
    "If a<b and c>d, then this",
    "The <br> tag, e.g.",
    "<i>Not italic</i>",
    "&amp; in source",
    "AT&T; or not",
  ])("keeps %j literally, with no styling", (text) => {
    expect(translatedClue(text)).toEqual({
      number: 1,
      text,
      cellIndices: [0, 1, 2],
    });
  });
});

describe("cells-words translator: malformed documents reject as VALIDATION", () => {
  it("rejects a non-object document", () => {
    for (const body of ["{}", 42, null, []]) expectReject(body, "VALIDATION");
  });

  it("rejects a width that is not a positive integer", () => {
    for (const width of [undefined, null, 0, -3, 1.5, "3"]) {
      expectReject(doc({ width }), "VALIDATION");
    }
  });

  it("rejects cells that are not whole rows of the width", () => {
    expectReject(doc({ cells: undefined }), "VALIDATION");
    expectReject(doc({ cells: {} }), "VALIDATION");
    expectReject(doc({ cells: [] }), "VALIDATION");
    expectReject(doc({ cells: doc().cells.slice(1) }), "VALIDATION");
  });

  it("rejects a cell that is not an object", () => {
    for (const cell of [null, "locked", 0, []]) {
      expectReject(withCell(4, cell), "VALIDATION");
    }
  });

  it("rejects any cell type other than locked, never guessing at a barred or diagramless grid", () => {
    for (const type of ["bar", "Locked", "", null, 1]) {
      expectReject(withCell(0, { type, answer: "C" }), "VALIDATION");
    }
  });

  it("rejects a missing or non-string clue", () => {
    for (const clue of [undefined, null, 7, ["Feline"]]) {
      expectReject(withWord({ clue }), "VALIDATION");
    }
  });

  it("rejects a malformed word: direction, indexes, or the entry itself", () => {
    for (const direction of [undefined, "Across", "diagonal"]) {
      expectReject(withWord({ direction }), "VALIDATION");
    }
    for (const indexes of [undefined, [], "0,1,2", [0, 1, 9], [-1, 0, 1]]) {
      expectReject(withWord({ indexes }), "VALIDATION");
    }
    expectReject(doc({ words: undefined }), "VALIDATION");
    expectReject(doc({ words: [null] }), "VALIDATION");
  });

  it("rejects words that do not match the grid's runs one to one, cell for cell", () => {
    expectReject(withWord({ indexes: [0, 1] }), "VALIDATION"); // too short
    expectReject(withWord({ indexes: [0, 2, 1] }), "VALIDATION"); // out of order
    expectReject(withWord({ indexes: [1, 2] }), "VALIDATION"); // not a run start
    expectReject(withWord({ indexes: [3] }), "VALIDATION"); // one cell is no word
    expectReject(doc({ words: doc().words.slice(1) }), "VALIDATION"); // unclued run
    expectReject(
      doc({
        words: [
          ...doc().words,
          { clue: "Extra", direction: "across", indexes: [3] },
        ],
      }),
      "VALIDATION",
    );
  });
});

describe("cells-words translator: named rejections (PROTOCOL.md section 12)", () => {
  it("rejects a grid past 25 in either dimension as OVERSIZE_GRID, before reading a cell", () => {
    // The cells are junk: reaching them would be VALIDATION.
    expectReject(
      doc({ width: 26, cells: Array(26).fill(null) }),
      "OVERSIZE_GRID",
    );
    expectReject(
      doc({ width: 3, cells: Array(78).fill(null) }),
      "OVERSIZE_GRID",
    );
    expect(accept(openGrid(25, 25)).puzzle.rows).toBe(25);
  });

  it("rejects a cell with a missing, null, empty or non-string answer as SOLUTION_MISSING (D11)", () => {
    for (const cell of [
      {},
      { number: "1" },
      { answer: null },
      { answer: "" },
      { answer: 7 },
    ]) {
      expectReject(withCell(0, cell), "SOLUTION_MISSING");
    }
  });

  it("rejects an all-locked grid as DEGENERATE_GRID", () => {
    expectReject(
      doc({ cells: Array(9).fill(LOCKED), words: [] }),
      "DEGENERATE_GRID",
    );
  });

  it("rejects an over-cap answer as REBUS_TOO_LONG and a symbol as UNSOLVABLE_CELL (D12)", () => {
    expectReject(withCell(0, { answer: "ABCDEFGHIJK" }), "REBUS_TOO_LONG");
    expectReject(withCell(0, { answer: "/" }), "UNSOLVABLE_CELL");
  });

  it("rejects two words for one slot as AMBIGUOUS_SOLUTION", () => {
    expectReject(
      doc({
        words: [
          ...doc().words,
          { clue: "Also feline", direction: "across", indexes: [0, 1, 2] },
        ],
      }),
      "AMBIGUOUS_SOLUTION",
    );
  });

  it("never echoes document content in a rejection message (INV-6)", () => {
    const planted = () => {
      const d = withCell(0, { answer: "MARKERWORD" });
      d.words[2]!["clue"] = "MARKERWORD";
      return d;
    };
    const missing = planted();
    missing.cells[1] = {};
    const typed = planted();
    typed.cells[1] = { type: "MARKERWORD" };
    const long = planted();
    long.cells[0] = { answer: "MARKERWORDX" };
    const unmatched = planted();
    unmatched.words.pop();
    const twice = planted();
    twice.words.push(twice.words[2]!);
    for (const [d, code] of [
      [missing, "SOLUTION_MISSING"],
      [typed, "VALIDATION"],
      [long, "REBUS_TOO_LONG"],
      [unmatched, "VALIDATION"],
      [twice, "AMBIGUOUS_SOLUTION"],
    ] as const) {
      expect(expectReject(d, code)).not.toContain("MARKERWORD");
    }
  });
});
