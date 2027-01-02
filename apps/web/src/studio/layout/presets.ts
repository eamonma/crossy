// The layouts as they ship (design/studio/LANGUAGE.md, "Panels and layouts"). Four are the steps of
// making a puzzle, in the order people work, and share one frame: a list of where to go next on the
// left, the grid in the middle, the selected entry on the right. So the grid is in the same place in
// every step, and a step changes only the list and the tab in front. The others show more panels
// at once. A preset never changes: a person's version of one is kept beside it.
import { Copy } from "@crossy/copy/studio";
import type { KeyBinding, PanelId, PresetId, StepId } from "../contracts";
import { LAYOUT_VERSION } from "./format";
import type { Layout, LayoutColumn, PanelBook } from "./format";

export interface Preset {
  readonly id: PresetId;
  readonly name: string;
  readonly layout: Layout;
}
export interface Step extends Preset {
  readonly id: StepId;
}

const column = (...panels: PanelId[]): LayoutColumn => ({
  w: null,
  cells: panels.map((id) => ({ h: null, tabs: [id], on: id })),
});
const main = (id: PanelId): LayoutColumn => ({ ...column(id), main: true });
/** The selected entry: its words and its clue, one in front. */
const entry = (on: "fill" | "clues"): LayoutColumn => ({
  w: null,
  cells: [{ h: null, tabs: ["fill", "clues"], on }],
});
const preset = <Id extends PresetId>(id: Id, ...cols: LayoutColumn[]) => ({
  id,
  name: Copy.studio.layouts[id].name,
  layout: { v: LAYOUT_VERSION, from: id, cols } satisfies Layout,
});

/** The steps, in the order people work. */
export const STEPS: readonly Step[] = [
  preset("theme", column("themeEntries"), main("grid"), entry("fill")),
  preset("fill", column("todo"), main("grid"), entry("fill")),
  preset("clues", column("todo"), main("grid"), entry("clues")),
  preset("review", column("problems"), main("grid"), entry("clues")),
];
/** Look has the whole room and no layout, so it is a step and none of these. */
export type StepInRow = StepId | "look";
/** The steps as a maker sees them, left to right. Look stands before Review, which is where the work ends. */
export const stepRow = (look: boolean): readonly StepInRow[] =>
  STEPS.flatMap(({ id }): StepInRow[] =>
    look && id === "review" ? ["look", id] : [id],
  );
/**
 * The key that opens a step: the number of its place in the row, and none for what is not in the row. Everything that
 * says a step's key or answers to one asks here.
 *
 * A plain number is a letter to the grid, so a step takes Option or Alt with it. Option changes what the key types, so
 * it is known by its place.
 */
export function keyOfStep(id: string, look: boolean): KeyBinding | undefined {
  const key = String(1 + stepRow(look).findIndex((one) => one === id));
  return key === "0" ? undefined : { key, alt: true, code: `Digit${key}` };
}
/** The ones that show more panels at once. */
export const MORE_LAYOUTS: readonly Preset[] = [
  preset(
    "allFillTools",
    column("todo", "wordList"),
    main("grid"),
    column("fill", "statistics"),
  ),
  preset("allClueTools", column("grid", "fill"), main("clues")),
];
export const PRESETS: readonly Preset[] = [...STEPS, ...MORE_LAYOUTS];

export const isStep = (id: string): id is StepId =>
  STEPS.some((step) => step.id === id);
export const presetById = (id: string): Preset | undefined =>
  PRESETS.find((p) => p.id === id);

/** Where each panel's tab stands on a phone: the order of work, then what is looked at now and
 * then. */
const PHONE_ORDER: Readonly<Record<PanelId, number>> = {
  grid: 0,
  themeEntries: 1,
  fill: 2,
  todo: 3,
  clues: 4,
  problems: 5,
  wordList: 6,
  statistics: 7,
};

/**
 * The tabs a phone shows: every panel that has one, always. A layout is for a room where panels can
 * be moved, so it neither adds a tab nor takes one away.
 */
export const phoneTabs = (panels: PanelBook): PanelId[] =>
  [...panels.values()]
    .filter(({ id, phone }) => id !== "grid" && phone === "tab")
    .map(({ id }) => id)
    .sort((a, b) => PHONE_ORDER[a] - PHONE_ORDER[b]);
