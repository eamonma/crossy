// The commands about the whole puzzle: Undo, Redo, and whether a press types or draws black squares.
import type { DeskAction } from "../contracts";
import type { Timeline } from "./timeline";
import { frame as words } from "./words";

export function puzzleActions(timeline: Timeline): DeskAction[] {
  return [
    {
      id: "history.undo",
      title: words.undo,
      group: "history",
      target: "grid",
      enabled: () => timeline.canUndo() || words.nothingToUndo,
      run: () => timeline.undo(),
    },
    {
      id: "history.redo",
      title: words.redo,
      group: "history",
      target: "grid",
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
  ];
}
