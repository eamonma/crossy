// App-wide theme, stamped as data-theme on <html> (the mechanism the grid tokens and the dark
// @custom-variant both key off). One provider owns the state so a change on any surface (the
// Settings Appearance control, the account menu's quick toggle, the top bar) stays in sync.
// The rules live in themeModel.ts: System tracks prefers-color-scheme live, Light and Dark are
// explicit, and the quick toggle writes an explicit value. The painted mode's palette (the day
// one in light, the night one in dark) is stamped beside it as data-palette, which TOKENS.md's
// palette blocks key on. index.html stamps
// both before first paint; this keeps them current after. Display concern only.
import {
  createContext,
  createElement,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  DAY_PALETTE_KEY,
  NIGHT_PALETTE_KEY,
  PALETTE_KEY,
  THEME_KEY,
  UNLOCKED_KEY,
  createPaletteModel,
  createThemeModel,
  type ColorSchemeQuery,
  type Palette,
  type PaletteModel,
  type PaletteSnapshot,
  type Theme,
  type ThemeModel,
  type ThemePreference,
  type ThemeStorage,
} from "./themeModel";

export type { Palette, Theme, ThemePreference } from "./themeModel";

interface ThemeValue {
  /** What is painted: always light or dark. */
  theme: Theme;
  /** What is stored: System, Light, or Dark. */
  preference: ThemePreference;
  setPreference: (p: ThemePreference) => void;
  /** Flip what is painted, stored as an explicit Light or Dark. */
  toggle: () => void;
  /** The look painted now: the day palette in light, the night palette in dark. */
  palette: Palette;
  /** Both choices and whether this browser lists the hidden looks. */
  palettes: PaletteSnapshot;
  /** Choose one mode's look. */
  setPalette: (mode: Theme, p: Palette) => void;
  setUnlocked: (unlocked: boolean) => void;
}

const DARK_QUERY = "(prefers-color-scheme: dark)";

function browserStorage(key: string): ThemeStorage {
  return {
    get: () => window.localStorage.getItem(key),
    set: (value) => window.localStorage.setItem(key, value),
  };
}

function browserQuery(): ColorSchemeQuery {
  const media = window.matchMedia(DARK_QUERY);
  return {
    get matches() {
      return media.matches;
    },
    subscribe(cb) {
      const onChange = (e: MediaQueryListEvent): void => cb(e.matches);
      media.addEventListener("change", onChange);
      return () => media.removeEventListener("change", onChange);
    },
  };
}

/** A model for non-browser renders (static markup in tests): light, System, nothing stored. */
function inertModel(): ThemeModel {
  return createThemeModel(
    { get: () => null, set: () => {} },
    { matches: false, subscribe: () => () => {} },
  );
}

const inertStorage = (): ThemeStorage => ({ get: () => null, set: () => {} });
const inertPalette = (): PaletteModel =>
  createPaletteModel({
    day: inertStorage(),
    night: inertStorage(),
    legacy: inertStorage(),
    unlocked: inertStorage(),
  });

const ThemeContext = createContext<ThemeValue | null>(null);
const STUDIO_BOTH: PaletteSnapshot = {
  light: "studio",
  dark: "studio",
  unlocked: false,
};

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [model] = useState<ThemeModel>(() =>
    typeof window === "undefined"
      ? inertModel()
      : createThemeModel(browserStorage(THEME_KEY), browserQuery()),
  );
  const [paletteModel] = useState<PaletteModel>(() =>
    typeof window === "undefined"
      ? inertPalette()
      : createPaletteModel({
          day: browserStorage(DAY_PALETTE_KEY),
          night: browserStorage(NIGHT_PALETTE_KEY),
          legacy: browserStorage(PALETTE_KEY),
          unlocked: browserStorage(UNLOCKED_KEY),
        }),
  );
  const { theme, preference } = useSyncExternalStore(
    model.subscribe,
    model.getSnapshot,
    model.getSnapshot,
  );

  const palettes = useSyncExternalStore(
    paletteModel.subscribe,
    paletteModel.getSnapshot,
    paletteModel.getSnapshot,
  );
  const palette = palettes[theme];

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  useEffect(() => {
    document.documentElement.setAttribute("data-palette", palette);
  }, [palette]);

  return createElement(
    ThemeContext.Provider,
    {
      value: {
        theme,
        preference,
        setPreference: model.setPreference,
        toggle: model.toggle,
        palette,
        palettes,
        setPalette: paletteModel.setPalette,
        setUnlocked: paletteModel.setUnlocked,
      },
    },
    children,
  );
}

/** Read the shared theme. Safe outside a provider (returns a no-op light default). */
export function useTheme(): ThemeValue {
  return (
    useContext(ThemeContext) ?? {
      theme: "light",
      preference: "system",
      setPreference: () => {},
      toggle: () => {},
      palette: "studio",
      palettes: STUDIO_BOTH,
      setPalette: () => {},
      setUnlocked: () => {},
    }
  );
}
