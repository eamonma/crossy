// Which commands a menu holds, for what it was opened on.
import { describe, expect, it } from "vitest";
import { gridActions } from "../actions/gridActions";
import { openPuzzle } from "../board/openPuzzle.test-util";
import { fakeLayout, fakeServices } from "../contracts/fakes";
import type { ActionContext, MenuRequest, SessionState } from "../contracts";
import { menuFor, menuName } from "./menus";

const GRID = ["CAT.", "O#E.", "DON."];
function open(
  session: Partial<SessionState>,
  request: Partial<MenuRequest> = {},
) {
  const context: ActionContext = {
    studio: openPuzzle(GRID, session, { symmetry: "rotational" }),
    services: fakeServices(),
    layout: fakeLayout,
  };
  const actions = gridActions({ touch: () => request.touch === true });
  const parts = menuFor(
    { squares: [session.cursor ?? 0], x: 0, y: 0, ...request },
    context,
    actions,
  );
  return {
    ids: parts.map((part) => part.map(({ id }) => id)),
    first: parts[0]?.[0]?.id,
    name: menuName(context),
    all: parts.flat().map(({ id }) => id),
  };
}

describe("the menu", () => {
  it("on a letter is the entry's, and says which entry", () => {
    const { all, name } = open({ cursor: 0 });
    expect(name).toEqual({ title: "1 Across", pattern: "CAT?" });
    expect(all).toContain("fill.words");
    expect(all).toContain("locks.entry");
    expect(all).toContain("blackSquares.add");
    expect(all.at(-1)).toBe("select.switch");
  });

  it("on an empty square leads with what fills it", () => {
    const { first, all } = open({ cursor: 3 });
    expect(first).toBe("fill.words");
    expect(all).toContain("autofill.around");
    expect(all).not.toContain("words.exclude");
  });

  it("on a black square is about black squares", () => {
    const { ids, name } = open({ cursor: 5 });
    expect(name.title).toBe("Black square");
    expect(ids).toEqual([["blackSquares.remove"], ["blackSquares.symmetry"]]);
  });

  it("on an area has the area's commands and none of an entry's", () => {
    const { all, name } = open({
      cursor: 0,
      area: { anchor: 0, focus: 2, squares: [0, 1, 2] },
    });
    expect(name.title).toBe("3 squares selected");
    expect(all[0]).toBe("fill.clearArea");
    expect(all).toContain("locks.area");
    expect(all).not.toContain("locks.entry");
  });

  it("on a clue number leads with the clue, and can select the entry", () => {
    const { first, all } = open(
      { cursor: 0, direction: "down" },
      { about: "number" },
    );
    expect(first).toBe("clues.write");
    expect(all).toContain("select.entry");
  });

  it("under a finger puts Enter rebus first, on a letter and on an empty square", () => {
    for (const cursor of [0, 3]) {
      const { first, all } = open({ cursor }, { touch: true });
      expect(first).toBe("fill.rebus");
      expect(all).toContain("select.squares");
    }
    expect(open({ cursor: 0 }).first).not.toBe("fill.rebus");
  });

  it("never repeats a command", () => {
    for (const cursor of [0, 3, 5])
      for (const request of [
        {},
        { touch: true as const },
        { about: "number" as const },
      ]) {
        const { all } = open({ cursor }, request);
        expect(new Set(all).size).toBe(all.length);
      }
  });
});
