// The solved room's key map as a pure function: what each key does, given whether Story is open
// and whether focus sits on a button. useEndgameKeys applies the result.
import { describe, expect, it } from "vitest";
import { endgameKeyAction } from "./endgameKeyMap";

const out = { story: false, onButton: false };
const story = { story: true, onButton: false };
const button = { story: false, onButton: true };

describe("endgameKeyAction", () => {
  it("Space plays and pauses, except on a button, where it presses the button", () => {
    expect(endgameKeyAction(" ", out)).toBe("toggle");
    expect(endgameKeyAction(" ", button)).toBeNull();
  });

  it("the side arrows step moments, or in Story the go row", () => {
    expect(endgameKeyAction("ArrowRight", out)).toBe("next");
    expect(endgameKeyAction("ArrowLeft", out)).toBe("previous");
    expect(endgameKeyAction("ArrowRight", story)).toBe("storyNext");
    expect(endgameKeyAction("ArrowLeft", story)).toBe("storyPrevious");
  });

  it("down, up, J and K move a row, or in Story a word", () => {
    for (const key of ["ArrowDown", "j", "J"])
      expect(endgameKeyAction(key, out)).toBe("rowDown");
    for (const key of ["ArrowUp", "k", "K"])
      expect(endgameKeyAction(key, out)).toBe("rowUp");
    expect(endgameKeyAction("j", story)).toBe("wordNext");
    expect(endgameKeyAction("k", story)).toBe("wordPrevious");
  });

  it("Enter opens the line, never in Story or on a button", () => {
    expect(endgameKeyAction("Enter", out)).toBe("openLine");
    expect(endgameKeyAction("Enter", story)).toBeNull();
    expect(endgameKeyAction("Enter", button)).toBeNull();
  });

  it("comma and full stop (and their shifted < >) change speed; Escape closes; Shift boosts", () => {
    expect(endgameKeyAction(",", out)).toBe("slower");
    expect(endgameKeyAction("<", out)).toBe("slower");
    expect(endgameKeyAction(".", out)).toBe("faster");
    expect(endgameKeyAction(">", out)).toBe("faster");
    expect(endgameKeyAction("Escape", out)).toBe("close");
    expect(endgameKeyAction("Shift", out)).toBe("boost");
  });

  it("anything else is not the room's", () => {
    expect(endgameKeyAction("x", out)).toBeNull();
    expect(endgameKeyAction("Tab", out)).toBeNull();
  });
});
