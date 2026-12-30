// The one list of commands, in the order menus have them.
import type { ActionGroup, DeskAction, DeskRegistry } from "../contracts";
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

export function createActionRegistry<
  Action extends { readonly id: string; readonly group: ActionGroup },
>(): DeskRegistry<Action> {
  const listeners = createListeners();
  const added = new Set<readonly Action[]>();
  let list: readonly Action[] = [];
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

export const titleOf = <Context>(
  action: Pick<DeskAction<Context>, "title">,
  context: Context,
): string =>
  typeof action.title === "string" ? action.title : action.title(context);
