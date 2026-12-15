// The solved room's key map, pure: a key and where focus is in, the action out. useEndgameKeys
// applies it; the shortcut catalog (shortcuts/catalog.ts) lists it, and its test probes this
// function with every key so the two cannot drift.
//
//   Space            play and pause (in Story, the word's replay)
//   Right, Left      the next or previous moment (in Story, the next or previous go)
//   Down, Up, J, K   one row (in Story, the next or previous word)
//   Enter            open the word under the line
//   Escape           close the tray, then Story
//   , and .          slower and faster; Shift held plays at twice the speed

export type EndgameAction =
  | "toggle"
  | "next"
  | "previous"
  | "storyNext"
  | "storyPrevious"
  | "rowDown"
  | "rowUp"
  | "wordNext"
  | "wordPrevious"
  | "openLine"
  | "slower"
  | "faster"
  | "close"
  | "boost";

export interface EndgameKeyContext {
  /** A word is open in Story. */
  readonly story: boolean;
  /** Focus is on a button, which keeps Space and Enter for itself. */
  readonly onButton: boolean;
}

/** What a key does in the solved room, or null when the room leaves it alone. */
export function endgameKeyAction(
  key: string,
  { story, onButton }: EndgameKeyContext,
): EndgameAction | null {
  switch (key) {
    case "Shift":
      return "boost";
    case "Escape":
      return "close";
    case " ":
      return onButton ? null : "toggle";
    case "ArrowRight":
      return story ? "storyNext" : "next";
    case "ArrowLeft":
      return story ? "storyPrevious" : "previous";
    case "ArrowDown":
    case "j":
    case "J":
      return story ? "wordNext" : "rowDown";
    case "ArrowUp":
    case "k":
    case "K":
      return story ? "wordPrevious" : "rowUp";
    case "Enter":
      return onButton || story ? null : "openLine";
    case ",":
    case "<":
      return "slower";
    case ".":
    case ">":
      return "faster";
    default:
      return null;
  }
}
