// The key that opens the menu of the current clue on a computer (design/solve/ASKING.md A5), pure so the
// shortcut catalog can hold the handler to its listing.
//
// "@", the sign everybody already uses to turn to one person. It is no letter and no digit, no other
// key on the board or in a finished room means it, and it is not one a hand falls on by accident. On some
// keyboards it takes Option, or AltGr, which browsers report as Control and Alt together: the character
// decides, whatever was held to make it.
export const ASK_KEY = "@";

export function takesAskKey(e: {
  readonly key: string;
  readonly metaKey: boolean;
}): boolean {
  return e.key === ASK_KEY && !e.metaKey;
}
