// Which command a key asks for.
import type { ActionContext, KeyBinding, StudioAction } from "../contracts";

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
