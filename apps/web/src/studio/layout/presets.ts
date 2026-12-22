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
  /** The tabs under the grid on a phone, in order. */
  readonly phone: readonly PanelId[];
}

const column = (...panels: PanelId[]): LayoutColumn => ({
  w: null,
  cells: panels.map((id) => ({ h: null, tabs: [id], on: id })),
});
const main = (id: PanelId): LayoutColumn => ({ ...column(id), main: true });
function preset(
  id: PresetId,
  key: string,
  phone: readonly PanelId[],
  ...cols: LayoutColumn[]
): Preset {
  const { name, about } = Copy.studio.layouts[id];
  return {
    id,
    name,
    about,
    key,
    phone,
    layout: { v: LAYOUT_VERSION, from: id, cols },
  };
}

export const PRESETS: readonly Preset[] = [
  preset(
    "theme",
    "1",
    ["themeEntries", "fill"],
    column("themeEntries"),
    main("grid"),
  ),
  preset("fill", "2", ["fill"], main("grid"), column("fill")),
  preset(
    "fillAndTodo",
    "3",
    ["fill", "todo"],
    column("todo"),
    main("grid"),
    column("fill"),
  ),
  preset(
    "allFillTools",
    "4",
    ["fill", "statistics", "todo", "wordList"],
    column("todo", "wordList"),
    main("grid"),
    column("fill", "statistics"),
  ),
  preset(
    "clues",
    "5",
    ["clues", "fill"],
    column("grid", "fill"),
    main("clues"),
  ),
  preset(
    "review",
    "6",
    ["problems", "fill", "clues"],
    main("grid"),
    column("problems", "fill"),
  ),
];
export const FIRST_LAYOUT: PresetId = "theme";

export const presetById = (id: string): Preset | undefined =>
  PRESETS.find((p) => p.id === id);

/** A preset as it opens: panels still being made are collapsed to their names. */
export const asShipped = ({ layout }: Preset, panels: PanelBook): Layout =>
  panelsIn(layout)
    .filter((id) => panels.get(id)?.notReady === true)
    .reduce((next, id) => collapsePanel(next, id) ?? next, layout);

/**
 * The tabs a phone shows for a layout: those of the preset it started from, in the preset's order,
 * then any panel added on a computer. Closing a panel on a computer does not take its tab away.
 */
export function phoneTabs(layout: Layout, panels: PanelBook): PanelId[] {
  const own = presetById(layout.from)?.phone ?? [];
  const main = layout.cols.findIndex((c) => c.main);
  const inReadingOrder = [
    ...layout.cols.slice(main + 1),
    ...layout.cols.slice(0, main + 1),
  ];
  return [
    ...new Set([...own, ...panelsIn({ ...layout, cols: inReadingOrder })]),
  ].filter((id) => id !== "grid" && panels.get(id)?.phone === "tab");
}
