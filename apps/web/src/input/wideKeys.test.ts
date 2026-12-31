// When the on-screen keys stand on a wide screen (design/solve/FRAME.md W8): the whole rule, over how a
// room starts and what the person does in it.
import { describe, expect, it } from "vitest";
import { keysAfter, keysAtStart } from "./wideKeys";
import type { KeysInput } from "./wideKeys";

const press = (pointer: string): KeysInput => ({ kind: "press", pointer });
const key = (name: string, more: object = {}): KeysInput => ({
  kind: "key",
  key: name,
  plain: true,
  trusted: true,
  ...more,
});
const button: KeysInput = { kind: "button" };
const play = (coarse: boolean, ...inputs: KeysInput[]) =>
  inputs.reduce(keysAfter, keysAtStart(coarse));

const TABLET = true;
const DESK = false;

describe("W8: at the start of a room", () => {
  it("has the keys, and their button, where a finger is the main pointer", () => {
    expect(play(TABLET)).toMatchObject({ shown: true, touch: true });
  });
  it("has neither anywhere else", () => {
    expect(play(DESK)).toMatchObject({ shown: false, touch: false });
  });
});

describe("W8: a keyboard puts the keys away for good", () => {
  it("by a plain letter, Backspace or an arrow", () => {
    for (const name of [
      "a",
      "Z",
      "Backspace",
      "ArrowUp",
      "ArrowDown",
      "ArrowLeft",
      "ArrowRight",
    ])
      expect(play(TABLET, key(name)).shown, name).toBe(false);
  });

  it("and by nothing else: no other key, no chord, nothing a script sent", () => {
    for (const name of ["Shift", "Tab", " ", "Enter", "Escape", "1", "é", "\\"])
      expect(play(TABLET, key(name)).shown, name).toBe(true);
    expect(play(TABLET, key("k", { plain: false })).shown).toBe(true);
    expect(play(TABLET, key("a", { trusted: false })).shown).toBe(true);
  });

  it("no touch brings them back, however the two take turns", () => {
    const turns = [press("touch"), key("a"), press("touch"), key("b")];
    let keys = play(TABLET);
    let moves = 0;
    for (const input of [...turns, press("pen"), ...turns]) {
      const next = keysAfter(keys, input);
      if (next.shown !== keys.shown) moves += 1;
      keys = next;
    }
    expect(keys.shown).toBe(false);
    expect(moves).toBe(1);
  });
});

describe("W8: a touch on the board", () => {
  it("brings the button and never the keys", () => {
    for (const pointer of ["touch", "pen"])
      expect(play(DESK, press(pointer))).toMatchObject({
        shown: false,
        touch: true,
      });
  });

  it("a mouse brings nothing, nor a pointer that does not say what it is", () => {
    for (const pointer of ["mouse", ""])
      expect(play(DESK, press(pointer))).toMatchObject({
        shown: false,
        touch: false,
      });
  });
});

describe("W8: the button", () => {
  it("brings them and puts them away", () => {
    expect(play(DESK, press("touch"), button).shown).toBe(true);
    expect(play(DESK, press("touch"), button, button).shown).toBe(false);
    expect(play(TABLET, button).shown).toBe(false);
  });

  it("is the person's word: letters typed do not take the keys they asked for", () => {
    expect(play(TABLET, key("a"), button, key("b"), key("c")).shown).toBe(true);
    expect(play(DESK, press("touch"), button, key("b")).shown).toBe(true);
  });

  it("and a touch does not bring back the keys they put away", () => {
    expect(play(TABLET, button, press("touch"), key("a")).shown).toBe(false);
  });
});

it("an input that changes nothing is the same state, so nothing is drawn again", () => {
  const typed = play(TABLET, key("a"));
  expect(keysAfter(typed, key("b"))).toBe(typed);
  expect(keysAfter(typed, press("touch"))).toBe(typed);
  const asked = play(TABLET, button, button);
  expect(keysAfter(asked, key("b"))).toBe(asked);
});
