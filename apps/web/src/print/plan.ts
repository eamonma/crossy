// Where everything on a printed puzzle goes, in millimetres. One
// sheet for a puzzle up to 17 squares a side: the clues over the grid, and the grid at the foot, so the
// hand that writes never covers a clue. A bigger one, or one whose clues would be too small to read, takes
// a sheet for the grid and as many as the clues need, so that one person can read while another writes.
//
// The clues are set at the largest size that fits them and dealt whole: none is ever cut, and a heading
// never ends a column. Nothing here touches the page: how tall words are is asked of `Measure`.
//
// The answers, for whoever made the puzzle, are a plan of their own: the same lists with each answer where
// its clue would be.
//
// INV-6: a plan is made from the puzzle as the room was sent it. No letter anybody typed comes in here.
import type { Direction } from "@crossy/engine";
import type { Clue, Puzzle } from "../domain/types";

export interface Paper {
  readonly name: PaperName;
  readonly width: number;
  readonly height: number;
  /** The most room the grid takes when the clues are on the same sheet. */
  readonly grid: number;
  /** What the page keeps clear at its edges. */
  readonly margin: number;
}
/** `inside` is what is left of either paper by a browser that sets margins of its own and writes in them. */
export type PaperName = "a4" | "letter" | "inside";
export const PAPERS: Readonly<Record<PaperName, Paper>> = {
  a4: { name: "a4", width: 210, height: 297, grid: 134, margin: 14 },
  letter: {
    name: "letter",
    width: 215.9,
    height: 279.4,
    grid: 126,
    margin: 14,
  },
  // On an iPhone Letter leaves 187 by 230 and A4 181 by 248. The page is as wide as either, and no taller.
  inside: { name: "inside", width: 187, height: 226, grid: 112, margin: 1 },
};

export type Item =
  | { readonly kind: "head"; readonly direction: Direction }
  | { readonly kind: "clue"; readonly clue: Clue };

/** How tall words are, in millimetres, set as the page will set them. */
export interface Measure {
  header(width: number): number;
  /** Null where there is no copyright line. */
  copyright(width: number): number | null;
  /** The height of each, one under another in a column of this width. */
  items(items: readonly Item[], pt: number, width: number): readonly number[];
}

export interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}
export interface Column extends Box {
  readonly items: readonly Item[];
}
export interface Sheet {
  readonly columns: readonly Column[];
  /** The title at the head of the sheet, or null where clues go on from the sheet before. */
  readonly header: Box | null;
  /** `square` is one square's side, and `number` the size of the numbers in points. */
  readonly grid:
    (Box & { readonly square: number; readonly number: number }) | null;
  /** Solved by, Date and Time, and the code: beside the grid, or in a row over it. */
  readonly aside: (Box & { readonly row: boolean }) | null;
  readonly copyright: Box | null;
  /** One clue longer than a sheet, which goes on over as many as the clue takes. */
  readonly runs: boolean;
}
export interface Plan {
  readonly paper: Paper;
  /** The size of the clues in points. */
  readonly pt: number;
  readonly sheets: readonly Sheet[];
}

/** Room under the title, over the grid, and between the grid and what stands beside it. */
const UNDER_TITLE = 4.6;
const OVER_GRID = 7;
const BESIDE_GRID = 8;
/** No square is bigger, so a mini is a mini. */
const SQUARE_MAX = 13;
/** The most squares a side for clues and grid on one sheet. */
const ONE_SHEET = 17;
/** From here up the grid stands at the foot of the sheet. A smaller one follows its clues. */
const AT_FOOT = 13;
/** Three lines to write on, and a code under them. */
const LINES = 45;
const LINES_AND_CODE = 78;
/** Solved by, Date and Time in a row, with the code. */
const ROW = 30;
/** The clues at their smallest where the grid is on the same sheet, and where they have sheets of their own. */
const SMALLEST = 7;
const SMALLEST_ALONE = 8;
/** The size on sheets of their own where one sheet does not hold them. */
const MANY_SHEETS = 9.5;
/** What a browser's rounding may add to a column. */
const SLACK = 0.4;

const MM_PER_POINT = 25.4 / 72;
/** The space over a heading that follows a clue, in the clue's own size (print.css). */
const OVER_HEADING = 0.75;

/** Fill columns of these heights in order, or null when the items do not fit. */
export function deal(
  items: readonly Item[],
  heights: readonly number[],
  columns: readonly number[],
  pt: number,
): Item[][] | null {
  const dealt: Item[][] = [];
  let at = 0;
  for (const room of columns) {
    const column: Item[] = [];
    let used = 0;
    while (at < items.length) {
      const item = items[at]!;
      const over =
        item.kind === "head" && column.length > 0
          ? OVER_HEADING * pt * MM_PER_POINT
          : 0;
      // A heading comes with the clue under it.
      const next =
        item.kind === "head" && at + 1 < items.length ? heights[at + 1]! : 0;
      if (used + over + heights[at]! + next > room - SLACK) break;
      used += over + heights[at]!;
      column.push(item);
      at += 1;
    }
    dealt.push(column);
  }
  return at === items.length ? dealt : null;
}

const listOf = (puzzle: Puzzle, direction: Direction): Item[] => {
  const clues = direction === "across" ? puzzle.acrossClues : puzzle.downClues;
  return clues.length === 0
    ? []
    : [
        { kind: "head", direction },
        ...clues.map((clue): Item => ({ kind: "clue", clue })),
      ];
};

interface Dealt {
  readonly pt: number;
  readonly columns: readonly (readonly Item[])[];
  readonly heights: readonly number[];
}

/** The largest size from `most` down to `least` at which `fit` succeeds. */
function largest(
  most: number,
  least: number,
  fit: (pt: number) => Dealt | null,
): Dealt | null {
  let best = fit(most);
  if (best !== null) return best;
  best = fit(least);
  if (best === null) return null;
  let low = least;
  let high = most;
  while (high - low > 0.05) {
    const middle = (low + high) / 2;
    const found = fit(middle);
    if (found === null) high = middle;
    else {
      best = found;
      low = middle;
    }
  }
  return best;
}

/** The least height at which these columns still hold their list, so that they end together. */
function level(
  items: readonly Item[],
  heights: readonly number[],
  count: number,
  room: number,
  pt: number,
): { readonly columns: Item[][]; readonly height: number } | null {
  const at = (height: number) =>
    deal(items, heights, Array<number>(count).fill(height), pt);
  let columns = at(room);
  if (columns === null) return null;
  let low = 0;
  let high = room;
  while (high - low > 0.5) {
    const middle = (low + high) / 2;
    const found = at(middle);
    if (found === null) low = middle;
    else {
      columns = found;
      high = middle;
    }
  }
  return { columns, height: high };
}

/** All the clues in `count` columns of one height: Across in the first half and Down in the second, or one
 * list after the other where that sets them clearly larger, as it does when one list is much longer. */
function dealAll(
  puzzle: Puzzle,
  measure: Measure,
  count: number,
  width: number,
  room: number,
  most: number,
  least: number,
): Dealt | null {
  const across = listOf(puzzle, "across");
  const down = listOf(puzzle, "down");
  const all = [...across, ...down];
  const heightsAt = (pt: number) => measure.items(all, pt, width);
  const halves =
    across.length === 0 || down.length === 0
      ? null
      : largest(most, least, (pt) => {
          const heights = heightsAt(pt);
          const a = level(across, heights, count / 2, room, pt);
          const d = level(
            down,
            heights.slice(across.length),
            count / 2,
            room,
            pt,
          );
          return a === null || d === null
            ? null
            : {
                pt,
                columns: [...a.columns, ...d.columns],
                heights: [
                  ...a.columns.map(() => a.height),
                  ...d.columns.map(() => d.height),
                ],
              };
        });
  if (halves !== null && halves.pt >= 8.5) return halves;
  const run = largest(most, least, (pt) => {
    const dealt = level(all, heightsAt(pt), count, room, pt);
    return dealt === null
      ? null
      : {
          pt,
          columns: dealt.columns,
          heights: dealt.columns.map(() => dealt.height),
        };
  });
  return run !== null && run.pt > (halves?.pt ?? 0) + 0.6 ? run : halves;
}

const columnsAt = (
  dealt: Dealt,
  x: number,
  y: number,
  width: number,
  gap: number,
): Column[] =>
  dealt.columns.flatMap((items, i) =>
    items.length === 0
      ? []
      : [
          {
            x: x + i * (width + gap),
            y,
            width,
            height: dealt.heights[i]!,
            items,
          },
        ],
  );

const numberFor = (square: number): number =>
  square > 10 ? 8.5 : square >= 8.3 ? 7 : square >= 7.6 ? 6.4 : 5.8;

export function planPages(
  puzzle: Puzzle,
  paper: Paper,
  measure: Measure,
  /** Whether there is a code to open the room by. */
  hasCode: boolean,
): Plan {
  const { cols, rows } = puzzle;
  const { margin } = paper;
  const width = paper.width - 2 * margin;
  const header: Box = {
    x: margin,
    y: margin,
    width,
    height: measure.header(width),
  };
  const under = margin + header.height + UNDER_TITLE;
  const line = measure.copyright(width);
  // The line stands in the margin, and takes from the page only what the margin cannot hold.
  const clear = Math.max(margin - 6, 2);
  const foot = Math.min(
    paper.height - margin,
    paper.height - (line === null ? 0 : clear + line),
  );
  const copyright: Box | null =
    line === null ? null : { x: margin, y: foot + 2, width, height: line };
  const beside = hasCode ? LINES_AND_CODE : LINES;
  const gridBox = (x: number, y: number, square: number) => ({
    x,
    y,
    width: square * cols,
    height: square * rows,
    square,
    number: numberFor(square),
  });

  const long = Math.max(cols, rows);
  const count = puzzle.acrossClues.length + puzzle.downClues.length;
  if (long <= ONE_SHEET) {
    const square = Math.min(paper.grid / long, SQUARE_MAX);
    const block = Math.max(square * rows, beside);
    const few = count <= 24;
    const n = few ? 2 : 4;
    const gap = few ? 10 : 6;
    const each = (width - gap * (n - 1)) / n;
    const room = foot - block - OVER_GRID - under;
    const dealt = dealAll(
      puzzle,
      measure,
      n,
      each,
      room,
      few ? 12 : 10.5,
      SMALLEST,
    );
    if (dealt !== null) {
      const columns = columnsAt(dealt, margin, under, each, gap);
      const end = Math.max(under, ...columns.map((c) => c.y + c.height));
      const top = long >= AT_FOOT ? foot - block : end + OVER_GRID;
      const box = gridBox(
        margin,
        top + (long >= AT_FOOT ? block - square * rows : 0),
        square,
      );
      const x = margin + box.width + BESIDE_GRID;
      return {
        paper,
        pt: dealt.pt,
        sheets: [
          {
            columns,
            header,
            grid: box,
            aside: {
              x,
              y: top,
              width: Math.min(60, margin + width - x),
              height: block,
              row: false,
            },
            copyright,
            runs: false,
          },
        ],
      };
    }
  }

  const own = clueSheets(puzzle, paper, measure, {
    header,
    under,
    foot,
    copyright,
  });
  const top = margin + header.height + 5 + (hasCode ? ROW : 19);
  const square = Math.min(width / cols, (foot - top) / rows, SQUARE_MAX);
  return {
    paper,
    pt: own.pt,
    sheets: [
      ...own.sheets,
      {
        columns: [],
        header,
        grid: gridBox(
          margin + (width - square * cols) / 2,
          foot - square * rows,
          square,
        ),
        aside: {
          x: margin,
          y: margin + header.height + 5,
          width,
          height: top - (margin + header.height + 5),
          row: true,
        },
        copyright,
        runs: false,
      },
    ],
  };
}

/** The answers' grid takes this share of the page's width, and no more than this of what is under the title. */
const ANSWERS_WIDE = 0.62;
const ANSWERS_TALL = 0.6;

/**
 * The answers: the grid with its letters at the head of a sheet and the two lists under it, on one sheet but
 * for a puzzle whose lists are too long. `answers` is the puzzle with each answer as the text of its clue.
 */
export function planAnswers(
  answers: Puzzle,
  paper: Paper,
  measure: Measure,
): Plan {
  const { cols, rows } = answers;
  const { margin } = paper;
  const width = paper.width - 2 * margin;
  const header: Box = {
    x: margin,
    y: margin,
    width,
    height: measure.header(width),
  };
  const under = margin + header.height + UNDER_TITLE;
  const foot = paper.height - margin;
  const square = Math.min(
    (width * ANSWERS_WIDE) / cols,
    ((foot - under) * ANSWERS_TALL) / rows,
    SQUARE_MAX,
  );
  const grid = {
    x: margin,
    y: under,
    width: square * cols,
    height: square * rows,
    square,
    number: Math.min(numberFor(square), square * 0.9),
  };
  const gap = 6;
  const each = (width - gap * 3) / 4;
  const top = under + grid.height + OVER_GRID;
  const dealt = dealAll(answers, measure, 4, each, foot - top, 9, 5.5);
  const sheet: Sheet = {
    columns: dealt === null ? [] : columnsAt(dealt, margin, top, each, gap),
    header,
    grid,
    aside: null,
    copyright: null,
    runs: false,
  };
  if (dealt !== null) return { paper, pt: dealt.pt, sheets: [sheet] };
  const own = clueSheets(answers, paper, measure, {
    header,
    under,
    foot,
    copyright: null,
  });
  return { paper, pt: own.pt, sheets: [sheet, ...own.sheets] };
}

/** The clues on sheets of their own. */
function clueSheets(
  puzzle: Puzzle,
  paper: Paper,
  measure: Measure,
  at: {
    readonly header: Box;
    readonly under: number;
    readonly foot: number;
    readonly copyright: Box | null;
  },
): { readonly pt: number; readonly sheets: readonly Sheet[] } {
  const { header, foot, copyright } = at;
  const under = at.under + 1.5;
  const { margin } = paper;
  const width = paper.width - 2 * margin;
  const gap = 7;
  const each = (n: number): number => (width - gap * (n - 1)) / n;
  const sheet = (
    columns: readonly Column[],
    first: boolean,
    runs = false,
  ): Sheet => ({
    columns,
    header: first ? header : null,
    grid: null,
    aside: null,
    copyright: first ? copyright : null,
    runs,
  });
  const one = dealAll(
    puzzle,
    measure,
    4,
    each(4),
    foot - under,
    10.8,
    SMALLEST_ALONE,
  );
  if (one !== null)
    return {
      pt: one.pt,
      sheets: [sheet(columnsAt(one, margin, under, each(4), gap), true)],
    };

  const pt = MANY_SHEETS;
  let left = [...listOf(puzzle, "across"), ...listOf(puzzle, "down")];
  // The most columns in which the longest clue is no taller than a column of the first sheet.
  const n =
    [4, 2].find((count) =>
      measure
        .items(left, pt, each(count))
        .every((height) => height * 2 < foot - under),
    ) ?? 1;
  let heights = [...measure.items(left, pt, each(n))];
  const sheets: Sheet[] = [];
  while (left.length > 0) {
    const first = sheets.length === 0;
    const y = first ? under : margin;
    const room = (first ? foot : paper.height - margin) - y;
    const columns: Column[] = [];
    let taken = 0;
    for (let i = 0; i < n && taken < left.length; i += 1) {
      const items = fill(left.slice(taken), heights.slice(taken), room, pt);
      if (items.length === 0) break;
      taken += items.length;
      columns.push({
        x: margin + i * (each(n) + gap),
        y,
        width: each(n),
        height: room,
        items,
      });
    }
    if (taken === 0) {
      // Longer than a sheet by itself. The browser takes the clue over the page a line at a time, and what
      // is after it begins again on a sheet of its own.
      taken = left[0]!.kind === "head" ? 2 : 1;
      sheets.push(
        sheet(
          [{ x: margin, y, width, height: room, items: left.slice(0, taken) }],
          first,
          true,
        ),
      );
    } else sheets.push(sheet(columns, first));
    left = left.slice(taken);
    heights = heights.slice(taken);
  }
  return { pt, sheets };
}

/** As many of the items as one column holds. */
function fill(
  items: readonly Item[],
  heights: readonly number[],
  room: number,
  pt: number,
): Item[] {
  let count = items.length;
  let least = 0;
  while (least < count) {
    const middle = Math.ceil((least + count) / 2);
    if (deal(items.slice(0, middle), heights, [room], pt) === null)
      count = middle - 1;
    else least = middle;
  }
  const taken = items.slice(0, least);
  // A heading never ends a column.
  if (taken.at(-1)?.kind === "head") taken.pop();
  return taken;
}
