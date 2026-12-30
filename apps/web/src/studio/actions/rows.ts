// An action as a menu, a bar or a list shows it now: its name, whether it can run, its key.
import { useSyncExternalStore } from "react";
import { useSource } from "../../grid/source";
import { keycaps } from "../../shortcuts/catalog";
import { usePreferences, useSession, useStudio } from "../contracts";
import type { ActionContext, KeyBinding, StudioAction } from "../contracts";
import { titleOf } from "@crossy/studio-desk";
import { words } from "./words";

export interface ActionRow {
  readonly action: StudioAction;
  readonly id: string;
  readonly title: string;
  /** The title where the place says what it acts on. */
  readonly short: string;
  /** Why it cannot run. */
  readonly reason: string | null;
  /** What it would take out. */
  readonly preview: string | null;
  readonly checked: boolean | undefined;
  readonly key: KeyBinding | undefined;
}

export function rowOf(
  action: StudioAction,
  context: ActionContext,
  actions: readonly StudioAction[],
): ActionRow {
  const can = action.enabled(context);
  const { short } = action;
  return {
    action,
    id: action.id,
    title: titleOf(action, context),
    short:
      short === undefined
        ? titleOf(action, context)
        : typeof short === "string"
          ? short
          : short(context),
    reason: can === true ? null : can,
    preview: can === true ? (action.preview?.(context) ?? null) : null,
    checked: action.checked?.(context),
    // A key another action has just now is not this one's to show.
    key: action.keys?.find((key) => holderOf(key, context, actions) === action),
  };
}

const sameKey = (a: KeyBinding, b: KeyBinding): boolean =>
  a.key === b.key && a.mod === b.mod && a.shift === b.shift && a.alt === b.alt;
const holderOf = (
  key: KeyBinding,
  context: ActionContext,
  actions: readonly StudioAction[],
): StudioAction | undefined =>
  actions.find(
    (action) =>
      action.keys?.some((other) => sameKey(other, key)) === true &&
      action.applies?.(context) !== false,
  );

/** Keys solving's list has no name for, or draws too small for a menu. */
const NAMED: Readonly<Record<string, string>> = {
  ".": words.keys.period,
  ContextMenu: words.keys.menuKey,
  Home: words.keys.home,
  End: words.keys.end,
};
/** The labels a key draws, one a keycap. */
export function capsOf(key: KeyBinding, mac: boolean): string[] {
  const caps = keycaps(key, mac);
  const name = NAMED[key.key];
  if (name !== undefined) caps.splice(-1, 1, name);
  if (key.alt !== true) return caps;
  // Option comes before Shift and after Control, as the menus of each system write it.
  const at = key.mod === true && !mac ? 1 : 0;
  return caps.toSpliced(at, 0, mac ? "⌥" : words.keys.alt);
}
/** A key on one line: ⇧⌘L on a Mac, Ctrl+Shift+L elsewhere. */
export const keyText = (key: KeyBinding, mac: boolean): string =>
  capsOf(key, mac).join(mac ? "" : "+");
/** The same beside a command, as a hint. Null where there is a finger and no keyboard to press it
 * on. */
export const keyHint = (
  key: KeyBinding | undefined,
  mac: boolean,
): string | null =>
  key === undefined || window.matchMedia("(pointer: coarse)").matches
    ? null
    : keyText(key, mac);

/** Render again whenever something an action reads has changed. */
export function useActionsNow({
  studio,
  services,
  layout,
}: ActionContext): void {
  useStudio(studio, (state) => state);
  useSession(studio.session, (state) => state);
  useSyncExternalStore(layout.subscribe, layout.read);
  usePreferences(services.preferences);
  useSyncExternalStore(services.ownWords.subscribe, services.ownWords.read);
  useSource(services.autofill.survey);
  // Not its progress, which changes many times a second and changes no command.
  useSource(services.autofill.run, (run) =>
    run.status === "ended" ? run : run.status,
  );
}
