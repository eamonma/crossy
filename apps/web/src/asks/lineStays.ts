// What the line about an ask is, for as long as its reader leaves it (design/solve/ASKING.md A25). Pure: which
// clues it is about, and whether it is whole. When the 5 seconds are over, and what waits, is for whoever holds
// it to say.
import type { ClueKey } from "./marks";

export interface AskLineState {
  /** The clues asked about while the room is open, the latest first. */
  readonly keys: readonly ClueKey[];
  readonly small: boolean;
  /** It has been whole for long enough, so the next key or press shrinks it. */
  readonly settled: boolean;
  /** The clues among them that the reader has been on since. */
  readonly been: readonly ClueKey[];
}

export const NO_LINE: AskLineState = {
  keys: [],
  small: false,
  settled: false,
  been: [],
};

const not =
  (key: ClueKey) =>
  (other: ClueKey): boolean =>
    other !== key;

export const heard = (
  { keys, been }: AskLineState,
  key: ClueKey,
): AskLineState => ({
  keys: [key, ...keys.filter(not(key))],
  small: false,
  settled: false,
  been: been.filter(not(key)),
});

export const settled = (line: AskLineState): AskLineState =>
  line.settled ? line : { ...line, settled: true };

/** Only the clues still to be told of. When the latest goes, the next is small. */
export function keptTo(
  line: AskLineState,
  has: (key: ClueKey) => boolean,
): AskLineState {
  const keys = line.keys.filter(has);
  if (keys.length === line.keys.length) return line;
  if (keys.length === 0) return NO_LINE;
  return keys[0] === line.keys[0]
    ? { ...line, keys }
    : { keys, small: true, settled: true, been: [] };
}

/** A key or a press on the board. `on` is the clue the cursor is on. */
export function touched(line: AskLineState, on: ClueKey | null): AskLineState {
  if (line.keys.length === 0 || line.small || !line.settled) return line;
  return {
    ...keptTo(line, (key) => key !== on && !line.been.includes(key)),
    small: true,
  };
}

export const opened = (line: AskLineState): AskLineState => ({
  ...line,
  small: false,
  settled: true,
});

export const wentTo = (line: AskLineState, key: ClueKey): AskLineState =>
  keptTo(line, not(key));

/** The cursor came onto a clue. One that is still to be read stays until it has been. */
export function arrivedOn(line: AskLineState, key: ClueKey): AskLineState {
  if (!line.keys.includes(key)) return line;
  if (line.small || line.settled || line.keys[0] !== key)
    return wentTo(line, key);
  return { ...line, been: [...line.been.filter(not(key)), key] };
}
