// The command registry: one list per mounted surface (a scope), read by the menu as one flat
// list in the order the scopes first registered. A scope keeps its place when its commands
// change, so a re-render never reshuffles the menu. Gated commands (`when: false`) never
// reach the menu. An external store, so a surface that re-registers on every render notifies
// only the menu, never itself.
import type { Command } from "./types";

export interface CommandRegistry {
  /** Register or replace a scope's commands. */
  set(scope: string, commands: readonly Command[]): void;
  /** Drop a scope and its commands. */
  remove(scope: string): void;
  subscribe(listener: () => void): () => void;
  /** Every live command, in scope order. The same array until something changes. */
  snapshot(): readonly Command[];
}

export function createCommandRegistry(): CommandRegistry {
  const scopes = new Map<string, readonly Command[]>();
  const listeners = new Set<() => void>();
  let cached: readonly Command[] | null = null;

  function changed(): void {
    cached = null;
    for (const listener of listeners) listener();
  }

  return {
    set(scope, commands) {
      if (scopes.get(scope) === commands) return;
      scopes.set(scope, commands);
      changed();
    },
    remove(scope) {
      if (!scopes.delete(scope)) return;
      changed();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    snapshot() {
      cached ??= [...scopes.values()].flat().filter((c) => c.when !== false);
      return cached;
    },
  };
}
