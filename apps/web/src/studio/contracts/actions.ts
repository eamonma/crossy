// A command a person can run, from a key, a menu, the toolbar or the command menu. All four read
// one registry, so a command is written once, with one name and one reason when it cannot run.
import type { StudioServices } from "./panel";
import type { LayoutControls } from "./layout";
import type { StudioStore } from "./store";

/** Menus list groups in this order. */
export type ActionGroup =
  | "history"
  | "fill"
  | "blackSquares"
  | "locks"
  | "clues"
  | "words"
  | "marks"
  | "select"
  | "layout"
  | "puzzle";

/** What it acts on, so a menu opened on a square lists what applies to one. */
export type ActionTarget = "square" | "entry" | "area" | "grid" | "layout";

export interface KeyBinding {
  /** `KeyboardEvent.key`, lower case for a letter: "z", "Enter", ".". */
  readonly key: string;
  /** Command on a Mac, Control elsewhere. */
  readonly mod?: true;
  readonly shift?: true;
  readonly alt?: true;
}

export interface ActionContext {
  readonly studio: StudioStore;
  readonly services: StudioServices;
  readonly layout: LayoutControls;
  /** What a menu was opened on. Absent: the cursor's square, its entry, and the selected area. */
  readonly squares?: readonly number[];
}

export interface StudioAction {
  /** Stable: "history.undo". */
  readonly id: string;
  /** A verb and an object: "Lock entry". A function when the name depends on where you are:
   * "Unlock entry" on a locked one. */
  readonly title: string | ((context: ActionContext) => string);
  readonly group: ActionGroup;
  readonly target: ActionTarget;
  /** Other words people search for. */
  readonly keywords?: readonly string[];
  readonly keys?: readonly KeyBinding[];
  /** False leaves it out of every list: it has nothing to do with what is there, as "Remove black
   * square" has nothing to do with a letter. Absent: it always belongs. */
  applies?(context: ActionContext): boolean;
  /** True, or a sentence saying why not. */
  enabled(context: ActionContext): true | string;
  /** On or off, for an action that is a switch. */
  checked?(context: ActionContext): boolean;
  /** What it would remove, in words; null when nothing. */
  preview?(context: ActionContext): string | null;
  run(context: ActionContext): void;
}

export interface ActionRegistry {
  /** Add actions. The returned function takes them out again. */
  add(actions: readonly StudioAction[]): () => void;
  /** In group order, then the order added. The same array until something is added or removed. */
  list(): readonly StudioAction[];
  subscribe(listener: () => void): () => void;
}
