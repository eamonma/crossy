// The either vectors (vectors/either/, PROTOCOL.md section 10): what completes a game, what Check marks and
// who placed a square, where a square or a group of squares is right in more than one way.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { applyWithVote, firstCorrect, fitsTogether, titleStats } from "./index";
import type {
  BoardState,
  EitherGroup,
  Solution,
  VoteEvent,
  WriteEvent,
} from "./index";

interface Ways {
  readonly solution: readonly (readonly [number, string])[];
  readonly either: readonly EitherGroup[];
}
const read = <T>(name: string): T[] =>
  JSON.parse(
    readFileSync(
      new URL(`../../../vectors/either/${name}`, import.meta.url),
      "utf8",
    ),
  ) as T[];
const solutionOf = ({ solution, either }: Ways): Solution =>
  Object.assign(new Map(solution), { either });

/** Type a full board into an empty game, and say what came of the last letter. */
function play(
  given: { cols: number; rows: number; board: readonly string[] },
  solution: Solution,
): { events: readonly VoteEvent[]; state: BoardState } {
  let state: BoardState = {
    grid: { cols: given.cols, rows: given.rows, blocks: new Set() },
    status: "ongoing",
    seq: 0,
    firstFillAt: null,
    cells: new Map(),
    filledCount: 0,
    checkedWrong: new Set(),
    checkCount: 0,
    checkVote: null,
  };
  let events: readonly VoteEvent[] = [];
  given.board.forEach((value, cell) => {
    ({ events, state } = applyWithVote(
      state,
      {
        type: "placeLetter",
        commandId: `c${cell}`,
        cell,
        value,
        by: "u1",
        at: "2026-07-07T00:00:00Z",
      },
      solution,
    ));
  });
  return { events, state };
}

describe("a full board (vectors/either/check.json)", () => {
  for (const { name, given, then } of read<{
    name: string;
    given: Ways & { cols: number; rows: number; board: string[] };
    then: { wrongCells: number[] };
  }>("check.json"))
    it(name, () => {
      const solution = solutionOf(given);
      const last = play(given, solution);
      const done = then.wrongCells.length === 0;
      expect(last.state.status).toBe(done ? "completed" : "ongoing");
      // INV-3: the last letter says that it is over, once, and nothing else.
      expect(last.events.map((event) => event.type)).toEqual(
        done ? ["cellSet", "gameCompleted"] : ["cellSet"],
      );
      if (done) return;
      const checked = applyWithVote(
        last.state,
        { type: "checkPuzzle", commandId: "k", by: "u1", electorate: ["u1"] },
        solution,
      );
      const said = checked.events.at(-1)!;
      expect(said).toMatchObject({
        type: "puzzleChecked",
        wrongCells: then.wrongCells,
      });
      // INV-6: Check says what it says of any puzzle, and no field more.
      expect(Object.keys(said).sort()).toEqual(
        ["by", "checkCount", "commandId", "seq", "type", "wrongCells"].sort(),
      );
    });
});

describe("who placed a square (vectors/either/credit.json)", () => {
  for (const { name, given, then } of read<{
    name: string;
    given: Ways & { events: WriteEvent[] };
    then: { owners: Record<string, string> };
  }>("credit.json"))
    it(name, () => {
      expect(
        Object.fromEntries(firstCorrect(given.events, solutionOf(given))),
      ).toEqual(then.owners);
    });
});

describe("some squares of a board", () => {
  const solution = solutionOf({
    solution: [
      [0, "H"],
      [1, "E"],
      [2, "X"],
    ],
    either: [
      {
        cells: [0, 1],
        ways: [
          ["H", "E"],
          ["T", "A"],
        ],
      },
    ],
  });
  const stands = (letters: string) => (cell: number) =>
    letters[cell] === "." ? null : (letters[cell] ?? null);

  it("fit together when one way has all of them that are in its group", () => {
    expect(fitsTogether(solution, [0, 1, 2], stands("TAX"))).toBe(true);
    expect(fitsTogether(solution, [0, 1, 2], stands("TEX"))).toBe(false);
    expect(fitsTogether(solution, [0, 2], stands("TEX"))).toBe(true);
    expect(fitsTogether(solution, [0, 1], stands("T.X"))).toBe(false);
  });
});

describe("the stat sheet", () => {
  it("calls no answer wrong that is right in some way", () => {
    const solution = solutionOf({
      solution: [[0, "A"]],
      either: [{ cells: [0], ways: [["A"], ["U"]] }],
    });
    const write = (seq: number, userId: string, value: string) => ({
      seq,
      cell: 0,
      userId,
      value,
      at: seq * 1000,
    });
    const { solvers } = titleStats(
      [write(1, "u1", "A"), write(2, "u2", "U"), write(3, "u2", "O")],
      solution,
      [],
      { rows: 1, cols: 1 },
    );
    expect(solvers["u1"]).toMatchObject({ wrongWrites: 0, overwrites: 0 });
    expect(solvers["u2"]).toMatchObject({ wrongWrites: 1, overwrites: 1 });
  });
});
