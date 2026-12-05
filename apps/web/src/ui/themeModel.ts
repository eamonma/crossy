// The theme as a small external store (design/settings/UX.md, "Appearance"). Three stored
// preferences: System keeps tracking the device's prefers-color-scheme live, Light and Dark are
// explicit. The painted theme is always light or dark. Storage and the media query are injected
// so the rules run under node in tests; useTheme wires the browser's localStorage and matchMedia.
//
// Migration: the old binary toggle stored "light" or "dark" under the same key; both read back
// unchanged. Nothing stored (a first visit, or a browser that never touched the toggle) reads as
// System, which is what that browser already saw at load and now keeps seeing as the OS changes.

export type Theme = "light" | "dark";
export type ThemePreference = "system" | "light" | "dark";

export interface ThemeSnapshot {
  readonly preference: ThemePreference;
  readonly theme: Theme;
}

/** Where the preference persists. Either call may throw (private mode, blocked storage). */
export interface ThemeStorage {
  get(): string | null;
  set(value: string): void;
}

/** The device's color scheme: whether it is dark now, and a way to hear it change. */
export interface ColorSchemeQuery {
  readonly matches: boolean;
  subscribe(cb: (dark: boolean) => void): () => void;
}

export interface ThemeModel {
  getSnapshot(): ThemeSnapshot;
  subscribe(listener: () => void): () => void;
  setPreference(preference: ThemePreference): void;
  /** The quick toggle: flip what is painted, stored as an explicit Light or Dark. */
  toggle(): void;
}

/** Read a stored value. Old light/dark values pass through; anything else is System. */
export function parseThemePreference(raw: string | null): ThemePreference {
  return raw === "light" || raw === "dark" || raw === "system"
    ? raw
    : "system";
}

/** What to paint for a preference, given whether the device is dark right now. */
export function resolveTheme(
  preference: ThemePreference,
  systemDark: boolean,
): Theme {
  if (preference === "system") return systemDark ? "dark" : "light";
  return preference;
}

export function createThemeModel(
  storage: ThemeStorage,
  query: ColorSchemeQuery,
): ThemeModel {
  let preference = parseThemePreference(safeGet(storage));
  let systemDark = query.matches;
  let snapshot: ThemeSnapshot = {
    preference,
    theme: resolveTheme(preference, systemDark),
  };
  const listeners = new Set<() => void>();
  let unsubscribeQuery: (() => void) | null = null;

  function update(): void {
    const theme = resolveTheme(preference, systemDark);
    if (snapshot.preference === preference && snapshot.theme === theme) return;
    snapshot = { preference, theme };
    for (const listener of listeners) listener();
  }

  function store(next: ThemePreference): void {
    preference = next;
    try {
      storage.set(next);
    } catch {
      // Private mode or blocked storage: keep the in-memory choice, skip persistence.
    }
    update();
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      // Listen to the device only while someone is listening to us.
      if (unsubscribeQuery === null) {
        unsubscribeQuery = query.subscribe((dark) => {
          systemDark = dark;
          update();
        });
        // The device may have changed between creation and the first listener.
        systemDark = query.matches;
        update();
      }
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0 && unsubscribeQuery !== null) {
          unsubscribeQuery();
          unsubscribeQuery = null;
        }
      };
    },
    setPreference(next) {
      systemDark = query.matches;
      store(next);
    },
    toggle() {
      store(snapshot.theme === "dark" ? "light" : "dark");
    },
  };
}

function safeGet(storage: ThemeStorage): string | null {
  try {
    return storage.get();
  } catch {
    return null;
  }
}
