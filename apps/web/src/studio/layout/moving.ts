// Where a dragged panel would go, from where the pointer is. Pure. The middle of a panel makes a
// tab, its edges split, and the desk's own edges make a new column.
import type { PanelId } from "../contracts";
import { dock, movesFor, shapeOf } from "./format";
import type { DockTarget, Layout } from "./format";
import { hasRoom, solve } from "./solve";
import type { Desk, Rect, Solved } from "./solve";

export interface Place {
  readonly target: DockTarget;
  readonly next: Layout;
  readonly rect: Rect;
}

/** How close to the desk's edge makes a new column there. */
const EDGE = 18;
/** Nearer an edge than this share of a panel splits it. */
const SPLIT = 0.28;

/** Every place with room for a panel, left to right, then down. */
export function placesFor(layout: Layout, id: PanelId, desk: Desk): Place[] {
  return movesFor(layout, id)
    .flatMap(({ target, next }) => {
      const solved = solve(next, { ...desk, maximized: null });
      const rect = solved.rects.get(id);
      return rect !== undefined && hasRoom(solved)
        ? [{ target, next, rect }]
        : [];
    })
    .sort(
      (a, b) =>
        a.rect.x - b.rect.x || a.rect.y - b.rect.y || a.rect.w - b.rect.w,
    );
}

/** The place nearest a rectangle: where moving with the keys starts. */
export function nearest(places: readonly Place[], from: Rect | null): number {
  if (from === null) return 0;
  const middle = (r: Rect): [number, number] => [r.x + r.w / 2, r.y + r.h / 2];
  const [x, y] = middle(from);
  const away = places.map(({ rect }) => {
    const [px, py] = middle(rect);
    return Math.hypot(px - x, py - y);
  });
  return away.indexOf(Math.min(...away));
}

/** The place under a point, or null where letting go would do nothing. */
export function placeAt(
  layout: Layout,
  solved: Solved,
  places: readonly Place[],
  id: PanelId,
  { x, y }: { x: number; y: number },
): Place | null {
  if (x < 0 || y < 0 || x > solved.width || y > solved.height) return null;
  const at = (target: DockTarget | null): Place | null => {
    const next = target === null ? null : dock(layout, id, target);
    if (target === null || next === null) return null;
    const place = places.find((p) => shapeOf(p.next) === shapeOf(next));
    // The same result can be reached from two sides: name it by the panel under the pointer.
    return place === undefined ? null : { ...place, target };
  };
  if (x < EDGE || x > solved.width - EDGE) {
    const place = at({ kind: "edge", side: x < EDGE ? "left" : "right" });
    if (place !== null) return place;
  }
  const cell = solved.cells.find(
    (c) => x >= c.x && x < c.x + c.w && y >= c.y && y < c.y + c.h,
  );
  if (cell === undefined || cell.state === "rail") return null;
  const others = (tabs: readonly PanelId[]): PanelId | undefined =>
    tabs.find((tab) => tab !== id);
  const ref = others(cell.tabs);
  const inColumn = others(
    layout.cols[cell.column]!.cells.flatMap((c) => c.tabs),
  );
  const [fx, fy] = [(x - cell.x) / cell.w, (y - cell.y) / cell.h];
  const edges = (
    [
      ["left", fx],
      ["right", 1 - fx],
      ["above", fy],
      ["below", 1 - fy],
    ] as const
  ).toSorted((a, b) => a[1] - b[1]);
  const split = (side: (typeof edges)[number][0]): DockTarget | null => {
    if (side === "left" || side === "right")
      return inColumn === undefined
        ? null
        : { kind: "column", ref: inColumn, side };
    return ref === undefined ? null : { kind: "row", ref, side };
  };
  const tab: DockTarget | null =
    ref === undefined ? null : { kind: "tab", ref };
  const tries =
    edges[0]![1] > SPLIT
      ? [tab, split(edges[0]![0]), split(edges[1]![0])]
      : [split(edges[0]![0]), tab, split(edges[1]![0])];
  for (const target of tries) {
    const place = at(target);
    if (place !== null) return place;
  }
  return null;
}
