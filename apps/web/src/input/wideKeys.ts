// When the on-screen keys stand on a wide screen (design/solve/FRAME.md W8), over one room, pure. A page
// can ask whether a finger is the main pointer, and it cannot ask whether a keyboard is attached. So a
// tablet starts with the keys, the first letter from a keyboard puts them away for good, and after that
// only the person's own press of the button moves them. A touch never does: somebody who taps squares and
// types letters would see the board change size at every turn.

export interface KeysState {
  readonly shown: boolean;
  /** Touch is known here, so the button is worth its place. */
  readonly touch: boolean;
  /** The person has pressed the button, and what they chose holds. */
  readonly chosen: boolean;
}

export type KeysInput =
  /** A press on the board, by its PointerEvent's `pointerType`. */
  | { readonly kind: "press"; readonly pointer: string }
  /** A keydown on the board. `plain` is no modifier but Shift; `trusted` is the browser's word that a
   * person made it. */
  | {
      readonly kind: "key";
      readonly key: string;
      readonly plain: boolean;
      readonly trusted: boolean;
    }
  /** A press of the keys button. */
  | { readonly kind: "button" };

const TYPED = /^(?:[A-Za-z]|Backspace|Arrow(?:Up|Down|Left|Right))$/;

export const keysAtStart = (coarse: boolean): KeysState => ({
  shown: coarse,
  touch: coarse,
  chosen: false,
});

export function keysAfter(was: KeysState, input: KeysInput): KeysState {
  switch (input.kind) {
    case "press":
      return !was.touch &&
        (input.pointer === "touch" || input.pointer === "pen")
        ? { ...was, touch: true }
        : was;
    case "key":
      return was.shown &&
        !was.chosen &&
        input.trusted &&
        input.plain &&
        TYPED.test(input.key)
        ? { ...was, shown: false }
        : was;
    case "button":
      return { ...was, shown: !was.shown, chosen: true };
  }
}
