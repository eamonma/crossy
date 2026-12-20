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
  navPrefsDefaultsFor,
  type EndOfWord,
  type NavPrefs,
  type SpaceBehavior,
} from "../input/prefs";

const SKIP_KEY = "crossy:nav:skip-filled";
const END_KEY = "crossy:nav:end-of-word";
const BACKSPACE_KEY = "crossy:nav:backspace-into-previous-word";
const SPACE_KEY = "crossy:nav:space";

interface NavPrefsValue {
  readonly prefs: NavPrefs;
  readonly setSkipFilledInWord: (on: boolean) => void;
  readonly setEndOfWord: (value: EndOfWord) => void;
  readonly setBackspaceIntoPreviousWord: (on: boolean) => void;
  readonly setSpace: (value: SpaceBehavior) => void;
}

/** A stored boolean: "1" or "0", anything else (absent included) keeps the default. */
function readFlag(key: string, fallback: boolean): boolean {
  const raw = window.localStorage.getItem(key);
  if (raw === "1") return true;
  if (raw === "0") return false;
  return fallback;
}

/** Whether the primary pointer is coarse (touch). The one device signal the defaults use; false
 *  where matchMedia is missing, so an unknown device gets the desktop defaults. */
function primaryPointerIsCoarse(): boolean {
  try {
    return (
      typeof window.matchMedia === "function" &&
      window.matchMedia("(pointer: coarse)").matches
    );
  } catch {
    return false;
  }
}

/** The prefs for this browser: each stored value, else the default for this device. */
export function readStoredNavPrefs(): NavPrefs {
  if (typeof window === "undefined") return DEFAULT_NAV_PREFS;
  const defaults = navPrefsDefaultsFor({
    coarsePointer: primaryPointerIsCoarse(),
  });
  let { skipFilledInWord, endOfWord, backspaceIntoPreviousWord, space } =
    defaults;
  try {
    skipFilledInWord = readFlag(SKIP_KEY, skipFilledInWord);
    const end = window.localStorage.getItem(END_KEY);
    if (end === "next-clue" || end === "first-blank") endOfWord = end;
    backspaceIntoPreviousWord = readFlag(
      BACKSPACE_KEY,
      backspaceIntoPreviousWord,
    );
    const stored = window.localStorage.getItem(SPACE_KEY);
    if (stored === "clear-and-advance" || stored === "switch-direction")
      space = stored;
  } catch {
    // Blocked storage: fall back to this device's defaults.
  }
  return {
    ...defaults,
    skipFilledInWord,
    endOfWord,
    backspaceIntoPreviousWord,
    space,
  };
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

  const setBackspaceIntoPreviousWord = useCallback((on: boolean) => {
    setPrefs((cur) => ({ ...cur, backspaceIntoPreviousWord: on }));
    write(BACKSPACE_KEY, on ? "1" : "0");
  }, []);

  const setSpace = useCallback((value: SpaceBehavior) => {
    setPrefs((cur) => ({ ...cur, space: value }));
    write(SPACE_KEY, value);
  }, []);

  return createElement(
    NavPrefsContext.Provider,
    {
      value: {
        prefs,
        setSkipFilledInWord,
        setEndOfWord,
        setBackspaceIntoPreviousWord,
        setSpace,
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
      setSpace: () => {},
    }
  );
}
