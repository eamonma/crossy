// The theme as a small external store (design/settings/UX.md, "Appearance"). Three stored
// preferences: System keeps tracking the device's prefers-color-scheme live, Light and Dark are
// explicit. The painted theme is always light or dark. Beside it sits the palette (Studio or
// Crossy pink), a second store under its own key. Storage and the media query are injected
// so the rules run under node in tests; useTheme wires the browser's localStorage and matchMedia.
//
// Migration: the old binary toggle stored "light" or "dark" under the same key; both read back
// unchanged. Nothing stored (a first visit, or a browser that never touched the toggle) reads as
// System, which is what that browser already saw at load and now keeps seeing as the OS changes.

export type Theme = "light" | "dark";
export type ThemePreference = "system" | "light" | "dark";
/** The looks beside the mode, Studio (the default) first: the ids in vectors/themes/themes.json,
 *  pinned by src/themeVector.test.ts. Each paints light and dark. */
export const PALETTES = ["studio", "pink"] as const;
export type Palette = (typeof PALETTES)[number];

/** Where each choice persists. index.html's pre-paint script reads the same two keys. */
export const THEME_KEY = "crossy-theme";
export const PALETTE_KEY = "crossy-palette";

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
  return raw === "light" || raw === "dark" || raw === "system" ? raw : "system";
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

/** Read a stored palette. Anything not in PALETTES is the default look. */
export function parsePalette(raw: string | null): Palette {
  return PALETTES.find((palette) => palette === raw) ?? PALETTES[0];
}

export interface PaletteModel {
  getSnapshot(): Palette;
  subscribe(listener: () => void): () => void;
  setPalette(palette: Palette): void;
}

/** The palette as its own small store: stored under its own key, independent of the mode, so
 *  the quick light/dark toggle never touches it. */
export function createPaletteModel(storage: ThemeStorage): PaletteModel {
  let palette = parsePalette(safeGet(storage));
  const listeners = new Set<() => void>();
  return {
    getSnapshot: () => palette,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setPalette(next) {
      try {
        storage.set(next);
      } catch {
        // Private mode or blocked storage: keep the in-memory choice, skip persistence.
      }
      if (next === palette) return;
      palette = next;
      for (const listener of listeners) listener();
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
