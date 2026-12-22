// The layouts as they ship (design/studio/LANGUAGE.md, "Panels and layouts"), named for the step
// they serve. A preset never changes: a person's version of one is kept beside it.
import { Copy } from "@crossy/copy/studio";
import type { PanelId, PresetId } from "../contracts";
import { LAYOUT_VERSION, collapsePanel, panelsIn } from "./format";
import type { Layout, LayoutColumn, PanelBook } from "./format";

export interface Preset {
  readonly id: PresetId;
  readonly name: string;
  /** What it is for. */
  readonly about: string;
  /** The number key that opens it. */
  readonly key: string;
  readonly layout: Layout;
}

const column = (...panels: PanelId[]): LayoutColumn => ({
  w: null,
  cells: panels.map((id) => ({ h: null, tabs: [id], on: id })),
});
const main = (id: PanelId): LayoutColumn => ({ ...column(id), main: true });
function preset(id: PresetId, key: string, ...cols: LayoutColumn[]): Preset {
  const { name, about } = Copy.studio.layouts[id];
  return {
    id,
    name,
    about,
    key,
    layout: { v: LAYOUT_VERSION, from: id, cols },
  };
}

export const PRESETS: readonly Preset[] = [
  preset("theme", "1", column("themeEntries"), main("grid")),
  preset("fill", "2", main("grid"), column("fill")),
  preset("fillAndTodo", "3", column("todo"), main("grid"), column("fill")),
  preset(
    "allFillTools",
    "4",
    column("todo", "wordList"),
    main("grid"),
    column("fill", "statistics"),
  ),
  preset("clues", "5", column("grid", "fill"), main("clues")),
  preset("review", "6", main("grid"), column("problems", "fill")),
];
export const FIRST_LAYOUT: PresetId = "theme";

export const presetById = (id: string): Preset | undefined =>
  PRESETS.find((p) => p.id === id);

/** A preset as it opens: panels still being made are collapsed to their names. */
export const asShipped = ({ layout }: Preset, panels: PanelBook): Layout =>
  panelsIn(layout)
    .filter((id) => panels.get(id)?.notReady === true)
    .reduce((next, id) => collapsePanel(next, id) ?? next, layout);

/** Where each panel's tab stands on a phone: filling and clues first, then what is looked at now and
 * then. */
const PHONE_ORDER: Readonly<Record<PanelId, number>> = {
  grid: 0,
  fill: 1,
  clues: 2,
  themeEntries: 3,
  todo: 4,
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
