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
  /** `KeyboardEvent.code`, for a key whose `key` changes with Option held: "Digit1". */
  readonly code?: string;
}

/** An action reads where the maker is from the session: the cursor's square, its entry, the selected
 * area. A menu moves the cursor before it opens, so the two always agree. */
export interface ActionContext {
  readonly studio: StudioStore;
  readonly services: StudioServices;
  readonly layout: LayoutControls;
}

export interface StudioAction {
  /** Stable: "history.undo". */
  readonly id: string;
  /** A verb and an object: "Lock entry". A function when the name depends on where you are:
   * "Unlock entry" on a locked one. */
  readonly title: string | ((context: ActionContext) => string);
  /** The title where the place already says what it acts on, as on the bar beside a selected area:
   * "Lock". */
  readonly short?: string | ((context: ActionContext) => string);
  readonly group: ActionGroup;
  readonly target: ActionTarget;
  /** Other words people search for. */
  readonly keywords?: readonly string[];
  /** Two actions may share a key when only one of them applies at a time: "." adds a black square
   * or removes one. The first that applies has it. */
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
  /** The squares whose letters it would take out. The grid fades them while it is pointed at. */
  loses?(context: ActionContext): readonly number[];
  run(context: ActionContext): void;
}

export interface ActionRegistry {
  /** Add actions. The returned function takes them out again. */
  add(actions: readonly StudioAction[]): () => void;
  /** In group order, then the order added. The same array until something is added or removed. */
  list(): readonly StudioAction[];
  subscribe(listener: () => void): () => void;
}
