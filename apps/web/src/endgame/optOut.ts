// The endgame is what every finished room shows on the web (ROADMAP Phase 18, Wave 18.3). One
// per-browser escape hatch stays while it beds in, as on iOS (EndgameOptOut.swift): a page of the
// app opened with `?endgame=0` stores an opt-out in this browser, and `?endgame=1` clears it. The
// app has no flag service, so this is the smallest local one.
//
//   ?endgame=0   opt this browser out, and remember it: finished rooms show today's Analysis
//                panel
//   ?endgame=1   clear the opt-out: back to the default, the endgame
//
// Any other value, or none, changes nothing; with the parameter given twice the last one counts.
// The parameter is read once at load, so it need not survive the app's own links (which carry
// only the api, ws and token overrides). Nothing on the server knows about it: both routes are
// already gated to members, and the flag only chooses which surface draws them.
//
// The opt-in this replaces kept "1" under `crossy:endgame`. That flag is ignored: a browser that
// opted in keeps the endgame, now the default.

export const ENDGAME_PARAM = "endgame";
const KEY = "crossy:endgame-opt-out";

/** Where the flag is kept. The browser's is localStorage; tests pass their own. */
export interface FlagStorage {
  get(): string | null;
  set(value: string | null): void;
}

export const browserFlagStorage: FlagStorage = {
  get: () => {
    try {
      return window.localStorage.getItem(KEY);
    } catch {
      // Storage can be denied (private modes, policy). Then the opt-out lasts as long as the URL.
      return null;
    }
  },
  set: (value) => {
    try {
      if (value === null) window.localStorage.removeItem(KEY);
      else window.localStorage.setItem(KEY, value);
    } catch {
      // See above.
    }
  },
};

/**
 * Whether this browser has opted out of the endgame. `?endgame=0` opts out and `?endgame=1`
 * clears it, each remembered; without either, what was remembered stands.
 */
export function endgameOptedOut(
  params: URLSearchParams,
  storage: FlagStorage = browserFlagStorage,
): boolean {
  const asked = params.getAll(ENDGAME_PARAM).at(-1);
  if (asked === "0") {
    storage.set("1");
    return true;
  }
  if (asked === "1") {
    storage.set(null);
    return false;
  }
  return storage.get() === "1";
}
