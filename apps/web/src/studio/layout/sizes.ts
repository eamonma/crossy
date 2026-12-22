// The sizes the four steps share. A step is the same frame with another list in it, so a list made
// wider in one is as wide in all of them, and the grid stands still from step to step. They are kept
// once, by what a column is for, and not in each step's own layout. Moving a panel to another place
// is a step's own, and changes nothing here. Pure.
import type { PanelId, StepId } from "../contracts";
import { readShare } from "./format";
import type { Layout, LayoutColumn, Share } from "./format";

/** `list`: where to go next, left of the grid as it ships. `entry`: the selected entry. */
export type Part = "list" | "entry";
export interface PartSize {
  readonly w: Share;
  /** Folded to a rail of names. */
  readonly shut: boolean;
}
/** A part that is not here has the size it ships with. */
export type StepSizes = Readonly<Partial<Record<Part, PartSize>>>;

const PARTS: readonly Part[] = ["list", "entry"];
const LIST: Readonly<Record<StepId, PanelId>> = {
  theme: "themeEntries",
  fill: "todo",
  clues: "todo",
  review: "problems",
};

/** The column that is a part of this step, wherever it has been moved. None when its panels are
 * closed, or stand in the column that takes the room left over. */
function columnFor(
  { cols }: Layout,
  step: StepId,
  part: Part,
): LayoutColumn | undefined {
  const holding = (id: PanelId): LayoutColumn | undefined =>
    cols.find(({ cells }) => cells.some(({ tabs }) => tabs.includes(id)));
  const entry = holding("fill") ?? holding("clues");
  const found = part === "entry" ? entry : holding(LIST[step]);
  return found?.main || (part === "list" && found === entry)
    ? undefined
    : found;
}
const sizeOf = (column: LayoutColumn | undefined): PartSize => ({
  w: column?.w ?? null,
  shut: column?.shut === true,
});

/** A step's layout with these sizes in it. */
export function withSizes(
  layout: Layout,
  step: StepId,
  shipped: Layout,
  sizes: StepSizes,
): Layout {
  const next = structuredClone(layout);
  for (const part of PARTS) {
    const column = columnFor(next, step, part);
    if (column === undefined) continue;
    const { w, shut } = sizes[part] ?? sizeOf(columnFor(shipped, step, part));
    column.w = w;
    // The grid is never folded away.
    if (shut && !column.cells.some(({ tabs }) => tabs.includes("grid")))
      column.shut = true;
    else delete column.shut;
  }
  return next;
}

/** The panels and where they are, whatever their sizes. */
const placesIn = ({ cols }: Layout): string =>
  JSON.stringify(cols.map(({ cells }) => cells.map(({ tabs }) => tabs)));

/**
 * The sizes once one step has gone from `was` to `now`. Only a size that changed is written over:
 * another tab may have set the rest since. A panel that moved brings no width along, because the
 * width belongs to the part.
 */
export function sizesAfter(
  was: Layout,
  now: Layout,
  step: StepId,
  shipped: Layout,
  sizes: StepSizes,
): StepSizes {
  const moved = placesIn(was) !== placesIn(now);
  const next: Partial<Record<Part, PartSize>> = { ...sizes };
  for (const part of PARTS) {
    const column = columnFor(now, step, part);
    if (column === undefined) continue;
    const before = columnFor(was, step, part);
    const usual = sizeOf(columnFor(shipped, step, part));
    const kept = sizes[part] ?? usual;
    const size = sizeOf(column);
    const same = before && sizeOf(before);
    const w = moved || size.w === same?.w ? kept.w : size.w;
    const shut = size.shut === same?.shut ? kept.shut : size.shut;
    if (w === usual.w && shut === usual.shut) delete next[part];
    else next[part] = { w, shut };
  }
  return next;
}

/** Sizes from storage, made safe to use. */
export function readSizes(raw: unknown): StepSizes {
  const sizes: Partial<Record<Part, PartSize>> = {};
  if (typeof raw !== "object" || raw === null) return sizes;
  for (const part of PARTS) {
    const one = (raw as Record<string, unknown>)[part];
    if (typeof one !== "object" || one === null) continue;
    const { w, shut } = one as Record<string, unknown>;
    sizes[part] = { w: readShare(w), shut: shut === true };
  }
  return sizes;
}
