// The registry's provider, at the app root, and the hook a surface calls to contribute
// commands while it is mounted. The registry's context carries only the registry, which never
// changes, so contributing never re-renders the contributor. Outside a provider the hook does
// nothing, so a surface works the same on pages with no menu.
//
// The provider also owns whether the menu is open, in a context of its own, so every way in
// (the chord, the sidebar's entry) makes the same call and the menu knows where to hand focus
// back when it closes.
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ReactNode, RefObject } from "react";
import { createCommandRegistry } from "./registry";
import type { CommandRegistry } from "./registry";
import type { Command } from "./types";

const RegistryContext = createContext<CommandRegistry | null>(null);

/** Whether the menu is open, and the one way to open it. */
export interface CommandMenuState {
  open: boolean;
  /** Open the menu; when it closes, focus goes back to `returnTo` if it is still there. */
  openMenu: (returnTo: HTMLElement | null) => void;
  setOpen: (open: boolean) => void;
  /** Where focus goes when the menu closes. The menu reads and clears it. */
  returnTo: RefObject<HTMLElement | null>;
}

const OpenContext = createContext<CommandMenuState | null>(null);

function useMenuState(): CommandMenuState {
  const [open, setOpen] = useState(false);
  const returnTo = useRef<HTMLElement | null>(null);
  const openMenu = useCallback((to: HTMLElement | null) => {
    returnTo.current = to;
    setOpen(true);
  }, []);
  return useMemo(
    () => ({ open, openMenu, setOpen, returnTo }),
    [open, openMenu],
  );
}

export function CommandMenuProvider({ children }: { children: ReactNode }) {
  const [registry] = useState(createCommandRegistry);
  const menu = useMenuState();
  return (
    <RegistryContext value={registry}>
      <OpenContext value={menu}>{children}</OpenContext>
    </RegistryContext>
  );
}

/** The menu's open state; outside a provider, a private one, so a lone menu still works. */
export function useCommandMenu(): CommandMenuState {
  const shared = useContext(OpenContext);
  const own = useMenuState();
  return shared ?? own;
}

/** The registry the menu reads; null outside a provider. */
export function useCommandRegistry(): CommandRegistry | null {
  return useContext(RegistryContext);
}

/**
 * Contribute `commands` while the calling component is mounted. They leave with it. Scopes
 * list in the order they first mounted, so a surface that should list first mounts first.
 * Pass a memoized array where the inputs allow; a fresh array each render is correct, only
 * busier.
 */
export function useCommands(commands: readonly Command[]): void {
  const registry = useContext(RegistryContext);
  const scope = useId();
  useEffect(() => {
    registry?.set(scope, commands);
  }, [registry, scope, commands]);
  useEffect(() => () => registry?.remove(scope), [registry, scope]);
}

/** `useCommands` as an element, for placing a scope ahead of its siblings in the menu. */
export function Commands({ commands }: { commands: readonly Command[] }) {
  useCommands(commands);
  return null;
}
