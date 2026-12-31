// The last input wins (design/solve/FRAME.md W8): what a person last played with decides whether the
// on-screen keys stand on a wide screen. The rule over where it starts and what happens after, then the
// store that keeps it for this browser.
// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LAST_INPUT_KEY, lastInput, playedWith } from "./lastInput";
import type { Input } from "./lastInput";

const finger: Input = { kind: "press", pointer: "touch" };
const pen: Input = { kind: "press", pointer: "pen" };
const mouse: Input = { kind: "press", pointer: "mouse" };
const ours: Input = { kind: "ours" };
const key = (name: string, more: object = {}): Input => ({
  kind: "key",
  key: name,
  plain: true,
  trusted: true,
  ...more,
});

describe("playedWith: before any input", () => {
  it("is touch where the primary pointer is coarse, and a keyboard where it is not", () => {
    expect(playedWith({ coarse: true, remembered: null }, [])).toBe("touch");
    expect(playedWith({ coarse: false, remembered: null }, [])).toBe(
      "hardware",
    );
  });

  it("is what this browser last used, whatever its pointer", () => {
    for (const coarse of [true, false])
      for (const remembered of ["touch", "hardware"] as const)
        expect(playedWith({ coarse, remembered }, [])).toBe(remembered);
  });

  it("takes a remembered value it cannot read as none", () => {
    for (const remembered of ["", "TOUCH", "1", "{", "null"]) {
      expect(playedWith({ coarse: true, remembered }, [])).toBe("touch");
      expect(playedWith({ coarse: false, remembered }, [])).toBe("hardware");
    }
  });
});

describe("playedWith: the last input wins", () => {
  const laptop = { coarse: false, remembered: null };
  const tablet = { coarse: true, remembered: null };

  it("a touch or a pen on the board is touch, and so is a press of our own keys", () => {
    for (const input of [finger, pen, ours])
      expect(playedWith(laptop, [input])).toBe("touch");
  });

  it("a plain letter, Backspace or an arrow is a keyboard", () => {
    for (const name of [
      "a",
      "Z",
      "Backspace",
      "ArrowUp",
      "ArrowDown",
      "ArrowLeft",
      "ArrowRight",
    ])
      expect(playedWith(tablet, [key(name)]), name).toBe("hardware");
  });

  it("a mouse press changes nothing, nor does a pointer that does not say what it is", () => {
    const unsaid: Input = { kind: "press", pointer: "" };
    for (const input of [mouse, unsaid]) {
      expect(playedWith(tablet, [input])).toBe("touch");
      expect(playedWith(laptop, [input])).toBe("hardware");
      expect(playedWith(laptop, [finger, input])).toBe("touch");
    }
  });

  it("no other key counts, nor a chord, nor a key a script sent", () => {
    for (const name of ["Shift", "Tab", " ", "Enter", "Escape", "1", "é", "\\"])
      expect(playedWith(tablet, [key(name)]), name).toBe("touch");
    expect(playedWith(tablet, [key("k", { plain: false })])).toBe("touch");
    expect(playedWith(tablet, [key("a", { trusted: false })])).toBe("touch");
  });

  it("goes back and forth as the person does", () => {
    expect(playedWith(tablet, [key("a"), finger])).toBe("touch");
    expect(playedWith(tablet, [key("a"), finger, mouse, key("b")])).toBe(
      "hardware",
    );
    expect(
      playedWith({ coarse: false, remembered: "touch" }, [key("a"), mouse]),
    ).toBe("hardware");
  });
});

describe("the store", () => {
  const primary = (coarse: boolean): void => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query === "(pointer: coarse)" && coarse,
    }));
  };
  beforeEach(() => {
    localStorage.clear();
    lastInput.forget();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    localStorage.clear();
    lastInput.forget();
  });

  it("starts from the pointer, and writes nothing until there is an input", () => {
    primary(true);
    expect(lastInput.get()).toBe("touch");
    expect(localStorage.getItem(LAST_INPUT_KEY)).toBeNull();
  });

  it("keeps what was last used, for the next page", () => {
    primary(true);
    lastInput.note(key("a"));
    expect(lastInput.get()).toBe("hardware");
    lastInput.forget();
    expect(lastInput.get()).toBe("hardware");
    lastInput.note(finger);
    lastInput.forget();
    primary(false);
    expect(lastInput.get()).toBe("touch");
  });

  it("keeps a first touch that changed nothing: with a trackpad attached later, it was still touch", () => {
    primary(true);
    lastInput.note(finger);
    lastInput.forget();
    primary(false);
    expect(lastInput.get()).toBe("touch");
  });

  it("starts from the pointer where what it kept is nonsense", () => {
    primary(true);
    localStorage.setItem(LAST_INPUT_KEY, '{"hand":');
    expect(lastInput.get()).toBe("touch");
  });

  it("does not keep a mouse press, which said nothing", () => {
    primary(true);
    lastInput.note(mouse);
    expect(localStorage.getItem(LAST_INPUT_KEY)).toBeNull();
  });

  it("holds for this page where the storage throws", () => {
    primary(false);
    const refuse = (): never => {
      throw new Error("blocked");
    };
    vi.stubGlobal("localStorage", { getItem: refuse, setItem: refuse });
    expect(lastInput.get()).toBe("hardware");
    lastInput.note(finger);
    expect(lastInput.get()).toBe("touch");
  });

  it("tells its listeners of a change, and of nothing else", () => {
    primary(false);
    const heard = vi.fn();
    const stop = lastInput.subscribe(heard);
    lastInput.note(key("a"));
    lastInput.note(mouse);
    expect(heard).not.toHaveBeenCalled();
    lastInput.note(finger);
    lastInput.note(finger);
    expect(heard).toHaveBeenCalledTimes(1);
    stop();
    lastInput.note(key("a"));
    expect(heard).toHaveBeenCalledTimes(1);
  });
});
