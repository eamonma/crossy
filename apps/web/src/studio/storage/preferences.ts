// What a person chose for the Studio, kept on this device (INV-S13).
import { DEFAULT_PREFERENCES } from "../contracts";
import type { PreferenceStore, StudioPreferences } from "../contracts";
import { createListeners } from "../store/listeners";

export const PREFERENCES_KEY = "crossy-studio-preferences";

export function createPreferenceStore(
  storage: Pick<Storage, "getItem" | "setItem"> | null,
): PreferenceStore {
  const listeners = createListeners();
  let now: StudioPreferences = DEFAULT_PREFERENCES;
  try {
    const kept = JSON.parse(
      storage?.getItem(PREFERENCES_KEY) ?? "null",
    ) as Partial<StudioPreferences> | null;
    const read = (key: keyof StudioPreferences): boolean =>
      typeof kept?.[key] === "boolean" ? kept[key] : DEFAULT_PREFERENCES[key];
    now = {
      showDefinitions: read("showDefinitions"),
      showToolbar: read("showToolbar"),
      crudeWords: read("crudeWords"),
    };
  } catch {
    // Refused or damaged: the defaults.
  }
  return {
    read: () => now,
    subscribe: listeners.subscribe,
    set(change) {
      now = { ...now, ...change };
      try {
        storage?.setItem(PREFERENCES_KEY, JSON.stringify(now));
      } catch {
        // It holds for as long as the page is open.
      }
      listeners.tell();
    },
  };
}
