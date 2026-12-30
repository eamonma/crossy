// Where the maker is in the open puzzle: the cursor, the area, the tool, the word being tried.
import type { SessionState, SessionStore } from "../contracts";
import { createListeners } from "./listeners";

export function createSessionStore(
  start: Partial<SessionState> = {},
): SessionStore {
  const listeners = createListeners();
  let state: SessionState = {
    cursor: 0,
    direction: "across",
    area: null,
    selecting: false,
    tool: "select",
    trying: null,
    ...start,
  };
  return {
    read: () => state,
    subscribe: listeners.subscribe,
    set(change) {
      const next = { ...state, ...change };
      const { trying } = next;
      // A word being tried is for the entry it was tried in.
      const left =
        trying !== null &&
        change.trying === undefined &&
        (!trying.squares.includes(next.cursor) ||
          next.direction !== state.direction);
      if (left) next.trying = null;
      if (next.area === null) next.selecting = false;
      const same = (Object.keys(next) as (keyof SessionState)[]).every(
        (key) => next[key] === state[key],
      );
      if (same) return;
      state = next;
      listeners.tell();
    },
  };
}
