// App-wide theme, stamped as data-theme on <html> (the mechanism the grid tokens and the dark
// @custom-variant both key off). One provider owns the state so a change on any surface (the
// Settings Appearance control, the account menu's quick toggle, the top bar) stays in sync.
// The rules live in themeModel.ts: System tracks prefers-color-scheme live, Light and Dark are
// explicit, and the quick toggle writes an explicit value. Display concern only.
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
  createThemeModel,
  type ColorSchemeQuery,
  type Theme,
  type ThemeModel,
  type ThemePreference,
  type ThemeStorage,
} from "./themeModel";

export type { Theme, ThemePreference } from "./themeModel";

interface ThemeValue {
  /** What is painted: always light or dark. */
  theme: Theme;
  /** What is stored: System, Light, or Dark. */
  preference: ThemePreference;
  setPreference: (p: ThemePreference) => void;
  /** Flip what is painted, stored as an explicit Light or Dark. */
  toggle: () => void;
}

const KEY = "crossy-theme";
const DARK_QUERY = "(prefers-color-scheme: dark)";

const browserStorage: ThemeStorage = {
  get: () => window.localStorage.getItem(KEY),
  set: (value) => window.localStorage.setItem(KEY, value),
};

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

const ThemeContext = createContext<ThemeValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [model] = useState<ThemeModel>(() =>
    typeof window === "undefined"
      ? inertModel()
      : createThemeModel(browserStorage, browserQuery()),
  );
  const { theme, preference } = useSyncExternalStore(
    model.subscribe,
    model.getSnapshot,
    model.getSnapshot,
  );

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  return createElement(
    ThemeContext.Provider,
    {
      value: {
        theme,
        preference,
        setPreference: model.setPreference,
        toggle: model.toggle,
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
    }
  );
}
