// The row of commands under the top bar, on a computer. It says what is selected, in the words the
// grid's own menu uses, then that thing's first commands and the way to the rest of them: the menu a
// right click opens. After them, what the grid itself is set to do: what a click means, and symmetry.
// A command for the whole grid is at the foot of the panel for its step, and is not here.
import { useMemo } from "react";
import type { KeyboardEvent } from "react";
import { ChevronDownIcon, Cross2Icon } from "@radix-ui/react-icons";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { MutableSource } from "../../grid/source";
import { isMacPlatform } from "../../shortcuts/chords";
import { keyHint, rowOf, useActionsNow } from "../actions/rows";
import { whereIs } from "../actions/where";
import { words } from "../actions/words";
import type { ActionContext, StudioAction } from "../contracts";
import { ToolSwitch } from "../editor/ToolSwitch";
import { ActionButton } from "./ActionButton";
import { AREA_BAR, menuName, pick } from "./menus";

/** The first commands of the grid's menu for each thing, in its order. */
const LETTER = ["fill.accept", "fill.clearEntry", "locks.entry"];
const EMPTY = ["autofill.around", "fill.why", "fill.clearEntry"];
const BLACK = ["blackSquares.remove"];
const GRID = ["blackSquares.symmetry"];

export function Toolbar({
  context,
  actions,
  losing,
  areaBar,
  onHide,
  onAll,
  onMore,
}: {
  context: ActionContext;
  actions: readonly StudioAction[];
  losing: MutableSource<ReadonlySet<number>>;
  /** The bar beside a selected area is on screen with its commands, so they are not here too. */
  areaBar: boolean;
  onHide: () => void;
  onAll: (from: HTMLElement) => void;
  /** Open the grid's menu for what is selected, under this button. */
  onMore: (from: HTMLElement) => void;
}) {
  useActionsNow(context);
  const mac = useMemo(() => isMacPlatform(navigator.userAgent), []);
  const allKey = keyHint({ key: "k", mod: true }, mac);
  const { area, is } = whereIs(context);
  const { title, pattern } = menuName(context);
  const ids =
    area !== null
      ? areaBar
        ? []
        : AREA_BAR
      : is === "black"
        ? BLACK
        : is === "letter"
          ? LETTER
          : EMPTY;
  const rows = pick(ids, actions, context).map((action) =>
    rowOf(action, context, actions),
  );
  const grid = pick(GRID, actions, context).map((action) =>
    rowOf(action, context, actions),
  );
  const more = area === null || !areaBar;
  const first = rows[0]?.id;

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
        <div role="group" aria-label={title} className="st-tools-group">
          <span className="st-tools-name">
            {title}
            {pattern !== null && (
              <span className="st-tools-letters">{pattern}</span>
            )}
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
          {more && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="lg"
                  tabIndex={first === undefined ? 0 : -1}
                  aria-haspopup="menu"
                  onClick={(e) => onMore(e.currentTarget)}
                >
                  {words.tools.more}
                  <ChevronDownIcon aria-hidden />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom" sideOffset={6}>
                {words.tools.moreAbout}
              </TooltipContent>
            </Tooltip>
          )}
        </div>
        <div
          role="group"
          aria-label={words.tools.grid}
          className="st-tools-group"
        >
          <span className="st-caps" aria-hidden>
            {words.tools.grid}
          </span>
          <ToolSwitch
            studio={context.studio}
            inToolbar={{ stop: first === undefined && !more }}
          />
          {grid.map((row) => (
            <ActionButton
              key={row.id}
              row={row}
              context={context}
              losing={losing}
              tip="bottom"
              tabIndex={-1}
            />
          ))}
        </div>
      </div>
      <Button
        variant="ghost"
        size="lg"
        tabIndex={-1}
        onClick={(e) => onAll(e.currentTarget)}
      >
        {words.all}
        {allKey !== null && <kbd className="st-tools-key">{allKey}</kbd>}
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
