// The registry's provider, at the app root, and the hook a surface calls to contribute
// commands while it is mounted. The context carries only the registry, which never changes,
// so contributing never re-renders the contributor. Outside a provider the hook does nothing,
// so a surface works the same on pages with no menu.
import { createContext, useContext, useEffect, useId, useState } from "react";
import type { ReactNode } from "react";
import { createCommandRegistry } from "./registry";
import type { CommandRegistry } from "./registry";
import type { Command } from "./types";

const RegistryContext = createContext<CommandRegistry | null>(null);

export function CommandMenuProvider({ children }: { children: ReactNode }) {
  const [registry] = useState(createCommandRegistry);
  return <RegistryContext value={registry}>{children}</RegistryContext>;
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
