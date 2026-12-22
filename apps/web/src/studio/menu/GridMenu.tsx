// The menu on the grid: by the pointer, or a sheet of larger rows on a phone. It names what it is
// about, lists that thing's commands with their keys, and ends with the way to every command.
// Pointing at one that takes letters out fades them on the grid.
import { useEffect, useMemo, useRef } from "react";
import type { ReactNode } from "react";
import { Copy } from "@crossy/copy/web";
import { CheckIcon } from "@radix-ui/react-icons";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";
import type { MutableSource } from "../../grid/source";
import { isMacPlatform } from "../../shortcuts/chords";
import { keyHint, rowOf, useActionsNow } from "../actions/rows";
import type { ActionRow } from "../actions/rows";
import { words } from "../actions/words";
import type {
  ActionContext,
  KeyBinding,
  MenuRequest,
  StudioAction,
} from "../contracts";
import { menuFor, menuName } from "./menus";

const NONE: ReadonlySet<number> = new Set();

export interface GridMenuProps {
  /** What was asked for. Null: closed. */
  request: MenuRequest | null;
  onClose: () => void;
  context: ActionContext;
  actions: readonly StudioAction[];
  form: "desktop" | "phone";
  /** The letters the grid fades. */
  losing: MutableSource<ReadonlySet<number>>;
  /** Give the grid the keyboard back. */
  focusGrid: () => void;
  onAll: () => void;
}

const ALL: KeyBinding = { key: "k", mod: true };
function Hint({ of, mac }: { of: KeyBinding | undefined; mac: boolean }) {
  const key = keyHint(of, mac);
  return key && <DropdownMenuShortcut>{key}</DropdownMenuShortcut>;
}

export function GridMenu(props: GridMenuProps) {
  const { request } = props;
  if (request === null) return null;
  // Another right click is another menu, at its own point.
  return (
    <Open key={`${request.x},${request.y}`} {...props} request={request} />
  );
}

function Open({
  request,
  onClose,
  context,
  actions,
  form,
  losing,
  focusGrid,
  onAll,
}: GridMenuProps & { request: MenuRequest }) {
  useActionsNow(context);
  const mac = useMemo(() => isMacPlatform(navigator.userAgent), []);
  useEffect(() => () => losing.set(NONE), [losing]);

  const name = menuName(context);
  const parts = menuFor(request, context, actions).map((part) =>
    part.map((action) => rowOf(action, context, actions)),
  );
  const point = ({ action, reason }: ActionRow): void =>
    losing.set(
      reason === null && action.loses !== undefined
        ? new Set(action.loses(context))
        : NONE,
    );
  /** Turning to the crossing entry leaves the menu open on it. */
  const stays = ({ id }: ActionRow): boolean => id === "select.switch";
  const choose = (row: ActionRow): void => {
    losing.set(NONE);
    row.action.run(context);
  };
  const props = { name, parts, point, stays, choose, mac, onClose, onAll };
  return form === "phone" ? (
    <PhoneMenu {...props} />
  ) : (
    <PointerMenu
      {...props}
      x={request.x}
      y={request.y}
      byKey={request.byKey === true}
      focusGrid={focusGrid}
      losing={losing}
    />
  );
}

interface Shown {
  name: ReturnType<typeof menuName>;
  parts: ActionRow[][];
  point: (row: ActionRow) => void;
  stays: (row: ActionRow) => boolean;
  choose: (row: ActionRow) => void;
  mac: boolean;
  onClose: () => void;
  onAll: () => void;
}

const spoken = (name: string, pattern: string | null): string =>
  words.menu.label({
    what: pattern === null ? name : `${name}, ${[...pattern].join(" ")}`,
  });

function PointerMenu({
  name,
  parts,
  point,
  stays,
  choose,
  mac,
  onClose,
  onAll,
  x,
  y,
  byKey,
  focusGrid,
  losing,
}: Shown & {
  x: number;
  y: number;
  byKey: boolean;
  focusGrid: () => void;
  losing: GridMenuProps["losing"];
}) {
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!byKey) return;
    // After the menu has taken the keyboard itself.
    const frame = requestAnimationFrame(() =>
      list.current
        ?.querySelector<HTMLElement>(
          '[role="menuitem"]:not([aria-disabled="true"])',
        )
        ?.focus(),
    );
    return () => cancelAnimationFrame(frame);
  }, [byKey]);
  return (
    // Not modal, so a right click elsewhere on the grid opens the menu there at once.
    <DropdownMenu
      open
      modal={false}
      onOpenChange={(open) => !open && onClose()}
    >
      <DropdownMenuTrigger asChild>
        <span className="st-menu-point" style={{ left: x, top: y }} />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        className="w-max max-w-88 min-w-60"
        // Beside the pointer, so near the foot of the window it slides up instead of being cut.
        side="right"
        align="start"
        sideOffset={2}
        collisionPadding={8}
        aria-label={spoken(name.title, name.pattern)}
        onContextMenu={(e) => e.preventDefault()}
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          // A command may have sent the keyboard to a panel.
          const held = document.activeElement;
          if (held === null || held === document.body) focusGrid();
        }}
      >
        <div ref={list} className="st-menu">
          <DropdownMenuLabel>
            <Name {...name} />
          </DropdownMenuLabel>
          {parts.map((part, i) => (
            <Part key={part[0]!.id} first={i === 0}>
              {part.map((row) => (
                <DropdownMenuItem
                  key={row.id}
                  textValue={row.title}
                  disabled={row.reason !== null}
                  onFocus={() => point(row)}
                  onBlur={() => losing.set(NONE)}
                  onSelect={(e) => {
                    if (stays(row)) e.preventDefault();
                    choose(row);
                  }}
                >
                  <span className="st-menu-text">
                    {row.title}
                    {(row.reason ?? row.preview) !== null && (
                      <span className="st-menu-note">
                        {row.reason ?? row.preview}
                      </span>
                    )}
                  </span>
                  {row.checked === true && <CheckIcon aria-hidden />}
                  <Hint of={row.key} mac={mac} />
                </DropdownMenuItem>
              ))}
            </Part>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={onAll}>
            <span className="st-menu-text">{words.all}</span>
            <Hint of={ALL} mac={mac} />
          </DropdownMenuItem>
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Name({ title, pattern, large }: Shown["name"] & { large?: true }) {
  return (
    <span className="st-menu-name" data-large={large}>
      <span>{title}</span>
      {pattern !== null && <span className="st-menu-pattern">{pattern}</span>}
    </span>
  );
}

function Part({ first, children }: { first: boolean; children: ReactNode }) {
  return (
    <>
      {!first && <DropdownMenuSeparator />}
      {children}
    </>
  );
}

function PhoneMenu({ name, parts, stays, choose, onClose, onAll }: Shown) {
  // The finger that opened it is still down: its lift is not a choice.
  const opened = useRef(performance.now());
  const settled = (): boolean => performance.now() - opened.current > 250;
  return (
    <Sheet open onOpenChange={(open) => !open && settled() && onClose()}>
      <SheetContent
        side="bottom"
        showCloseButton={false}
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <SheetTitle>
          <Name {...name} large />
        </SheetTitle>
        <SheetDescription className="sr-only">
          {spoken(name.title, name.pattern)}
        </SheetDescription>
        <div className="st-menu-rows">
          {parts.map((part) => (
            <ul key={part[0]!.id}>
              {part.map((row) => (
                <li key={row.id}>
                  <button
                    type="button"
                    className="st-menu-row"
                    disabled={row.reason !== null}
                    aria-pressed={row.checked}
                    onClick={() => {
                      if (!stays(row)) onClose();
                      choose(row);
                    }}
                  >
                    {row.title}
                    {(row.reason ?? row.preview) !== null && (
                      <span className="st-menu-note">
                        {row.reason ?? row.preview}
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          ))}
          <ul>
            <li>
              <button
                type="button"
                className="st-menu-row"
                onClick={() => {
                  onClose();
                  onAll();
                }}
              >
                {words.all}
              </button>
            </li>
            <li>
              <button type="button" className="st-menu-row" onClick={onClose}>
                {Copy.shell.close}
              </button>
            </li>
          </ul>
        </div>
      </SheetContent>
    </Sheet>
  );
}
