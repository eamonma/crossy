// Every panel the Studio has, in the order they are offered. A panel still being made is a named
// empty place, collapsed in the layouts that have it: give it its `Component` here and it opens.
import { Copy } from "@crossy/copy/studio";
import type { PanelDefinition, PanelId } from "../contracts";
import { laterPanel } from "../later";
import { panelBook } from "../layout/format";
import type { PanelBook, PanelFacts } from "../layout/format";
import { notBuilt } from "./NotBuilt";
import { Fill } from "./Fill";
import { Problems } from "./Problems";
import { Statistics } from "./Statistics";
import { ThemeEntries } from "./ThemeEntries";
import { Todo } from "./Todo";
import { WordList } from "./WordList";

type Rest = Omit<
  PanelDefinition,
  "id" | "title" | "tab" | "about" | "Component"
> &
  Partial<Pick<PanelDefinition, "Component">>;
const define = (id: PanelId, rest: Rest): PanelDefinition & PanelFacts => ({
  id,
  ...Copy.studio.panels[id],
  ...(rest.Component === undefined
    ? { Component: notBuilt(id), notReady: true }
    : { Component: rest.Component }),
  ...rest,
});

// To do, Theme entries, and Errors and warnings take turns left of the grid, one for each step. They
// have one least width, so the grid stands still from step to step in a narrow window too.
const LIST_WIDTH = 232;

export const PANELS: readonly (PanelDefinition & PanelFacts)[] = [
  define("fill", {
    minSize: [300, 240],
    idealSize: "wide",
    side: "right",
    phone: "tab",
    Component: Fill,
  }),
  define("todo", {
    minSize: [LIST_WIDTH, 160],
    idealSize: "narrow",
    side: "left",
    phone: "tab",
    Component: Todo,
  }),
  define("statistics", {
    minSize: [220, 180],
    idealSize: "narrow",
    side: "right",
    phone: "tab",
    Component: Statistics,
  }),
  define("clues", {
    minSize: [360, 240],
    idealSize: "wide",
    side: "right",
    phone: "tab",
    Component: laterPanel(() =>
      import("../clues/ClueEditor").then((file) => file.CluesPanel),
    ),
  }),
  define("problems", {
    minSize: [LIST_WIDTH, 200],
    idealSize: "narrow",
    side: "right",
    phone: "tab",
    Component: Problems,
  }),
  define("wordList", {
    minSize: [184, 200],
    idealSize: "narrow",
    side: "left",
    phone: "tab",
    Component: WordList,
  }),
  define("themeEntries", {
    minSize: [LIST_WIDTH, 240],
    idealSize: "wide",
    side: "left",
    phone: "tab",
    Component: ThemeEntries,
  }),
];

/** The grid is placed like a panel and is not one: it can't be closed, and the frame draws it. */
export const BOOK: PanelBook = panelBook([
  {
    id: "grid",
    minSize: [300, 300],
    idealSize: "wide",
    side: "right",
    phone: "none",
  },
  ...PANELS,
]);

export const panelTitle = (id: PanelId): string => Copy.studio.panels[id].title;
export const panelTab = (id: PanelId): string => Copy.studio.panels[id].tab;
