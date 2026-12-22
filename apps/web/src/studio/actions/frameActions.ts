// The commands the frame itself owns: undo and redo, the way a click works, and the layouts.
// Panels and tools add theirs through the same registry.
import { Copy } from "@crossy/copy/studio";
import type { StudioAction } from "../contracts";
import type { LayoutStore } from "../layout/layoutStore";
import { PRESETS } from "../layout/presets";
import { PANELS } from "../panels";
import { words as controls } from "./words";
import type { Timeline } from "./timeline";

const words = Copy.studio.actions;

export function frameActions({
  timeline,
  layouts,
  roomy,
  rename,
  allPuzzles,
  settings,
  autofillOptions,
  shortcuts,
}: {
  timeline: Timeline;
  layouts: LayoutStore;
  /** There is room to move panels: not a phone, where a layout does nothing. */
  roomy: () => boolean;
  rename: () => void;
  allPuzzles: () => void;
  /** Open the box of puzzle settings, of autofill's options, or the list of keys. */
  settings: () => void;
  autofillOptions: () => void;
  shortcuts: () => void;
}): StudioAction[] {
  return [
    {
      id: "history.undo",
      title: words.undo,
      group: "history",
      target: "grid",
      keys: [{ key: "z", mod: true }],
      enabled: () => timeline.canUndo() || words.nothingToUndo,
      run: () => timeline.undo(),
    },
    {
      id: "history.redo",
      title: words.redo,
      group: "history",
      target: "grid",
      keys: [
        { key: "z", mod: true, shift: true },
        { key: "y", mod: true },
      ],
      enabled: () => timeline.canRedo() || words.nothingToRedo,
      run: () => timeline.redo(),
    },
    {
      id: "tool.select",
      title: words.typeLetters,
      group: "blackSquares",
      target: "grid",
      enabled: () => true,
      checked: ({ studio }) => studio.session.read().tool === "select",
      run: ({ studio }) => studio.session.set({ tool: "select" }),
    },
    {
      id: "tool.blackSquares",
      title: words.addBlackSquares,
      group: "blackSquares",
      target: "grid",
      enabled: ({ studio }) => studio.read().editable || words.readOnly,
      checked: ({ studio }) => studio.session.read().tool === "blackSquares",
      run: ({ studio }) => studio.session.set({ tool: "blackSquares" }),
    },
    ...PRESETS.map(({ id, name, key }): StudioAction => ({
      id: `layout.use.${id}`,
      title: words.useLayout({ name }),
      group: "layout",
      target: "layout",
      // A plain number is a letter to the grid, so a step takes Option or Alt with it.
      ...(key !== undefined && {
        keys: [{ key, alt: true as const, code: `Digit${key}` }],
      }),
      applies: roomy,
      enabled: () => true,
      checked: ({ layout }) => layout.read().current === id,
      run: ({ layout }) => layout.select(id),
    })),
    ...PANELS.map(({ id, title }): StudioAction => ({
      id: `layout.show.${id}`,
      title: words.showPanel({ panel: title }),
      group: "layout",
      target: "layout",
      enabled: () => true,
      run: ({ layout }) => layout.show(id),
    })),
    {
      id: "layout.edit",
      title: Copy.studio.layout.edit,
      group: "layout",
      target: "layout",
      applies: roomy,
      enabled: () => true,
      checked: () => layouts.read().editing,
      run: () => layouts.edit(!layouts.read().editing),
    },
    {
      id: "layout.reset",
      title: Copy.studio.layout.reset,
      group: "layout",
      target: "layout",
      applies: roomy,
      enabled: ({ layout }) => layout.read().changed || words.unchanged,
      run: ({ layout }) => layout.reset(),
    },
    {
      id: "layout.toolbar",
      title: controls.toolbar,
      group: "layout",
      target: "layout",
      applies: roomy,
      enabled: () => true,
      checked: ({ services }) => services.preferences.read().showToolbar,
      run: ({ services: { preferences } }) =>
        preferences.set({ showToolbar: !preferences.read().showToolbar }),
    },
    {
      id: "puzzle.settings",
      title: controls.settings,
      group: "puzzle",
      target: "grid",
      keywords: ["size", "columns", "rows", "byline", "notes", "symmetry"],
      enabled: ({ studio }) => studio.read().editable || words.readOnly,
      run: settings,
    },
    {
      id: "autofill.options",
      title: Copy.studioWords.fill.options.title,
      group: "fill",
      target: "layout",
      keywords: ["minimum score", "crude words", "animation", "heat map"],
      enabled: () => true,
      run: autofillOptions,
    },
    {
      id: "puzzle.shortcuts",
      title: controls.shortcuts,
      group: "puzzle",
      target: "grid",
      keys: [{ key: "/", mod: true }],
      enabled: () => true,
      run: shortcuts,
    },
    {
      id: "puzzle.rename",
      title: words.rename,
      group: "puzzle",
      target: "grid",
      enabled: ({ studio }) => studio.read().editable || words.readOnly,
      run: rename,
    },
    {
      id: "puzzle.all",
      title: words.allPuzzles,
      group: "puzzle",
      target: "grid",
      enabled: () => true,
      run: allPuzzles,
    },
  ];
}
