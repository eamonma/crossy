// The command menu: ⌘K on a Mac, Ctrl+K elsewhere, from anywhere it is mounted (the signed-in
// shell), or the sidebar's entry (CommandMenuEntry). cmdk owns the search, the selection and the
// arrow keys; Radix's Dialog owns the focus trap. This file lists the registry's commands by
// group, pushes a command's nested page (a searchable page's rows also answer a search typed on
// the first page, mounted only while something is typed), and on close hands focus back to where the opener left
// it (a Dialog returns it to its trigger, and the chord has none: the chord hands over whatever
// had focus, the entry hands over itself), then runs the chosen handler, so a command that moves
// focus (a clue jump) keeps it.
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { defaultFilter } from "cmdk";
import { ChevronLeftIcon, ChevronRightIcon } from "@radix-ui/react-icons";
import { Copy } from "@crossy/copy/web";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut,
} from "@/components/ui/command";
import { useCommandMenu, useCommandRegistry } from "./CommandMenuProvider";
import { isCommandMenuKey, isMacPlatform } from "./hotkey";
import type {
  Command as MenuCommand,
  CommandFilter,
  CommandGroup as MenuGroup,
  PageItem,
} from "./types";

const NONE: readonly MenuCommand[] = [];
const noSubscription = (): (() => void) => () => {};
const noCommands = (): readonly MenuCommand[] => NONE;

/** cmdk's own match over the label and keywords only; a row's value is its id, never searched. */
const byLabel: CommandFilter = (_value, search, keywords) =>
  defaultFilter("", search, keywords);

/** Groups in rank order, then in the order their first command arrived. */
function grouped(
  commands: readonly MenuCommand[],
): { group: MenuGroup; commands: MenuCommand[] }[] {
  const groups = new Map<
    string,
    { group: MenuGroup; commands: MenuCommand[] }
  >();
  for (const command of commands) {
    const entry = groups.get(command.group.id);
    if (entry === undefined)
      groups.set(command.group.id, {
        group: command.group,
        commands: [command],
      });
    else entry.commands.push(command);
  }
  return [...groups.values()].sort((a, b) => a.group.rank - b.group.rank);
}

function Row({
  row,
  tag,
  nested = false,
  onSelect,
}: {
  row: MenuCommand | PageItem;
  tag?: string | undefined;
  nested?: boolean;
  onSelect: () => void;
}) {
  return (
    <CommandItem
      value={row.id}
      keywords={[row.label, ...(row.keywords ?? [])]}
      disabled={row.disabled === true}
      checked={row.checked === true}
      onSelect={onSelect}
    >
      {row.icon}
      {tag !== undefined && (
        <span className="w-7 shrink-0 font-mono text-caption text-text-muted tabular-nums">
          {tag}
        </span>
      )}
      <span className="min-w-0 flex-1 truncate">{row.label}</span>
      {row.hint !== undefined && <CommandShortcut>{row.hint}</CommandShortcut>}
      {row.shortcut !== undefined && (
        <CommandShortcut>{row.shortcut}</CommandShortcut>
      )}
      {nested && <ChevronRightIcon aria-hidden />}
    </CommandItem>
  );
}

export function CommandMenu() {
  const registry = useCommandRegistry();
  const commands = useSyncExternalStore(
    registry?.subscribe ?? noSubscription,
    registry?.snapshot ?? noCommands,
    registry?.snapshot ?? noCommands,
  );
  // Open state lives in the provider, so the sidebar's entry opens this same menu.
  const { open, openMenu, setOpen, returnTo } = useCommandMenu();
  const [pageOf, setPageOf] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  // The handler to run once the dialog has closed and handed focus back.
  const pending = useRef<(() => void) | null>(null);
  const mac = useMemo(
    () =>
      typeof navigator !== "undefined" && isMacPlatform(navigator.userAgent),
    [],
  );

  // Every open starts fresh on the first page with an empty search (the render-phase
  // adjustment pattern, so the first frame already shows it).
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setPageOf(null);
      setSearch("");
    }
  }

  // Capture phase on the window, so the chord is taken before anything else sees it: the board
  // never types a K and never moves its cursor.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (!isCommandMenuKey(e, mac)) return;
      e.preventDefault();
      e.stopPropagation();
      if (open) setOpen(false);
      else
        openMenu(
          document.activeElement instanceof HTMLElement
            ? document.activeElement
            : null,
        );
    };
    window.addEventListener("keydown", onKeyDown, { capture: true });
    return () =>
      window.removeEventListener("keydown", onKeyDown, { capture: true });
  }, [mac, open, openMenu, setOpen]);

  // Let each listed command start what its handler will need, once per open.
  useEffect(() => {
    if (!open) return;
    for (const command of registry?.snapshot() ?? NONE) command.prepare?.();
  }, [open, registry]);

  // The open page follows the live command, so its rows stay current while it is open and the
  // page falls back to the first one if its surface leaves.
  const page = useMemo(() => {
    if (pageOf === null) return null;
    return commands.find((c) => c.id === pageOf)?.page ?? null;
  }, [commands, pageOf]);

  const run = useCallback(
    (handler: () => void) => {
      pending.current = handler;
      setOpen(false);
    },
    [setOpen],
  );

  const openPage = useCallback((id: string) => {
    setPageOf(id);
    setSearch("");
  }, []);

  const leavePage = useCallback(() => {
    setPageOf(null);
    setSearch("");
  }, []);

  return (
    <CommandDialog
      open={open}
      onOpenChange={setOpen}
      title={Copy.command.title}
      description={Copy.command.description}
      // Focus goes home first; the handler runs right after, so a command that moves focus has
      // the last word.
      onCloseAutoFocus={(e) => {
        e.preventDefault();
        const home = returnTo.current;
        returnTo.current = null;
        if (home?.isConnected === true) home.focus({ preventScroll: true });
        const handler = pending.current;
        pending.current = null;
        handler?.();
      }}
    >
      <Command
        // Keyed by page so cmdk's selection starts at the top of each list.
        key={page?.id ?? "root"}
        loop
        filter={page?.filter ?? byLabel}
        onKeyDown={(e) => {
          if (e.key === "Backspace" && search === "" && page !== null) {
            e.preventDefault();
            leavePage();
          }
        }}
      >
        <CommandInput
          // The page's key remounts the field, so it takes focus back on every page.
          autoFocus
          value={search}
          onValueChange={setSearch}
          placeholder={page?.placeholder ?? Copy.command.placeholder}
          leading={
            page === null ? undefined : (
              <button
                type="button"
                onClick={leavePage}
                aria-label={Copy.command.back}
                className="-ml-1 inline-flex size-5 shrink-0 items-center justify-center rounded-2 text-text-subtle hover:bg-fill-quiet hover:text-text focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-none"
              >
                <ChevronLeftIcon />
              </button>
            )
          }
        />
        <CommandList>
          <CommandEmpty>{Copy.command.empty}</CommandEmpty>
          {page === null
            ? grouped(commands).map(({ group, commands: rows }) => (
                <CommandGroup key={group.id} heading={group.heading}>
                  {rows.map((c) => (
                    <Row
                      key={c.id}
                      row={c}
                      nested={c.page !== undefined}
                      onSelect={() => {
                        if (c.page !== undefined) openPage(c.id);
                        else run(c.run);
                      }}
                    />
                  ))}
                  {search !== "" &&
                    rows.flatMap((c) =>
                      c.page?.searchable === true
                        ? c.page.items.map((item) => (
                            <Row
                              key={item.id}
                              row={item}
                              tag={item.tag}
                              onSelect={() => run(item.run)}
                            />
                          ))
                        : [],
                    )}
                </CommandGroup>
              ))
            : page.items.map((item) => (
                <Row
                  key={item.id}
                  row={item}
                  tag={item.tag}
                  onSelect={() => run(item.run)}
                />
              ))}
        </CommandList>
      </Command>
    </CommandDialog>
  );
}
