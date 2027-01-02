// Where everything on a printed puzzle goes (plan.ts), with words of a made-up size: every clue is on the
// page once and whole, whatever the puzzle, and nothing stands on anything else or off the paper.
import { describe, expect, it } from "vitest";
import { computeLayout } from "../domain/layout";
import type { Puzzle } from "../domain/types";
import { PAPERS, planAnswers, planPages } from "./plan";
import type { Box, Item, Measure, Plan } from "./plan";

/** A puzzle of this shape with a clue of `letters` characters for every word. */
function puzzleOf(
  cols: number,
  rows: number,
  letters: (n: number) => number = () => 26,
  isBlock: (cell: number) => boolean = (cell) => cell % 7 === 3,
): Puzzle {
  const blocks = new Set(
    Array.from({ length: cols * rows }, (_, cell) => cell).filter(isBlock),
  );
  const { numbers, acrossClues, downClues } = computeLayout(cols, rows, blocks);
  const worded = (clues: typeof acrossClues) =>
    clues.map((clue, i) => ({ ...clue, text: "x".repeat(letters(i)) }));
  return {
    cols,
    rows,
    blocks,
    numbers,
    circles: new Set(),
    wrong: new Set(),
    acrossClues: worded(acrossClues),
    downClues: worded(downClues),
  };
}
/** Words set as the page sets them, near enough: half as wide as tall, in lines of 1.24. */
const measure = (copyright: number | null = null): Measure => ({
  header: () => 10.9,
  copyright: () => copyright,
  items: (items, pt, width) => {
    const mm = (pt * 25.4) / 72;
    const inLine = Math.floor((width - 2.2 * mm) / (0.45 * mm));
    return items.map((item) =>
      item.kind === "head"
        ? 1.5 * mm
        : Math.ceil((item.clue.text ?? "").length / inLine) * 1.24 * mm +
          0.2 * mm,
    );
  },
});
const itemsOf = (plan: Plan): Item[] =>
  plan.sheets.flatMap((sheet) => sheet.columns.flatMap((one) => one.items));
const name = (item: Item): string =>
  item.kind === "head"
    ? item.direction
    : `${item.clue.number} ${item.clue.direction}`;
const inside = (a: Box, b: Box): boolean =>
  a.x < b.x + b.width &&
  b.x < a.x + a.width &&
  a.y < b.y + b.height &&
  b.y < a.y + a.height;

const SHAPES: [string, Puzzle, number][] = [
  ["a 15 by 15", puzzleOf(15, 15), 1],
  ["a 5 by 5", puzzleOf(5, 5), 1],
  ["a 3 by 3", puzzleOf(3, 3), 1],
  ["a 17 by 16", puzzleOf(17, 16), 1],
  ["a 15 by 4", puzzleOf(15, 4), 1],
  ["a 4 by 15", puzzleOf(4, 15), 1],
  ["a 21 by 21", puzzleOf(21, 21), 2],
  ["a 25 by 25", puzzleOf(25, 25), 2],
  ["a 15 by 15 with clues of 400 characters", puzzleOf(15, 15, () => 400), 4],
  ["one word, and no down clues", puzzleOf(9, 1, undefined, () => false), 1],
  [
    "a 15 by 15 with one clue of 3,000 characters",
    puzzleOf(15, 15, (n) => (n === 4 ? 3_000 : 26)),
    2,
  ],
];

for (const paper of Object.values(PAPERS))
  describe(`on ${paper.name}`, () => {
    for (const [what, puzzle, least] of SHAPES)
      it(`${what}: every clue once, in order, none cut and nothing over anything`, () => {
        const plan = planPages(puzzle, paper, measure(), true);
        expect(plan.sheets.length).toBeGreaterThanOrEqual(least);
        if (least === 1) expect(plan.sheets).toHaveLength(1);
        expect(itemsOf(plan).map(name)).toEqual(
          (["across", "down"] as const).flatMap((direction) => {
            const clues =
              direction === "across" ? puzzle.acrossClues : puzzle.downClues;
            return clues.length === 0
              ? []
              : [direction, ...clues.map((c) => `${c.number} ${direction}`)];
          }),
        );
        for (const sheet of plan.sheets) {
          const boxes: Box[] = [
            ...sheet.columns,
            ...(sheet.header === null ? [] : [sheet.header]),
            ...(sheet.grid === null ? [] : [sheet.grid]),
            ...(sheet.aside === null ? [] : [sheet.aside]),
          ];
          for (const [i, box] of boxes.entries()) {
            expect(box.x).toBeGreaterThanOrEqual(paper.margin - 0.1);
            expect(box.x + box.width).toBeLessThanOrEqual(
              paper.width - paper.margin + 0.1,
            );
            expect(box.y + box.height).toBeLessThanOrEqual(
              paper.height - paper.margin + 0.1,
            );
            for (const other of boxes.slice(i + 1))
              expect(inside(box, other)).toBe(false);
          }
          for (const column of sheet.columns) {
            expect(column.items.at(-1)?.kind).toBe("clue");
            const tall = measure().items(column.items, plan.pt, column.width);
            if (!sheet.runs)
              expect(tall.reduce((sum, one) => sum + one, 0)).toBeLessThan(
                column.height,
              );
          }
        }
        // One grid, on the last sheet.
        expect(plan.sheets.map((sheet) => sheet.grid !== null)).toEqual(
          plan.sheets.map((_, i) => i === plan.sheets.length - 1),
        );
        expect(plan.pt).toBeGreaterThanOrEqual(7);
      });
  });

describe("the answers, for whoever made the puzzle", () => {
  /** An answer is as long as its entry. */
  const answersOf = (puzzle: Puzzle): Puzzle => {
    const answered = (clues: Puzzle["acrossClues"]) =>
      clues.map((one) => ({ ...one, text: "X".repeat(one.cells.length) }));
    return {
      ...puzzle,
      acrossClues: answered(puzzle.acrossClues),
      downClues: answered(puzzle.downClues),
    };
  };
  const shapes: [string, Puzzle, number][] = [
    ["a 5 by 5", puzzleOf(5, 5), 1],
    ["a 15 by 15", puzzleOf(15, 15), 1],
    ["a 21 by 21", puzzleOf(21, 21), 1],
    ["a 25 by 25 of short entries", puzzleOf(25, 25), 2],
    ["a 4 by 25", puzzleOf(4, 25), 1],
    ["a 50 by 50", puzzleOf(50, 50), 2],
  ];
  for (const paper of Object.values(PAPERS))
    it.each(shapes)(
      `on ${paper.name}, %s: the grid at the head, and every answer once`,
      (_, puzzle, least) => {
        const answers = answersOf(puzzle);
        const plan = planAnswers(answers, paper, measure());
        if (least === 1) expect(plan.sheets).toHaveLength(1);
        else expect(plan.sheets.length).toBeGreaterThanOrEqual(least);
        expect(
          itemsOf(plan).filter(({ kind }) => kind === "clue"),
        ).toHaveLength(answers.acrossClues.length + answers.downClues.length);
        const [first] = plan.sheets;
        const grid = first!.grid!;
        for (const column of first!.columns) {
          expect(column.y).toBeGreaterThan(grid.y + grid.height);
          expect(column.y + column.height).toBeLessThanOrEqual(
            paper.height - paper.margin + 0.1,
          );
        }
        expect(grid.x + grid.width).toBeLessThanOrEqual(
          paper.width - paper.margin,
        );
      },
    );
});

describe("the everyday page of a 15 by 15", () => {
  it("is the designer's: the grid at the foot, Across in the first two columns and Down in the last two", () => {
    for (const [paper, side] of [
      ["a4", 134],
      ["letter", 126],
    ] as const) {
      const { width, height } = PAPERS[paper];
      const [sheet] = planPages(
        puzzleOf(15, 15),
        PAPERS[paper],
        measure(),
        true,
      ).sheets;
      expect(sheet!.grid).toMatchObject({ x: 14, width: side, height: side });
      expect(sheet!.grid!.y + side).toBeCloseTo(height - 14, 5);
      expect(sheet!.aside).toMatchObject({ x: 14 + side + 8 });
      expect(sheet!.columns.map((c) => name(c.items[0]!))).toMatchObject([
        "across",
        expect.stringContaining("across"),
        "down",
        expect.stringContaining("down"),
      ]);
      expect(sheet!.columns[3]!.x + sheet!.columns[3]!.width).toBeCloseTo(
        width - 14,
        5,
      );
      // The columns of one list end together.
      expect(sheet!.columns[0]!.height).toBe(sheet!.columns[1]!.height);
    }
  });

  it("a copyright line stands in the margin, and one that is too long for it lifts the grid", () => {
    const at = (line: number | null) =>
      planPages(puzzleOf(15, 15), PAPERS.a4, measure(line), true).sheets[0]!;
    expect(at(null).copyright).toBeNull();
    expect(at(3).grid).toEqual(at(null).grid);
    expect(at(3).copyright!.y).toBeGreaterThan(at(3).grid!.y + 134);
    const long = at(12);
    expect(long.copyright!.y).toBeGreaterThan(long.grid!.y + 134);
    expect(long.copyright!.y + 12).toBeLessThanOrEqual(297 - 6);
  });
});
