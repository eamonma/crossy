// A layout as it is saved, version 1, and every change that can be made to one. Pure: no page, no
// storage. A change returns a new layout, or null when it is not allowed.
//
// A layout is columns, left to right; each is a stack of cells, top to bottom; each cell holds one
// panel, or several as tabs. Sizes are shares and not points, so a layout made on one screen opens
// sensibly on another. Null means the preset's own size.
//
// Reading is forgiving (`readLayout`): a renamed panel is followed, one that no longer exists is
// dropped, an empty cell or column closes up, and the grid is always put back. Nothing here is
// about a phone, where panels cannot be moved and every one has a tab (`phoneTabs`).
import type { PanelDefinition, PanelId } from "../contracts";

export const LAYOUT_VERSION = 1;
export const MAX_COLUMNS = 4;
export const MAX_CELLS = 3;

/** A share of the desk (a column) or of a column (a cell). Null is the default size. */
export type Share = number | null;
export interface LayoutCell {
  h: Share;
  /** More than one is a row of tabs. The grid is always alone in its cell. */
  tabs: PanelId[];
  /** The tab in front. */
  on: PanelId;
  /** Collapsed to its name. */
  shut?: true;
}
export interface LayoutColumn {
  w: Share;
  /** The one column that takes the room left over. */
  main?: true;
  /** Collapsed to a rail of names. */
  shut?: true;
  cells: LayoutCell[];
}
export interface Layout {
  v: typeof LAYOUT_VERSION;
  /** The preset it started as, and what it falls back to when it cannot be read. */
  from: string;
  cols: LayoutColumn[];
}

/** What the layout needs to know of a panel. */
export type PanelFacts = Pick<
  PanelDefinition,
  "id" | "was" | "minSize" | "idealSize" | "side" | "phone"
> & {
  /** Still being made. A layout ships with it collapsed, so the grid has its room. */
  readonly notReady?: boolean;
};
export type PanelBook = ReadonlyMap<PanelId, PanelFacts>;
export const panelBook = (panels: readonly PanelFacts[]): PanelBook =>
  new Map(panels.map((panel) => [panel.id, panel]));

export interface PanelPlace {
  column: number;
  cell: number;
  tab: number;
}
export function placeOf(layout: Layout, id: PanelId): PanelPlace | null {
  for (const [column, { cells }] of layout.cols.entries())
    for (const [cell, { tabs }] of cells.entries()) {
      const tab = tabs.indexOf(id);
      if (tab >= 0) return { column, cell, tab };
    }
  return null;
}
const cellAt = (layout: Layout, at: PanelPlace): LayoutCell =>
  layout.cols[at.column]!.cells[at.cell]!;
export const panelsIn = (layout: Layout): PanelId[] =>
  layout.cols.flatMap((column) => column.cells.flatMap((cell) => cell.tabs));
export const mainColumn = (layout: Layout): number =>
  layout.cols.findIndex((column) => column.main);
export const sameLayout = (a: Layout, b: Layout): boolean =>
  JSON.stringify(a) === JSON.stringify(b);
/** What a person would see: everything but which tab is in front. */
export const shapeOf = (layout: Layout): string =>
  JSON.stringify(
    layout.cols.map((column) => [
      column.w,
      column.main === true,
      column.shut === true,
      column.cells.map((cell) => [cell.h, cell.tabs, cell.shut === true]),
    ]),
  );

export const readShare = (value: unknown): Share =>
  typeof value === "number" && Number.isFinite(value)
    ? Math.min(0.85, Math.max(0.06, value))
    : null;

const newCell = (id: PanelId): LayoutCell => ({ h: null, tabs: [id], on: id });

/** Every rule a layout obeys, put right in place. */
function tidy(layout: Layout): Layout {
  for (const column of layout.cols)
    column.cells = column.cells.filter((cell) => cell.tabs.length > 0);
  layout.cols = layout.cols.filter((column) => column.cells.length > 0);

  // The grid is always there, alone in its cell, and never collapsed.
  if (placeOf(layout, "grid") === null) {
    const at = mainColumn(layout);
    for (const column of layout.cols) delete column.main;
    layout.cols.splice(at < 0 ? Math.min(1, layout.cols.length) : at, 0, {
      w: null,
      main: true,
      cells: [newCell("grid")],
    });
  }
  const at = placeOf(layout, "grid")!;
  const column = layout.cols[at.column]!;
  const cell = cellAt(layout, at);
  if (cell.tabs.length > 1) {
    const rest = cell.tabs.filter((tab) => tab !== "grid");
    cell.tabs = ["grid"];
    column.cells.splice(at.cell + 1, 0, { h: null, tabs: rest, on: rest[0]! });
  }
  cell.on = "grid";
  delete cell.shut;
  delete column.shut;

  // Too many: the last two neighbours that are not the grid become tabs, and the last column joins
  // the one before it.
  while (layout.cols.length > MAX_COLUMNS) {
    const last = layout.cols.pop()!;
    const into = layout.cols.at(-1)!;
    into.cells.push(...last.cells);
    if (last.main) into.main = true;
  }
  const isGrid = (c: LayoutCell | undefined): boolean => c?.tabs[0] === "grid";
  for (const { cells } of layout.cols) {
    while (cells.length > MAX_CELLS) {
      let i = cells.length - 1;
      while (i > 0 && (isGrid(cells[i]) || isGrid(cells[i - 1]))) i--;
      if (i < 1) break;
      cells[i - 1]!.tabs.push(...cells[i]!.tabs);
      cells.splice(i, 1);
    }
  }

  // Exactly one column takes the room left over: the marked one, or the grid's.
  if (layout.cols.filter((c) => c.main).length !== 1) {
    for (const c of layout.cols) delete c.main;
    layout.cols[placeOf(layout, "grid")!.column]!.main = true;
  }
  for (const c of layout.cols) {
    if (c.main) {
      c.w = null;
      delete c.shut;
    }
    for (const k of c.cells) {
      if (!k.tabs.includes(k.on)) k.on = k.tabs[0]!;
      if (c.cells.length === 1) k.h = null;
    }
    if (!c.main && c.cells.every((k) => k.shut)) {
      c.shut = true;
      for (const k of c.cells) delete k.shut;
    }
  }
  return layout;
}

/** A layout from storage, made safe to use; `fallback` when it cannot be read at all. */
export function readLayout(
  raw: unknown,
  fallback: Layout,
  panels: PanelBook,
): Layout {
  const saved = raw as Partial<Layout> | null | undefined;
  if (saved?.v !== LAYOUT_VERSION || !Array.isArray(saved.cols))
    return structuredClone(fallback);
  const resolve = (id: unknown): PanelId | null => {
    if (typeof id !== "string") return null;
    if (panels.has(id as PanelId)) return id as PanelId;
    for (const panel of panels.values())
      if (panel.was?.includes(id)) return panel.id;
    return null;
  };
  const seen = new Set<PanelId>();
  const cols: LayoutColumn[] = [];
  for (const column of saved.cols as unknown[]) {
    const c = column as Partial<LayoutColumn> | null;
    if (!Array.isArray(c?.cells)) continue;
    const cells: LayoutCell[] = [];
    for (const cell of c.cells as unknown[]) {
      const k = cell as Partial<LayoutCell> | null;
      if (!Array.isArray(k?.tabs)) continue;
      const tabs = k.tabs.map(resolve).filter((id): id is PanelId => {
        if (id === null || seen.has(id)) return false;
        seen.add(id);
        return true;
      });
      if (tabs.length === 0) continue;
      const on = resolve(k.on);
      cells.push({
        h: readShare(k.h),
        tabs,
        on: on !== null && tabs.includes(on) ? on : tabs[0]!,
        ...(k.shut && { shut: true }),
      });
    }
    cols.push({
      w: readShare(c.w),
      cells,
      ...(c.main && { main: true }),
      ...(c.shut && { shut: true }),
    });
  }
  return tidy({
    v: LAYOUT_VERSION,
    from: typeof saved.from === "string" ? saved.from : fallback.from,
    cols,
  });
}

/**
 * Where a panel can go. `ref` is a panel already there, so a target means the same thing after the
 * moved panel is lifted out.
 */
export type DockTarget =
  | { readonly kind: "tab"; readonly ref: PanelId }
  | {
      readonly kind: "row";
      readonly ref: PanelId;
      readonly side: "above" | "below";
    }
  | {
      readonly kind: "column";
      readonly ref: PanelId;
      readonly side: "left" | "right";
    }
  | { readonly kind: "edge"; readonly side: "left" | "right" };

/** Move a panel, or add one, at a named place. */
export function dock(
  layout: Layout,
  id: PanelId,
  target: DockTarget,
): Layout | null {
  const ref = target.kind === "edge" ? null : target.ref;
  if (ref === id || (ref !== null && placeOf(layout, ref) === null))
    return null;
  if (target.kind === "tab" && (id === "grid" || ref === "grid")) return null;

  const next = structuredClone(layout);
  // Lift it out first, so a cell or a column it leaves empty is not counted.
  const was = placeOf(next, id);
  if (was !== null) {
    const cell = cellAt(next, was);
    cell.tabs.splice(was.tab, 1);
    if (cell.on === id && cell.tabs.length > 0) cell.on = cell.tabs[0]!;
    for (const column of next.cols)
      column.cells = column.cells.filter((k) => k.tabs.length > 0);
    next.cols = next.cols.filter((column) => column.cells.length > 0);
  }
  const at = ref === null ? null : placeOf(next, ref);
  if (target.kind === "tab") {
    const cell = cellAt(next, at!);
    cell.tabs.push(id);
    cell.on = id;
    delete cell.shut;
    delete next.cols[at!.column]!.shut;
  } else if (target.kind === "row") {
    const column = next.cols[at!.column]!;
    if (column.cells.length >= MAX_CELLS) return null;
    for (const cell of column.cells) cell.h = null;
    const i = at!.cell + (target.side === "below" ? 1 : 0);
    column.cells.splice(i, 0, newCell(id));
    delete column.shut;
  } else {
    if (next.cols.length >= MAX_COLUMNS) return null;
    const i =
      at === null
        ? target.side === "left"
          ? 0
          : next.cols.length
        : at.column + (target.side === "right" ? 1 : 0);
    next.cols.splice(i, 0, { w: null, cells: [newCell(id)] });
  }
  tidy(next);
  return shapeOf(next) === shapeOf(layout) ? null : next;
}

export interface Move {
  readonly target: DockTarget;
  readonly next: Layout;
}
/** Every place a panel could go from here, left to right. Two that end the same are one. */
export function movesFor(layout: Layout, id: PanelId): Move[] {
  const targets: DockTarget[] = [{ kind: "edge", side: "left" }];
  for (const column of layout.cols) {
    const inColumn = column.cells
      .flatMap((cell) => cell.tabs)
      .find((tab) => tab !== id);
    if (inColumn === undefined || column.shut) continue;
    targets.push({ kind: "column", ref: inColumn, side: "left" });
    for (const cell of column.cells) {
      const ref = cell.tabs.find((tab) => tab !== id);
      if (ref === undefined) continue;
      targets.push(
        { kind: "row", ref, side: "above" },
        { kind: "tab", ref },
        { kind: "row", ref, side: "below" },
      );
    }
    targets.push({ kind: "column", ref: inColumn, side: "right" });
  }
  targets.push({ kind: "edge", side: "right" });
  const byShape = new Map<string, Move>();
  for (const target of targets) {
    const next = dock(layout, id, target);
    if (next !== null && !byShape.has(shapeOf(next)))
      byShape.set(shapeOf(next), { target, next });
  }
  return [...byShape.values()];
}

/** Add a panel with no place named: beside its own kind, on its own side of the grid. */
export function addPanel(
  layout: Layout,
  id: PanelId,
  panels: PanelBook,
): Layout | null {
  const panel = panels.get(id);
  if (panel === undefined || placeOf(layout, id) !== null) return null;
  const main = mainColumn(layout);
  const side =
    panel.side === "left"
      ? layout.cols.slice(0, main)
      : layout.cols.slice(main + 1);
  const column = side.find((c) => !c.shut) ?? side[0];
  if (column === undefined) {
    const last = panelsIn(layout)
      .reverse()
      .find((tab) => tab !== "grid");
    return (
      dock(layout, id, { kind: "edge", side: panel.side }) ??
      (last === undefined ? null : dock(layout, id, { kind: "tab", ref: last }))
    );
  }
  const lowest = column.cells.at(-1)!.tabs[0]!;
  const tabbable = column.cells
    .map((cell) => cell.tabs[0]!)
    .reverse()
    .find((tab) => tab !== "grid");
  return column.cells.length < 2 || tabbable === undefined
    ? dock(layout, id, { kind: "row", ref: lowest, side: "below" })
    : dock(layout, id, { kind: "tab", ref: tabbable });
}

export function closePanel(layout: Layout, id: PanelId): Layout | null {
  const at = placeOf(layout, id);
  if (id === "grid" || at === null) return null;
  const next = structuredClone(layout);
  const cell = cellAt(next, at);
  cell.tabs.splice(at.tab, 1);
  if (cell.on === id && cell.tabs.length > 0)
    cell.on = cell.tabs[Math.max(0, at.tab - 1)]!;
  return tidy(next);
}

/** Bring a panel in front of its tabs, opening its cell and column. */
export function bringToFront(layout: Layout, id: PanelId): Layout | null {
  const at = placeOf(layout, id);
  if (at === null) return null;
  const next = structuredClone(layout);
  const cell = cellAt(next, at);
  cell.on = id;
  delete cell.shut;
  delete next.cols[at.column]!.shut;
  return next;
}

/** Collapse a panel's cell to its name. A column whose cells are all collapsed becomes a rail. */
export function collapsePanel(layout: Layout, id: PanelId): Layout | null {
  const at = placeOf(layout, id);
  if (id === "grid" || at === null) return null;
  const next = structuredClone(layout);
  const column = next.cols[at.column]!;
  if (column.shut) return null;
  cellAt(next, at).shut = true;
  if (column.main && column.cells.every((cell) => cell.shut)) return null;
  return tidy(next);
}
export function collapseColumn(layout: Layout, index: number): Layout | null {
  const column = layout.cols[index];
  if (
    column === undefined ||
    column.main ||
    column.cells.some((cell) => cell.tabs.includes("grid"))
  )
    return null;
  const next = structuredClone(layout);
  next.cols[index]!.shut = true;
  return next;
}

export function sizeColumn(
  layout: Layout,
  index: number,
  width: Share,
): Layout | null {
  if (layout.cols[index] === undefined || layout.cols[index].main) return null;
  const next = structuredClone(layout);
  next.cols[index]!.w = readShare(width);
  return next;
}
/** New heights for a column's cells, by cell. Undefined leaves one as it is. */
export function sizeCells(
  layout: Layout,
  index: number,
  heights: readonly (Share | undefined)[],
): Layout {
  const next = structuredClone(layout);
  next.cols[index]!.cells.forEach((cell, i) => {
    const height = heights[i];
    if (height !== undefined) cell.h = readShare(height);
  });
  return next;
}
/** A panel's cell and column back to their default sizes; null when they already are. */
export function resetSize(layout: Layout, id: PanelId): Layout | null {
  const at = placeOf(layout, id);
  if (at === null) return null;
  const next = structuredClone(layout);
  const column = next.cols[at.column]!;
  column.w = null;
  for (const cell of column.cells) cell.h = null;
  return sameLayout(next, layout) ? null : next;
}
