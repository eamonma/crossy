// The one list of commands. Keys, menus, the toolbar and the command menu all read it.
import type {
  ActionContext,
  ActionGroup,
  ActionRegistry,
  KeyBinding,
  StudioAction,
} from "../contracts";
import { createListeners } from "../store/listeners";

export const GROUP_ORDER: readonly ActionGroup[] = [
  "history",
  "fill",
  "blackSquares",
  "locks",
  "clues",
  "words",
  "marks",
  "select",
  "layout",
  "puzzle",
];

export function createActionRegistry(): ActionRegistry {
  const listeners = createListeners();
  const added = new Set<readonly StudioAction[]>();
  let list: readonly StudioAction[] = [];
  function changed(): void {
    const all = [...added].flat();
    const ids = new Set(all.map((action) => action.id));
    if (ids.size !== all.length)
      throw new Error("two Studio actions share an id");
    list = GROUP_ORDER.flatMap((group) =>
      all.filter((action) => action.group === group),
    );
    listeners.tell();
  }
  return {
    add(actions) {
      added.add(actions);
      try {
        changed();
      } catch (error) {
        added.delete(actions);
        throw error;
      }
      return () => {
        if (added.delete(actions)) changed();
      };
    },
    list: () => list,
    subscribe: listeners.subscribe,
  };
}

export const titleOf = (
  action: StudioAction,
  context: ActionContext,
): string =>
  typeof action.title === "string" ? action.title : action.title(context);

type Press = Pick<
  KeyboardEvent,
  "key" | "metaKey" | "ctrlKey" | "shiftKey" | "altKey"
> &
  Partial<Pick<KeyboardEvent, "code">>;
/** ASCII only (INV-1). */
const lower = (key: string): string =>
  /^[A-Z]$/.test(key) ? String.fromCharCode(key.charCodeAt(0) + 32) : key;

export function matchesKey(
  press: Press,
  binding: KeyBinding,
  mac: boolean,
): boolean {
  const [mod, other] = mac
    ? [press.metaKey, press.ctrlKey]
    : [press.ctrlKey, press.metaKey];
  // A sign such as ! is typed with Shift on some keyboards and without it on others.
  const sign = /^[!-/:-@[-`{-~]$/.test(binding.key);
  return (
    (binding.code !== undefined
      ? press.code === binding.code
      : lower(press.key) === lower(binding.key)) &&
    mod === (binding.mod === true) &&
    !other &&
    (sign || press.shiftKey === (binding.shift === true)) &&
    press.altKey === (binding.alt === true)
  );
}

/** The action a key press asks for: the first with that key that applies here. */
export const actionForKey = (
  actions: readonly StudioAction[],
  press: Press,
  mac: boolean,
  context: ActionContext,
): StudioAction | undefined =>
  actions.find(
    (action) =>
      action.keys?.some((binding) => matchesKey(press, binding, mac)) ===
        true && action.applies?.(context) !== false,
  );
