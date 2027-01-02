// What the line about an ask is, for as long as its reader leaves it (design/solve/ASKING.md A25, A27). Pure: which
// clues it is about, and whether it is whole. What waits is for whoever holds it to say.
import type { ClueKey } from "./marks";

export interface AskLineState {
  /** The clues asked about while the room is open, the latest first. */
  readonly keys: readonly ClueKey[];
  readonly small: boolean;
}

export const NO_LINE: AskLineState = { keys: [], small: false };

const not =
  (key: ClueKey) =>
  (other: ClueKey): boolean =>
    other !== key;

export const heard = ({ keys }: AskLineState, key: ClueKey): AskLineState => ({
  keys: [key, ...keys.filter(not(key))],
  small: false,
});

/** Only the clues still to be told of. When the latest goes, the next is small. */
export function keptTo(
  line: AskLineState,
  has: (key: ClueKey) => boolean,
): AskLineState {
  const keys = line.keys.filter(has);
  if (keys.length === line.keys.length) return line;
  if (keys.length === 0) return NO_LINE;
  return { keys, small: line.small || keys[0] !== line.keys[0] };
}

/** A key or a press on the board. `on` is the clue the cursor is on. */
export const touched = (
  line: AskLineState,
  on: ClueKey | null,
): AskLineState =>
  line.keys.length === 0 || line.small
    ? line
    : { ...keptTo(line, (key) => key !== on), small: true };

export const opened = (line: AskLineState): AskLineState => ({
  ...line,
  small: false,
});

/** The reader has come to the clue, by the line or by themselves. */
export const wentTo = (line: AskLineState, key: ClueKey): AskLineState =>
  keptTo(line, not(key));
