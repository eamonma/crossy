// The layouts as they ship (design/studio/LANGUAGE.md, "Panels and layouts"). Four are the steps of
// making a puzzle, in the order people work, and share one frame: a list of where to go next on the
// left, the grid in the middle, the selected entry on the right. So the grid is in the same place in
// every step, and a step changes only the list and the tab in front. The others show more panels
// at once. A preset never changes: a person's version of one is kept beside it.
import { Copy } from "@crossy/copy/studio";
import type { PanelId, PresetId } from "../contracts";
import { LAYOUT_VERSION, collapsePanel, panelsIn } from "./format";
import type { Layout, LayoutColumn, PanelBook } from "./format";

export interface Preset {
  readonly id: PresetId;
  readonly name: string;
  /** What it is for. */
  readonly about: string;
  /** With Option or Alt, the number key that opens it. Steps only. */
  readonly key?: string;
  /** One of the steps, shown by name in the top bar. */
  readonly step: boolean;
  readonly layout: Layout;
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
function preset(
  id: PresetId,
  key: string | undefined,
  ...cols: LayoutColumn[]
): Preset {
  const { name, about } = Copy.studio.layouts[id];
  return {
    id,
    name,
    about,
    ...(key !== undefined && { key }),
    step: key !== undefined,
    layout: { v: LAYOUT_VERSION, from: id, cols },
  };
}

export const PRESETS: readonly Preset[] = [
  preset("theme", "1", column("themeEntries"), main("grid"), entry("fill")),
  preset("fill", "2", column("todo"), main("grid"), entry("fill")),
  preset("clues", "3", column("todo"), main("grid"), entry("clues")),
  preset("review", "4", column("problems"), main("grid"), entry("clues")),
  preset(
    "allFillTools",
    undefined,
    column("todo", "wordList"),
    main("grid"),
    column("fill", "statistics"),
  ),
  preset("allClueTools", undefined, column("grid", "fill"), main("clues")),
];
export const STEPS: readonly Preset[] = PRESETS.filter(({ step }) => step);
export const FIRST_LAYOUT: PresetId = "fill";
/** Layouts that were presets once, and the one that took each one's place. */
export const RETIRED: Readonly<Record<string, PresetId>> = {
  fillAndTodo: "fill",
};

export const presetById = (id: string): Preset | undefined =>
  PRESETS.find((p) => p.id === id);

/** A preset as it opens: panels still being made are collapsed to their names. */
export const asShipped = ({ layout }: Preset, panels: PanelBook): Layout =>
  panelsIn(layout)
    .filter((id) => panels.get(id)?.notReady === true)
    .reduce((next, id) => collapsePanel(next, id) ?? next, layout);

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
