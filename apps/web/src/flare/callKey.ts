// The call key on a computer (design/solve/FLARE.md F6), pure so the shortcut catalog can hold the
// handler to its listing (shortcuts/catalog.test.ts).
//
// Enter. It sits outside the letters and digits, which type, and outside `/`, `?` and `!`, which
// react; the board gives it nothing else to do (keyEffect of @crossy/typing leaves it alone); it is the largest
// key a hand finds without looking, so a half-second hold on it is easy and never an accident; and
// "return" already reads as sending something off. Space, the other large key, clears a square.
export const CALL_KEY = "Enter";

/** Whether the call takes this key on the board. Every other key falls through and types (F13). */
export function takesCallKey(key: string): boolean {
  return key === CALL_KEY;
}
