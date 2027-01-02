// The commands of the frame: undo and redo and the way a click works, which are the desk's, and the
// layouts.
// Panels and tools add theirs through the same registry.
import { Copy } from "@crossy/copy/studio";
import type { KeyBinding, StudioAction } from "../contracts";
import type { LayoutStore } from "../layout/layoutStore";
import {
  MORE_LAYOUTS,
  keyOfStep,
  presetById,
  stepRow,
} from "../layout/presets";
import { PANELS } from "../panels";
import { words as controls } from "./words";
import { puzzleActions } from "@crossy/studio-desk";
import type { Timeline } from "@crossy/studio-desk";

const words = Copy.studio.actions;
const KEYS: Readonly<Record<string, readonly KeyBinding[]>> = {
  "history.undo": [{ key: "z", mod: true }],
  "history.redo": [
    { key: "z", mod: true, shift: true },
    { key: "y", mod: true },
  ],
};

export function frameActions({
  timeline,
  layouts,
  roomy,
  look,
  rename,
  allPuzzles,
  settings,
  exporting,
  autofillOptions,
  shortcuts,
}: {
  timeline: Timeline;
  layouts: LayoutStore;
  /** There is room to move panels: not a phone, where a layout does nothing. */
  roomy: () => boolean;
  /** The Look step: whether this maker has it, and whether it is open. */
  look: { has: () => boolean; open: () => boolean };
  rename: () => void;
  allPuzzles: () => void;
  /** Open the box of puzzle settings, of autofill's options, or the list of keys. */
  settings: () => void;
  /** Open the ways to take the puzzle out of the Studio. */
  exporting: () => void;
  autofillOptions: () => void;
  shortcuts: () => void;
}): StudioAction[] {
  return [
    ...puzzleActions(timeline).map((action) => ({
      ...action,
      ...(KEYS[action.id] !== undefined && { keys: KEYS[action.id]! }),
    })),
    ...[...stepRow(true), ...MORE_LAYOUTS.map(({ id }) => id)].map(
      (id): StudioAction => ({
        id: `layout.use.${id}`,
        group: "layout",
        target: "layout",
        // Read as it is asked for: whether a maker has Look is known after the page is there.
        get keys() {
          const key = keyOfStep(id, look.has());
          return key === undefined ? [] : [key];
        },
        enabled: () => true,
        ...(id === "look"
          ? {
              title: Copy.studioLook.show,
              applies: look.has,
              checked: look.open,
              run: ({ layout }) => layout.openLook?.(),
            }
          : {
              title: words.useLayout({ name: presetById(id)!.name }),
              applies: roomy,
              checked: ({ layout }) => layout.read().current === id,
              run: ({ layout }) => layout.select(id),
            }),
      }),
    ),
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
      id: "puzzle.export",
      title: Copy.studioFiles.export.show,
      group: "puzzle",
      target: "grid",
      keywords: ["file", "download", "puz", "ipuz", "pdf", "print", "answers"],
      enabled: () => true,
      run: exporting,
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
