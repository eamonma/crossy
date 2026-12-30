// Definitions in a component, from the store that asks for each entry once (@crossy/studio-desk).
import { useEffect, useMemo, useSyncExternalStore } from "react";
import type { DefinitionSource } from "@crossy/definitions";
import { createDefinitionStore } from "@crossy/studio-desk";
import type { DefinitionStore, KnownDefinitions } from "@crossy/studio-desk";

/** The definitions of some entries, asked for as they change. */
export function useDefinitions(
  source: DefinitionSource,
  letters: readonly string[],
): { readonly known: KnownDefinitions; readonly store: DefinitionStore } {
  const store = useMemo(() => createDefinitionStore(source), [source]);
  return { known: useKnownDefinitions(store, letters), store };
}
/** The same, from a store that others ask too. The letters are asked for when the list changes. */
export function useKnownDefinitions(
  store: DefinitionStore,
  letters: readonly string[],
): KnownDefinitions {
  const known = useSyncExternalStore(store.subscribe, store.read, store.read);
  const key = letters.join(" ");
  useEffect(() => store.want(key === "" ? [] : key.split(" ")), [store, key]);
  return known;
}
