// The Studio's commands in the command menu: every one that belongs here now, with its key, and why
// one cannot run. Worked out afresh while the menu is open, and left alone while it is not, so
// typing in the grid never waits for a list nobody is looking at.
import { useMemo, useRef } from "react";
import { Copy } from "@crossy/copy/studio";
import { useCommands } from "../../commands/CommandMenuProvider";
import type { Command } from "../../commands/types";
import { isMacPlatform } from "../../shortcuts/chords";
import { GROUP_ORDER } from "../actions/registry";
import { keyHint, rowOf, useActionsNow } from "../actions/rows";
import type { ActionContext, StudioAction } from "../contracts";

export function CommandRows({
  context,
  actions,
  open,
}: {
  context: ActionContext;
  actions: readonly StudioAction[];
  open: boolean;
}) {
  useActionsNow(context);
  const mac = useMemo(() => isMacPlatform(navigator.userAgent), []);
  const last = useRef<readonly Command[] | null>(null);
  if (open || last.current === null)
    last.current = actions
      .filter((action) => action.applies?.(context) !== false)
      .map((action): Command => {
        const row = rowOf(action, context, actions);
        const key = keyHint(row.key, mac);
        return {
          id: row.id,
          label: row.title,
          group: {
            id: action.group,
            heading: Copy.studio.actions.group[action.group],
            rank: GROUP_ORDER.indexOf(action.group),
          },
          ...(action.keywords !== undefined && { keywords: action.keywords }),
          ...(key !== null && { shortcut: key }),
          ...(row.checked === true && { checked: true }),
          ...(row.reason !== null && { disabled: true, hint: row.reason }),
          // A row has room for "Removes 17 letters" and not for a sentence.
          ...(row.preview?.endsWith(".") === false && { hint: row.preview }),
          run: () => action.run(context),
        };
      });
  useCommands(last.current);
  return null;
}
