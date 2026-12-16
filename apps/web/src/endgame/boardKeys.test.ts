// @vitest-environment happy-dom
// The arrow keys on a desktop (ENDGAME-SURFACE.md 2.8): when the endgame opens, the board takes
// focus quietly so the keyboard keeps its place, and that focus must not take the keys. Until the
// person clicks the board or tabs into it, the arrows step the moments.
import { describe, expect, it } from "vitest";
import { boardTakesKeys } from "./useEndgameKeys";

function board(quiet: boolean): HTMLElement {
  const el = document.createElement("div");
  el.className = "er-board";
  if (quiet) el.setAttribute("data-quiet-focus", "");
  const inner = document.createElement("span");
  el.append(inner);
  document.body.append(el);
  return inner;
}

describe("who takes the arrow keys", () => {
  it("the board does, once the person has clicked it or tabbed into it", () => {
    expect(boardTakesKeys(board(false))).toBe(true);
  });

  it("not the board's quiet focus from the endgame opening: the arrows step the moments", () => {
    expect(boardTakesKeys(board(true))).toBe(false);
  });

  it("nothing outside the board", () => {
    expect(boardTakesKeys(document.body)).toBe(false);
    expect(boardTakesKeys(null)).toBe(false);
  });
});
