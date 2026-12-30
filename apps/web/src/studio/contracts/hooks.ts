// Reading the open puzzle in a component. The selector picks a part that keeps its identity, such
// as `(s) => s.view.entries`; a selector that builds a new object each call re-renders forever.
import { useSyncExternalStore } from "react";
import type {
  SessionState,
  SessionStore,
  StudioState,
  StudioStore,
} from "@crossy/studio-desk";
import type { PreferenceStore, StudioPreferences } from "./preferences";

export function useStudio<T>(
  store: Pick<StudioStore, "read" | "subscribe">,
  select: (state: StudioState) => T,
): T {
  const read = (): T => select(store.read());
  return useSyncExternalStore(store.subscribe, read, read);
}

export function useSession<T>(
  session: SessionStore,
  select: (state: SessionState) => T,
): T {
  const read = (): T => select(session.read());
  return useSyncExternalStore(session.subscribe, read, read);
}

export function usePreferences(store: PreferenceStore): StudioPreferences {
  return useSyncExternalStore(store.subscribe, store.read, store.read);
}
