// Personal navigation preferences, per device and client-local (localStorage, the `crossy:`
// namespace the other client-local keys use; each key and its encoding live in the Solving
// registry, settings/solvingRegistry.ts). No wire call, no server state: these steer only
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
import {
  SOLVING_SETTINGS,
  solvingSetting,
  type SolvingSetting,
} from "./settings/solvingRegistry";

interface NavPrefsValue {
  readonly prefs: NavPrefs;
  /** Set one Solving setting by its registry entry (vectors/settings/solving.json id). */
  readonly setSetting: (entry: SolvingSetting, value: boolean | string) => void;
  readonly setSkipFilledInWord: (on: boolean) => void;
  readonly setEndOfWord: (value: EndOfWord) => void;
  readonly setBackspaceIntoPreviousWord: (on: boolean) => void;
  readonly setSpace: (value: SpaceBehavior) => void;
  readonly setSkipFinishedClues: (on: boolean) => void;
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

/** Apply one setting's value through its registry entry. */
function applied(
  prefs: NavPrefs,
  entry: SolvingSetting,
  value: boolean | string,
): NavPrefs {
  return entry.kind === "switch"
    ? entry.write(prefs, value as boolean)
    : entry.write(prefs, value as string);
}

/** The prefs for this browser: each stored value (read through its registry entry), else the
 *  default for this device. A stored value that does not decode keeps the default. */
export function readStoredNavPrefs(): NavPrefs {
  if (typeof window === "undefined") return DEFAULT_NAV_PREFS;
  const defaults = navPrefsDefaultsFor({
    coarsePointer: primaryPointerIsCoarse(),
  });
  let prefs = defaults;
  try {
    for (const entry of SOLVING_SETTINGS) {
      const value = entry.decode(window.localStorage.getItem(entry.storedKey));
      if (value !== undefined) prefs = applied(prefs, entry, value);
    }
  } catch {
    // Blocked storage: fall back to this device's defaults.
    return defaults;
  }
  return prefs;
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

  const setSetting = useCallback(
    (entry: SolvingSetting, value: boolean | string) => {
      setPrefs((cur) => applied(cur, entry, value));
      write(
        entry.storedKey,
        entry.kind === "switch"
          ? entry.encode(value as boolean)
          : entry.encode(value as string),
      );
    },
    [],
  );

  const by = useCallback(
    (id: string) => (value: boolean | string) =>
      setSetting(solvingSetting(id), value),
    [setSetting],
  );

  return createElement(
    NavPrefsContext.Provider,
    {
      value: {
        prefs,
        setSetting,
        setSkipFilledInWord: by("skipFilledInWord"),
        setEndOfWord: (value: EndOfWord) =>
          setSetting(
            solvingSetting("endOfWord"),
            value === "next-clue" ? "nextClue" : "firstBlank",
          ),
        setBackspaceIntoPreviousWord: by("backspaceIntoPreviousWord"),
        setSpace: (value: SpaceBehavior) =>
          setSetting(
            solvingSetting("spaceSwitchesDirection"),
            value === "switch-direction",
          ),
        setSkipFinishedClues: by("skipFinishedClues"),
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
      setSetting: () => {},
      setSkipFilledInWord: () => {},
      setEndOfWord: () => {},
      setBackspaceIntoPreviousWord: () => {},
      setSpace: () => {},
      setSkipFinishedClues: () => {},
    }
  );
}
