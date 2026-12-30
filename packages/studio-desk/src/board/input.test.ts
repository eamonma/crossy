// What typing does to an open puzzle. How it is pointed at is the website's (apps/web, board).
import { describe, expect, it } from "vitest";
import type { Command, SessionState } from "../contracts";
import type { Message } from "../says";
import { looks, openPuzzle } from "../testing";
import { boardInput } from "./input";

const NO_KEYS = {
  shiftKey: false,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
};

function setUp(
  rows: readonly string[],
  session: Partial<SessionState> = {},
  {
    first = [],
    editable = true,
  }: { first?: Command[]; editable?: boolean } = {},
) {
  const store = openPuzzle(rows, session);
  first.forEach((command) => store.run(command));
  store.setEditable(editable);
  const refused: Message[] = [];
  const studio = { ...store, refuse: (one: Message) => void refused.push(one) };
  const input = boardInput(studio);
  return {
    studio,
    refused,
    key(...keys: string[]) {
      for (const key of keys)
        input.press(input.read({ key, ...NO_KEYS }) ?? []);
    },
    at: () => studio.session.read().cursor,
    grid: () => looks(studio),
  };
}

describe("a letter that cannot go in", () => {
  it("leaves the cursor where it is, on a locked square", () => {
    const it = setUp(["CAT"], {}, { first: [{ type: "lock", squares: [0] }] });
    it.key("B");
    expect(it.at()).toBe(0);
    // The letter that is there already is no change, so typing goes on.
    it.key("C");
    expect(it.at()).toBe(1);
    it.key("O");
    expect(it.grid()).toEqual(["COT"]);
    expect(it.at()).toBe(2);
  });

  it("Space stays too, and Backspace goes to the locked letter it cannot clear", () => {
    const it = setUp(
      ["CA."],
      { cursor: 1 },
      { first: [{ type: "lock", squares: [1] }] },
    );
    it.key(" ");
    expect(it.at()).toBe(1);
    it.studio.session.set({ cursor: 2 });
    it.key("Backspace");
    expect(it.at()).toBe(1);
    expect(it.grid()).toEqual(["CA."]);
  });

  it("is said, on a black square, with a way on", () => {
    const it = setUp(["#A."], { cursor: 0 });
    it.key("B");
    expect(it.refused.map(({ text }) => text)).toEqual([
      "That square is black.",
    ]);
    it.refused[0]!.way!.run();
    it.key("B");
    expect(it.grid()).toEqual(["BA."]);
  });

  it("is said, while the puzzle is open elsewhere", () => {
    const it = setUp(["A.."], {}, { editable: false });
    for (const key of ["B", "Backspace", " ", "."]) it.key(key);
    expect(new Set(it.refused.map(({ text }) => text))).toEqual(
      new Set(["Open in another tab"]),
    );
    expect(it.refused).toHaveLength(4);
    it.key("Tab", "ArrowRight");
    expect(it.refused).toHaveLength(4);
  });
});
