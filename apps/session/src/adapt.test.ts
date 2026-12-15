// The adapter ring carries the pencil bit across the wire/engine seam (PROTOCOL.md §4, §5, §6;
// D33): a pencil placeLetter reaches the engine as pencil, a pencil cellSet reaches the wire with
// `pencil: true`, and a pencilled board cell reaches the snapshot with `p: true`. Ink omits every
// flag, so a board with no pencil keeps its one shape.

import type { BoardState, CellSet } from "@crossy/engine";
import { describe, expect, it } from "vitest";
import { boardCells, cellSetToWire, toEngineCommand } from "./adapt";

const AT = "2026-12-15T00:00:00.000Z";

describe("toEngineCommand carries pencil (PROTOCOL.md §5; D33)", () => {
  it("passes pencil: true through to the engine placeLetter", () => {
    expect(
      toEngineCommand(
        {
          type: "placeLetter",
          commandId: "c1",
          cell: 0,
          value: "a",
          pencil: true,
        },
        "u1",
        AT,
      ),
    ).toEqual({
      type: "placeLetter",
      commandId: "c1",
      cell: 0,
      value: "a",
      pencil: true,
      by: "u1",
      at: AT,
    });
  });

  it("gives an ink placeLetter no pencil key", () => {
    const command = toEngineCommand(
      { type: "placeLetter", commandId: "c1", cell: 0, value: "a" },
      "u1",
      AT,
    );
    expect(command).not.toHaveProperty("pencil");
  });
});

describe("cellSetToWire carries pencil (PROTOCOL.md §6; D33)", () => {
  const base: CellSet = {
    type: "cellSet",
    seq: 1,
    cell: 0,
    value: "A",
    by: "u1",
    commandId: "c1",
    at: AT,
  };

  it("puts pencil: true on the frame for a pencil write", () => {
    expect(cellSetToWire({ ...base, pencil: true })).toEqual({
      ...base,
      pencil: true,
    });
  });

  it("keeps pencil beside the first-fill delta", () => {
    expect(cellSetToWire({ ...base, pencil: true }, AT)).toEqual({
      ...base,
      pencil: true,
      firstFillAt: AT,
    });
  });

  it("omits pencil on an ink write", () => {
    expect(cellSetToWire(base)).not.toHaveProperty("pencil");
  });
});

describe("boardCells carries p (PROTOCOL.md §4; D33)", () => {
  it("marks a pencilled cell p: true and leaves ink, cleared and empty cells without p", () => {
    const state: BoardState = {
      grid: { rows: 1, cols: 4, blocks: new Set([3]) },
      status: "ongoing",
      seq: 3,
      firstFillAt: AT,
      cells: new Map([
        [0, { v: "A", by: "u1", p: true }],
        [1, { v: "B", by: "u2" }],
        [2, { v: null, by: "u1" }],
      ]),
      filledCount: 2,
      checkedWrong: new Set(),
      checkCount: 0,
      checkVote: null,
    };
    expect(boardCells(state)).toEqual([
      { v: "A", by: "u1", p: true },
      { v: "B", by: "u2" },
      { v: null, by: "u1" },
      { v: null, by: null },
    ]);
  });
});
