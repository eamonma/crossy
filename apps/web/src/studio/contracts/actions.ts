// A command as the website has it: the desk's (@crossy/studio-desk), with its keys. Keys, menus, the
// toolbar and the command menu all read one registry.
import type {
  DeskAction,
  DeskContext,
  DeskRegistry,
} from "@crossy/studio-desk";
import type { StudioServices } from "./panel";
import type { LayoutControls } from "./layout";

export type { ActionGroup, ActionTarget } from "@crossy/studio-desk";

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

export interface ActionContext extends DeskContext {
  readonly services: StudioServices;
  readonly layout: LayoutControls;
}

export interface StudioAction extends DeskAction<ActionContext> {
  /** Two actions may share a key when only one of them applies at a time: "." adds a black square
   * or removes one. The first that applies has it. */
  readonly keys?: readonly KeyBinding[];
}
export type ActionRegistry = DeskRegistry<StudioAction>;
