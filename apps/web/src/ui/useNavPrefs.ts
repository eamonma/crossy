// Personal navigation preferences, per device and client-local (localStorage, the `crossy:`
// namespace the other client-local keys use). No wire call, no server state: these steer only
// where the local cursor lands after a keystroke. One provider owns the state so a change in
// Settings applies live everywhere (the game board reads the same context) without a reload.
// Storage failures (private mode, blocked storage) cost persistence only, never the in-memory
// choice, the same contract as useTheme.
import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useState,
  type ReactNode,
} from "react";
import {
  DEFAULT_NAV_PREFS,
  type EndOfWord,
  type NavPrefs,
} from "../input/prefs";

const SKIP_KEY = "crossy:nav:skip-filled";
const END_KEY = "crossy:nav:end-of-word";
const BACKSPACE_KEY = "crossy:nav:backspace-into-previous-word";

interface NavPrefsValue {
  readonly prefs: NavPrefs;
  readonly setSkipFilledInWord: (on: boolean) => void;
  readonly setEndOfWord: (value: EndOfWord) => void;
  readonly setBackspaceIntoPreviousWord: (on: boolean) => void;
}

/** A stored boolean: "1" or "0", anything else (absent included) keeps the default. */
function readFlag(key: string, fallback: boolean): boolean {
  const raw = window.localStorage.getItem(key);
  if (raw === "1") return true;
  if (raw === "0") return false;
  return fallback;
}

export function readStoredNavPrefs(): NavPrefs {
  if (typeof window === "undefined") return DEFAULT_NAV_PREFS;
  let { skipFilledInWord, endOfWord, backspaceIntoPreviousWord } =
    DEFAULT_NAV_PREFS;
  try {
    skipFilledInWord = readFlag(SKIP_KEY, skipFilledInWord);
    const end = window.localStorage.getItem(END_KEY);
    if (end === "next-clue" || end === "first-blank") endOfWord = end;
    backspaceIntoPreviousWord = readFlag(
      BACKSPACE_KEY,
      backspaceIntoPreviousWord,
    );
  } catch {
    // Blocked storage: fall back to the web defaults.
  }
  return { skipFilledInWord, endOfWord, backspaceIntoPreviousWord };
}

function write(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Private mode or blocked storage: keep the in-memory choice, skip persistence.
  }
}

const NavPrefsContext = createContext<NavPrefsValue | null>(null);

export function NavPrefsProvider({ children }: { children: ReactNode }) {
  const [prefs, setPrefs] = useState<NavPrefs>(readStoredNavPrefs);

  const setSkipFilledInWord = useCallback((on: boolean) => {
    setPrefs((cur) => ({ ...cur, skipFilledInWord: on }));
    write(SKIP_KEY, on ? "1" : "0");
  }, []);

  const setEndOfWord = useCallback((value: EndOfWord) => {
    setPrefs((cur) => ({ ...cur, endOfWord: value }));
    write(END_KEY, value);
  }, []);

  // No Settings control yet (a follow-up adds the toggle); the setter is the contract it binds.
  const setBackspaceIntoPreviousWord = useCallback((on: boolean) => {
    setPrefs((cur) => ({ ...cur, backspaceIntoPreviousWord: on }));
    write(BACKSPACE_KEY, on ? "1" : "0");
  }, []);

  return createElement(
    NavPrefsContext.Provider,
    {
      value: {
        prefs,
        setSkipFilledInWord,
        setEndOfWord,
        setBackspaceIntoPreviousWord,
      },
    },
    children,
  );
}

/** Read the shared navigation prefs. Safe outside a provider: returns the defaults with no-op
 * setters, so a surface that renders without the provider still behaves like an unset browser. */
export function useNavPrefs(): NavPrefsValue {
  return (
    useContext(NavPrefsContext) ?? {
      prefs: DEFAULT_NAV_PREFS,
      setSkipFilledInWord: () => {},
      setEndOfWord: () => {},
      setBackspaceIntoPreviousWord: () => {},
    }
  );
}
