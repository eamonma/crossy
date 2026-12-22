// From a layout and the room there is to a rectangle for every panel. Pure.
//
// The grid is never squeezed: its column is never taken below 20 points a square, and never below
// 300. The columns beside it give way first, down to their own minimums, and then fold to rails,
// the furthest from the grid first.
import type { PanelId } from "../contracts";
import { collapseColumn, mainColumn, sizeCells, sizeColumn } from "./format";
import type { Layout, LayoutCell, PanelBook, Share } from "./format";

export const TAB_ROW = 36;
export const COLLAPSED_CELL = 36;
export const RAIL = 40;
/** A line let go this near a size worth having lands on it. */
export const SNAP = 10;
/** Dragged this far under its minimum, a column collapses. */
const COLLAPSE_PAST = 56;

export interface Desk {
  /** The room for panels, in points. */
  readonly width: number;
  readonly height: number;
  /** The window, for the presets' own size rules. */
  readonly windowWidth: number;
  readonly windowHeight: number;
  /** The puzzle's longer side, in squares. */
  readonly gridSize: number;
  readonly panels: PanelBook;
  /** Every cell shows its panels' names: while a layout is being edited. */
  readonly names?: boolean;
  /** One panel with all the room. */
  readonly maximized?: PanelId | null;
}

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}
export interface SolvedColumn extends Rect {
  readonly index: number;
  readonly main: boolean;
  readonly shut: boolean;
  /** Folded for want of room, not by the person. */
  readonly tight: boolean;
  readonly min: number;
  /** The width it takes by default. */
  readonly auto: number;
}
export interface SolvedCell extends Rect {
  readonly column: number;
  /** -1 for a whole column folded to a rail. */
  readonly cell: number;
  readonly tabs: readonly PanelId[];
  readonly on: PanelId;
  readonly state: "open" | "collapsed" | "rail";
  /** A row of names above the panel. */
  readonly named: boolean;
  readonly min: number;
  readonly autoHeight: number;
}
/** The line between two columns, or between two cells of one. */
export type Line = Readonly<
  | { kind: "column"; after: number }
  | { kind: "row"; column: number; after: number }
> & {
  readonly x: number;
  readonly y: number;
  readonly length: number;
  /** Both sides are open, so it can be dragged. */
  readonly live: boolean;
};
export interface Solved {
  readonly width: number;
  readonly height: number;
  readonly columns: readonly SolvedColumn[];
  readonly cells: readonly SolvedCell[];
  /** Panels on screen. One behind a tab, or collapsed, has no rectangle. */
  readonly rects: ReadonlyMap<PanelId, Rect>;
  readonly lines: readonly Line[];
}

const clamp = (value: number, low: number, high: number): number =>
  Math.min(high, Math.max(low, value));
const sum = (values: readonly number[]): number =>
  values.reduce((a, b) => a + b, 0);

/** The least a grid of this many squares a side may be drawn at. */
export const gridMinimum = (gridSize: number): number =>
  Math.max(300, 20 * gridSize);

function sizesOn(desk: Desk) {
  const grid = Math.min(gridMinimum(desk.gridSize), Math.max(300, desk.height));
  const min = (id: PanelId): readonly [number, number] =>
    id === "grid" ? [grid, grid] : (desk.panels.get(id)?.minSize ?? [200, 160]);
  return { min };
}

/** The width a column takes until someone sets one. */
function defaultWidth(layout: Layout, index: number, desk: Desk): number {
  const { windowWidth, windowHeight } = desk;
  const main = mainColumn(layout);
  // Every list left of the grid takes the same width, so the grid stays where it is from one step to
  // the next.
  const list = clamp(0.17 * windowWidth, 232, 264);
  if (index === main + 1) {
    const beside = clamp(0.305 * windowWidth, 352, 440);
    // The app's sidebar takes its icons' width from the window. The grid keeps the column it has
    // without them, as far as it can use one so wide, and this gives the difference.
    const taken = Math.max(0, windowWidth - desk.width);
    const short = desk.height - (desk.width - list - beside);
    return Math.max(352, beside - clamp(short, 0, taken));
  }
  const ids = layout.cols[index]!.cells.flatMap((cell) => cell.tabs);
  if (index < main && ids.includes("grid"))
    return clamp(Math.min(0.34 * windowWidth, windowHeight - 372), 336, 500);
  return list;
}

/** Heights for a column's open cells. */
function heightsIn(
  layout: Layout,
  index: number,
  width: number,
  desk: Desk,
  useSaved: boolean,
): { cells: readonly LayoutCell[]; heights: number[]; mins: number[] } {
  const column = layout.cols[index]!;
  const cells = column.cells.filter((cell) => !cell.shut);
  const { min } = sizesOn(desk);
  const room =
    desk.height - (column.cells.length - cells.length) * COLLAPSED_CELL;
  const mins = cells.map(
    (cell) =>
      Math.max(...cell.tabs.map((tab) => min(tab)[1])) +
      (cell.tabs.length > 1 || desk.names ? TAB_ROW : 0),
  );
  if (cells.length < 2) return { cells, heights: cells.map(() => room), mins };

  const grid = cells.findIndex((cell) => cell.on === "grid");
  const saved = cells.map((cell) =>
    useSaved && cell.h !== null ? cell.h * desk.height : null,
  );
  const unset = saved.filter((height) => height === null).length;
  let heights: number[];
  if (unset < cells.length) {
    const each =
      Math.max(0, room - sum(saved.map((h) => h ?? 0))) / (unset || 1);
    const wanted = saved.map((height) => height ?? each);
    heights = wanted.map((height) => (height * room) / (sum(wanted) || 1));
  } else if (cells.length === 2 && grid === 0 && !column.main) {
    // The grid over a panel, in a side column: the grid is square.
    const top = clamp(width, mins[0]!, room - mins[1]!);
    heights = [top, room - top];
  } else if (cells.length === 2) {
    const top = index > mainColumn(layout) ? 0.62 : 0.56;
    heights = [room * top, room * (1 - top)];
  } else {
    heights = cells.map((_, i) =>
      grid < 0
        ? room / cells.length
        : i === grid
          ? room / 2
          : room / 2 / (cells.length - 1),
    );
  }

  // Nobody under their minimum: those with the most to spare give it up. If even the minimums do
  // not fit, the grid keeps its own and the others share what is left.
  let floor = mins;
  if (sum(mins) > room) {
    const gridFloor = grid < 0 ? 0 : Math.min(mins[grid]!, room);
    const others = sum(mins) - (grid < 0 ? 0 : mins[grid]!) || 1;
    floor = mins.map((height, i) =>
      i === grid ? gridFloor : (height * (room - gridFloor)) / others,
    );
  }
  for (let pass = 0; pass < cells.length; pass++) {
    const need = sum(heights.map((h, i) => Math.max(0, floor[i]! - h)));
    if (need < 0.5) break;
    heights = heights.map((h, i) => Math.max(h, floor[i]!));
    const spare = heights.map((h, i) => h - floor[i]!);
    heights = heights.map((h, i) => h - (need * spare[i]!) / (sum(spare) || 1));
  }
  return { cells, heights, mins };
}

export function solve(layout: Layout, desk: Desk): Solved {
  const { width, height, maximized } = desk;
  if (maximized !== undefined && maximized !== null)
    return {
      width,
      height,
      columns: [],
      cells: [],
      lines: [],
      rects: new Map([[maximized, { x: 0, y: 0, w: width, h: height }]]),
    };

  const { min } = sizesOn(desk);
  const mainIndex = mainColumn(layout);
  const sides = layout.cols.map((column, index) => {
    const least = Math.max(
      ...column.cells.flatMap((cell) => cell.tabs.map((tab) => min(tab)[0])),
    );
    const auto = column.main
      ? least
      : Math.max(defaultWidth(layout, index, desk), least);
    const want = column.w === null ? auto : Math.max(least, column.w * width);
    return {
      index,
      min: least,
      auto,
      main: column.main === true,
      shut: column.shut === true,
      tight: false,
      w: column.main ? 0 : column.shut ? RAIL : want,
    };
  });
  const taken = (): number => sum(sides.map((side) => side.w));
  const room = width - sides[mainIndex]!.min;
  if (taken() > room) {
    const open = sides.filter((side) => !side.main && !side.shut);
    const over = taken() - room;
    const spare = open.map((side) => side.w - side.min);
    const total = sum(spare);
    open.forEach((side, i) => {
      if (total > 0) side.w -= Math.min(spare[i]!, (over * spare[i]!) / total);
    });
    open.sort(
      (a, b) => Math.abs(b.index - mainIndex) - Math.abs(a.index - mainIndex),
    );
    for (const side of open) {
      if (taken() <= room + 0.5) break;
      side.w = RAIL;
      side.shut = true;
      side.tight = true;
    }
  }
  sides[mainIndex]!.w = Math.max(0, width - taken());

  let x = 0;
  const columns: SolvedColumn[] = sides.map((side) => {
    const solved = { ...side, x, y: 0, h: height };
    x += side.w;
    return solved;
  });

  const cells: SolvedCell[] = [];
  const rects = new Map<PanelId, Rect>();
  const lines: Line[] = [];
  for (const column of columns) {
    const { index, w } = column;
    const saved = layout.cols[index]!.cells;
    const at = { column: index, x: column.x, w };
    if (index > 0)
      lines.push({
        kind: "column",
        after: index - 1,
        x: column.x,
        y: 0,
        length: height,
        live: !columns[index - 1]!.shut && !column.shut,
      });
    if (column.shut) {
      const tabs = saved.flatMap((cell) => cell.tabs);
      cells.push({
        ...at,
        cell: -1,
        y: 0,
        h: height,
        tabs,
        on: tabs[0]!,
        state: "rail",
        named: false,
        min: 0,
        autoHeight: height,
      });
      continue;
    }
    const open = heightsIn(layout, index, w, desk, true);
    const auto = heightsIn(layout, index, w, desk, false).heights;
    let y = 0;
    saved.forEach((cell, i) => {
      if (i > 0)
        lines.push({
          kind: "row",
          column: index,
          after: i - 1,
          x: column.x,
          y,
          length: w,
          live: !saved[i - 1]!.shut && !cell.shut,
        });
      const n = open.cells.indexOf(cell);
      const h = n < 0 ? COLLAPSED_CELL : open.heights[n]!;
      const named = n >= 0 && (cell.tabs.length > 1 || desk.names === true);
      cells.push({
        ...at,
        cell: i,
        y,
        h,
        tabs: cell.tabs,
        on: cell.on,
        state: n < 0 ? "collapsed" : "open",
        named,
        min: n < 0 ? COLLAPSED_CELL : open.mins[n]!,
        autoHeight: n < 0 ? COLLAPSED_CELL : auto[n]!,
      });
      if (n >= 0) {
        const top = named ? TAB_ROW : 0;
        rects.set(cell.on, { x: column.x, y: y + top, w, h: h - top });
      }
      y += h;
    });
  }
  return { width, height, columns, cells, rects, lines };
}

/** Does everything on screen have the room it needs? A place that would leave a panel under its
 * minimum is not offered as somewhere to move one. */
export function hasRoom(solved: Solved): boolean {
  return (
    solved.columns.every(
      (column) => !column.tight && (column.shut || column.w >= column.min - 1),
    ) &&
    solved.cells.every(
      (cell) => cell.state !== "open" || cell.h >= cell.min - 1,
    )
  );
}

/** A size worth having that a dragged line landed on. */
export type Landed = "default" | "equal" | "gridFull" | "collapse" | null;
export interface Dragged {
  readonly layout: Layout;
  readonly landed: Landed;
}

/** Move the line after a column to `x`. `free` takes the point as it is, without landing. */
export function dragColumn(
  layout: Layout,
  solved: Solved,
  after: number,
  x: number,
  free: boolean,
): Dragged {
  const a = solved.columns[after]!;
  const b = solved.columns[after + 1]!;
  const width = solved.width;
  if (a.main || b.main) {
    const side = a.main ? b : a;
    const main = a.main ? a : b;
    const wanted = a.main ? b.x + b.w - x : x - a.x;
    if (wanted < side.min - COLLAPSE_PAST) {
      const collapsed = collapseColumn(layout, side.index);
      if (collapsed !== null) return { layout: collapsed, landed: "collapse" };
    }
    const most = Math.max(side.min, side.w + main.w - main.min);
    const w = clamp(wanted, side.min, most);
    const to = (size: Share, landed: Landed): Dragged => ({
      layout: sizeColumn(layout, side.index, size)!,
      landed,
    });
    if (!free) {
      if (Math.abs(w - side.auto) <= SNAP) return to(null, "default");
      // The width at which the grid's own column is square: any wider and the grid shrinks.
      const mainCells = layout.cols[main.index]!.cells;
      const square = side.w + main.w - solved.height;
      const gridAlone = mainCells.length === 1 && mainCells[0]!.on === "grid";
      if (
        gridAlone &&
        square >= side.min &&
        square <= most &&
        Math.abs(w - square) <= SNAP
      )
        return to(square / width, "gridFull");
    }
    return to(w / width, null);
  }
  const total = a.w + b.w;
  let w = clamp(x - a.x, a.min, total - b.min);
  let landed: Landed = null;
  if (!free) {
    if (Math.abs(w - a.auto) <= SNAP) [w, landed] = [a.auto, "default"];
    else if (Math.abs(total - w - b.auto) <= SNAP)
      [w, landed] = [total - b.auto, "default"];
    else if (Math.abs(w - total / 2) <= SNAP)
      [w, landed] = [total / 2, "equal"];
  }
  const size = (to: number, auto: number): Share =>
    Math.abs(to - auto) < 0.5 ? null : to / width;
  const first = sizeColumn(layout, a.index, size(w, a.auto))!;
  return {
    layout: sizeColumn(first, b.index, size(total - w, b.auto))!,
    landed,
  };
}

/** Move the line under a cell to `y`. */
export function dragRow(
  layout: Layout,
  solved: Solved,
  column: number,
  after: number,
  y: number,
  free: boolean,
): Dragged {
  const cells = solved.cells.filter(
    (cell) => cell.column === column && cell.state === "open",
  );
  const i = cells.findIndex((cell) => cell.cell === after);
  const [a, b] = [cells[i], cells[i + 1]];
  if (a === undefined || b === undefined) return { layout, landed: null };
  const total = a.h + b.h;
  let h = clamp(y - a.y, a.min, total - b.min);
  let landed: Landed = null;
  if (!free) {
    const defaultFits = Math.abs(total - a.autoHeight - b.autoHeight) < 1;
    if (defaultFits && Math.abs(h - a.autoHeight) <= SNAP)
      [h, landed] = [a.autoHeight, "default"];
    else if (Math.abs(h - total / 2) <= SNAP)
      [h, landed] = [total / 2, "equal"];
  }
  // Every open cell is given its height, so the two that moved do not push a third.
  const heights: (Share | undefined)[] = [];
  for (const cell of cells) {
    const now = cell === a ? h : cell === b ? total - h : cell.h;
    heights[cell.cell] =
      landed === "default" && cells.length === 2 ? null : now / solved.height;
  }
  return { layout: sizeCells(layout, column, heights), landed };
}

/** What a line resizes: the side it is named for, and how far it can go, in points. */
export interface LineRange {
  /** The panel whose size it is. */
  readonly panel: PanelId;
  readonly size: number;
  readonly min: number;
  readonly max: number;
  /** The sized side is before the line, so moving the line on makes it bigger. */
  readonly before: boolean;
}
export function rangeOf(layout: Layout, solved: Solved, line: Line): LineRange {
  if (line.kind === "column") {
    const a = solved.columns[line.after]!;
    const b = solved.columns[line.after + 1]!;
    const side = a.main ? b : a;
    const other = side === a ? b : a;
    return {
      panel: layout.cols[side.index]!.cells[0]!.on,
      size: side.w,
      min: side.min,
      max: Math.max(side.min, side.w + other.w - other.min),
      before: side === a,
    };
  }
  const cells = solved.cells.filter((cell) => cell.column === line.column);
  const a = cells.find((cell) => cell.cell === line.after)!;
  const b = cells.find((cell) => cell.cell === line.after + 1)!;
  return {
    panel: a.on,
    size: a.h,
    min: a.min,
    max: Math.max(a.min, a.h + b.h - b.min),
    before: true,
  };
}
/** Drag a line of either kind to a point. */
export const dragLine = (
  layout: Layout,
  solved: Solved,
  line: Line,
  point: { x: number; y: number },
  free: boolean,
): Dragged =>
  line.kind === "column"
    ? dragColumn(layout, solved, line.after, point.x, free)
    : dragRow(layout, solved, line.column, line.after, point.y, free);
