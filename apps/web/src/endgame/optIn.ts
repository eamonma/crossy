// The endgame ships dark (ROADMAP Phase 18, Wave 18.3): a finished room shows today's Analysis
// panel unless this browser has opted in. The app has no flag service, so this is the smallest
// local one: a flag stored in this browser, set and cleared by a query parameter on any page
// of the app.
//
//   ?endgame=1   opt this browser in, and remember it
//   ?endgame=0   opt it out again
//
// The parameter is read once at load, so it need not survive the app's own links (which carry
// only the api, ws and token overrides). Nothing on the server knows about it: both routes are
// already gated to members, and the flag only chooses which surface draws them.

export const ENDGAME_PARAM = "endgame";
const KEY = "crossy:endgame";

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
      // Storage can be denied (private modes, policy). Then the flag lasts as long as the URL.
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
 * Whether this browser has opted in to the endgame. A parameter in the URL decides and is
 * remembered; without one, what was remembered stands. Any value but "0" opts in, so a bare
 * `?endgame` works.
 */
export function endgameOptIn(
  params: URLSearchParams,
  storage: FlagStorage = browserFlagStorage,
): boolean {
  const asked = params.get(ENDGAME_PARAM);
  if (asked !== null) {
    const on = asked !== "0";
    storage.set(on ? "1" : null);
    return on;
  }
  return storage.get() === "1";
}
