// The theme as a small external store (design/settings/UX.md, "Appearance"). Three stored
// preferences: System keeps tracking the device's prefers-color-scheme live, Light and Dark are
// explicit. The painted theme is always light or dark. Beside it sit the palettes, one for the day
// and one for the night, chosen apart in a second store under their own keys. Storage and the media query are injected
// so the rules run under node in tests; useTheme wires the browser's localStorage and matchMedia.
//
// Migration: the old binary toggle stored "light" or "dark" under the same key; both read back
// unchanged. Nothing stored (a first visit, or a browser that never touched the toggle) reads as
// System, which is what that browser already saw at load and now keeps seeing as the OS changes.

export type Theme = "light" | "dark";
export type ThemePreference = "system" | "light" | "dark";
/** The looks beside the mode, Studio (the default) first: the ids in vectors/themes/themes.json,
 *  pinned by src/themeVector.test.ts. */
export const PALETTES = [
  "studio",
  "pink",
  "library",
  "blueprint",
  "straw",
  "umber",
  "oled",
  "dusk",
] as const;
export type Palette = (typeof PALETTES)[number];

const BOTH: readonly Theme[] = ["light", "dark"];
/** The modes each look offers (the vector's `modes`). OLED and Dusk are night looks only. */
export const PALETTE_MODES: Record<Palette, readonly Theme[]> = {
  studio: BOTH,
  pink: BOTH,
  library: BOTH,
  blueprint: BOTH,
  straw: BOTH,
  umber: BOTH,
  oled: ["dark"],
  dusk: ["dark"],
};
/** Looks carried but listed only once this browser has unlocked them (the vector's `hidden`). */
export const HIDDEN_PALETTES: readonly Palette[] = ["straw", "umber"];

/** Where each choice persists. index.html's pre-paint script reads the same keys. PALETTE_KEY is
 *  the one choice stored before day and night were picked apart: read, never written. */
export const THEME_KEY = "crossy-theme";
export const PALETTE_KEY = "crossy-palette";
export const DAY_PALETTE_KEY = "crossy-palette-day";
export const NIGHT_PALETTE_KEY = "crossy-palette-night";
export const UNLOCKED_KEY = "crossy-palettes-unlocked";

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

/** Read a stored palette for one mode. Anything not in PALETTES, or a look that does not offer
 *  the mode, is the default look. */
export function parsePalette(raw: string | null, mode: Theme): Palette {
  const found = PALETTES.find((palette) => palette === raw);
  return found !== undefined && PALETTE_MODES[found].includes(mode)
    ? found
    : PALETTES[0];
}

/** What a mode's picker lists: every look that offers it, in order, hidden ones once unlocked. */
export function palettesFor(mode: Theme, unlocked: boolean): Palette[] {
  return PALETTES.filter(
    (palette) =>
      PALETTE_MODES[palette].includes(mode) &&
      (unlocked || !HIDDEN_PALETTES.includes(palette)),
  );
}

export interface PaletteSnapshot {
  /** The day palette, painted in light. */
  readonly light: Palette;
  /** The night palette, painted in dark. */
  readonly dark: Palette;
  /** Whether this browser lists the hidden looks. A stored hidden look paints either way. */
  readonly unlocked: boolean;
}

export interface PaletteStorage {
  day: ThemeStorage;
  night: ThemeStorage;
  /** The single choice from before the split: read when a mode's own key is absent. */
  legacy: ThemeStorage;
  unlocked: ThemeStorage;
}

export interface PaletteModel {
  getSnapshot(): PaletteSnapshot;
  subscribe(listener: () => void): () => void;
  /** Choose the look for one mode. A look that does not offer the mode is refused. */
  setPalette(mode: Theme, palette: Palette): void;
  setUnlocked(unlocked: boolean): void;
}

/** The palettes as their own small store, independent of the mode, so the quick light/dark
 *  toggle never touches them. */
export function createPaletteModel(storage: PaletteStorage): PaletteModel {
  const legacy = safeGet(storage.legacy);
  let snapshot: PaletteSnapshot = {
    light: parsePalette(safeGet(storage.day) ?? legacy, "light"),
    dark: parsePalette(safeGet(storage.night) ?? legacy, "dark"),
    unlocked: safeGet(storage.unlocked) === "1",
  };
  const listeners = new Set<() => void>();
  function commit(next: PaletteSnapshot): void {
    if (
      next.light === snapshot.light &&
      next.dark === snapshot.dark &&
      next.unlocked === snapshot.unlocked
    )
      return;
    snapshot = next;
    for (const listener of listeners) listener();
  }
  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setPalette(mode, palette) {
      if (!PALETTE_MODES[palette].includes(mode)) return;
      safeSet(mode === "dark" ? storage.night : storage.day, palette);
      commit({ ...snapshot, [mode]: palette });
    },
    setUnlocked(unlocked) {
      safeSet(storage.unlocked, unlocked ? "1" : "0");
      commit({ ...snapshot, unlocked });
    },
  };
}

function safeSet(storage: ThemeStorage, value: string): void {
  try {
    storage.set(value);
  } catch {
    // Private mode or blocked storage: keep the in-memory choice, skip persistence.
  }
}

function safeGet(storage: ThemeStorage): string | null {
  try {
    return storage.get();
  } catch {
    return null;
  }
}
