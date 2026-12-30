// A command a person can run. Every way to run one reads one registry, so a command is written once,
// with one name and one reason when it cannot run.
import type { AutofillSession } from "./autofill";
import type { OwnWordsStore } from "./preferences";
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

/** An action reads where the maker is from the session: the cursor's square, its entry, the selected
 * area. A menu moves the cursor before it opens, so the two always agree. */
export interface DeskContext {
  readonly studio: StudioStore;
  readonly services: DeskServices;
  readonly layout: Screens;
}

/** What the commands reach beside the puzzle itself. */
export interface DeskServices {
  readonly autofill: AutofillSession;
  readonly ownWords: OwnWordsStore;
  readonly newId: () => string;
}
/** Where words that fit are listed, and where clues are written. */
export interface Screens {
  /** Bring it on screen, and move the keyboard to its first field when that is asked for. */
  show(panel: "fill" | "clues", focus?: "field"): void;
}

export interface DeskAction<Context = DeskContext> {
  /** Stable: "history.undo". */
  readonly id: string;
  /** A verb and an object: "Lock entry". A function when the name depends on where you are:
   * "Unlock entry" on a locked one. */
  readonly title: string | ((context: Context) => string);
  /** The title where the place already says what it acts on, as on the bar beside a selected area:
   * "Lock". */
  readonly short?: string | ((context: Context) => string);
  readonly group: ActionGroup;
  readonly target: ActionTarget;
  /** Other words people search for. */
  readonly keywords?: readonly string[];
  /** False leaves it out of every list: it has nothing to do with what is there, as "Remove black
   * square" has nothing to do with a letter. Absent: it always belongs. */
  applies?(context: Context): boolean;
  /** True, or a sentence saying why not. */
  enabled(context: Context): true | string;
  /** On or off, for an action that is a switch. */
  checked?(context: Context): boolean;
  /** What it would remove, in words; null when nothing. */
  preview?(context: Context): string | null;
  /** The squares whose letters it would take out. The grid fades them while it is pointed at. */
  loses?(context: Context): readonly number[];
  run(context: Context): void;
}

export interface DeskRegistry<
  Action extends { readonly id: string; readonly group: ActionGroup },
> {
  /** Add actions. The returned function takes them out again. */
  add(actions: readonly Action[]): () => void;
  /** In group order, then the order added. The same array until something is added or removed. */
  list(): readonly Action[];
  subscribe(listener: () => void): () => void;
}
