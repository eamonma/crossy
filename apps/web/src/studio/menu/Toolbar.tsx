// The row of commands under the top bar, on a computer. Its middle follows what is selected: the
// cursor's square and entry, or the selected area. The Commands button brings it back once hidden.
import { useMemo } from "react";
import type { KeyboardEvent } from "react";
import { Cross2Icon } from "@radix-ui/react-icons";
import { Button } from "@/components/ui/button";
import type { MutableSource } from "../../grid/source";
import { isMacPlatform } from "../../shortcuts/chords";
import { keyText, rowOf, useActionsNow } from "../actions/rows";
import { whereIs } from "../actions/where";
import { words } from "../actions/words";
import type { ActionContext, StudioAction } from "../contracts";
import { ActionButton } from "./ActionButton";
import { AREA_BAR, pick } from "./menus";

const SQUARE = ["blackSquares.add", "blackSquares.remove"];
const ENTRY = [
  "fill.accept",
  "fill.words",
  "clues.write",
  "locks.entry",
  "fill.clearEntry",
  "autofill.around",
];
const GRID = ["autofill.grid", "autofill.stop", "blackSquares.symmetry"];

export function Toolbar({
  context,
  actions,
  losing,
  onHide,
  onAll,
}: {
  context: ActionContext;
  actions: readonly StudioAction[];
  losing: MutableSource<ReadonlySet<number>>;
  onHide: () => void;
  onAll: (from: HTMLElement) => void;
}) {
  useActionsNow(context);
  const mac = useMemo(() => isMacPlatform(navigator.userAgent), []);
  const { area } = whereIs(context);
  const groups = [
    ...(area === null
      ? [
          { name: words.tools.square, ids: SQUARE },
          { name: words.tools.entry, ids: ENTRY },
        ]
      : [{ name: words.tools.selection, ids: AREA_BAR }]),
    { name: words.tools.grid, ids: GRID },
  ]
    .map(({ name, ids }) => ({
      name,
      rows: pick(ids, actions, context).map((action) =>
        rowOf(action, context, actions),
      ),
    }))
    .filter(({ rows }) => rows.length > 0);
  const first = groups[0]?.rows[0]?.id;

  /** One stop for Tab, and arrows along it (the toolbar pattern). */
  const onKeyDown = (e: KeyboardEvent<HTMLElement>): void => {
    const all = [...e.currentTarget.querySelectorAll("button")];
    const at = all.indexOf(document.activeElement as HTMLButtonElement);
    const to = {
      ArrowRight: at + 1,
      ArrowLeft: at - 1 + all.length,
      Home: 0,
      End: all.length - 1,
    }[e.key];
    if (to === undefined || at < 0) return;
    e.preventDefault();
    all[to % all.length]?.focus();
  };

  return (
    <div
      role="toolbar"
      aria-label={words.tools.label}
      className="st-tools"
      onKeyDown={onKeyDown}
      onPointerDown={(e) => {
        // The grid keeps the keyboard: the command is about where its cursor is.
        if (e.target !== e.currentTarget) e.preventDefault();
      }}
    >
      <div className="st-tools-scroll">
        {groups.map(({ name, rows }) => (
          <div
            key={name}
            role="group"
            aria-label={name}
            className="st-tools-group"
          >
            <span className="st-caps" aria-hidden>
              {name}
            </span>
            {rows.map((row) => (
              <ActionButton
                key={row.id}
                row={row}
                context={context}
                losing={losing}
                tip="bottom"
                tabIndex={row.id === first ? 0 : -1}
              />
            ))}
          </div>
        ))}
      </div>
      <Button
        variant="ghost"
        size="lg"
        tabIndex={-1}
        onClick={(e) => onAll(e.currentTarget)}
      >
        {words.all}
        <kbd className="st-tools-key">
          {keyText({ key: "k", mod: true }, mac)}
        </kbd>
      </Button>
      <Button
        variant="ghost"
        size="icon-lg"
        tabIndex={-1}
        aria-label={words.hideToolbar}
        title={words.hideToolbar}
        onClick={onHide}
      >
        <Cross2Icon />
      </Button>
    </div>
  );
}
