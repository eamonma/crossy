// The grid asked for an entry: which one a press or a key means, and that the cursor and the puzzle are
// left alone while it is asked.
import { describe, expect, it, vi } from "vitest";
import { drawn, fakeStudio } from "../contracts/fakes";
import { entryAsk } from "./asking";

// 1A STAR, 5A TOES, 6A ODDS, 7A ARMS; 1D STOA, 2D TODR, 3D AEDM, 4D RSSS.
const open = (rows = ["STAR", "TOES", "ODDS", "ARMS"]) => {
  const studio = fakeStudio(drawn(rows));
  const entries = () => studio.read().view.entries;
  const named = (dir: "across" | "down", number: number) =>
    entries().find((e) => e.dir === dir && e.number === number)!;
  const ask = entryAsk(studio);
  const take = vi.fn();
  const begin = (keys = false, by = named("across", 1)) =>
    ask.ask({ by, keys, take });
  const press = (key: string, shiftKey = false) =>
    ask.key({
      key,
      shiftKey,
      ctrlKey: false,
      metaKey: false,
      altKey: false,
    });
  return { studio, named, ask, take, begin, press };
};

describe("a press in the grid", () => {
  it("names the entry that starts there, or the one that runs the asker's way", () => {
    const { ask, take, begin, named } = open();
    begin();
    // 5 starts across only, and 2 starts down only.
    ask.press(4);
    expect(take).toHaveBeenLastCalledWith(named("across", 5), null);
    begin();
    ask.press(1);
    expect(take).toHaveBeenLastCalledWith(named("down", 2), null);
    begin();
    ask.press(5);
    expect(take).toHaveBeenLastCalledWith(named("across", 5), named("down", 2));
    begin(false, named("down", 1));
    ask.press(5);
    expect(take).toHaveBeenLastCalledWith(named("down", 2), named("across", 5));
  });

  it("is one press: the next moves the cursor again", () => {
    const { ask, take, begin } = open();
    begin();
    ask.press(5);
    ask.press(6);
    expect(take).toHaveBeenCalledTimes(1);
    expect(ask.now.read()).toBeNull();
  });

  it("goes on asking after a press on a black square", () => {
    const { ask, take, begin } = open(["STAR", "TOES", "ODD#", "ARMS"]);
    begin();
    ask.press(11);
    expect(take).not.toHaveBeenCalled();
    expect(ask.now.read()).not.toBeNull();
  });
});

describe("the keys", () => {
  it("go through the grid as ever, and Enter names the entry they have got to", () => {
    const { studio, take, begin, press, named } = open();
    const { cursor, direction } = studio.session.read();
    begin(true);
    expect(press("Enter")).toBe(true);
    expect(take).not.toHaveBeenCalled();
    // Across the entry a key turns, then moves; Tab goes on an entry.
    press("ArrowDown");
    press("ArrowDown");
    press("ArrowRight");
    press("Tab");
    press("Enter");
    expect(take).toHaveBeenLastCalledWith(named("across", 6), null);
    expect(studio.session.read()).toMatchObject({ cursor, direction });
    expect(studio.read().canUndo).toBe(false);
  });

  it("are the clue's own, but for Escape, where nobody asked for them", () => {
    const { ask, begin, press } = open();
    expect(press("Escape")).toBe(false);
    begin();
    expect(press("ArrowDown")).toBe(false);
    expect(press("Enter")).toBe(false);
    expect(press("Escape")).toBe(true);
    expect(ask.now.read()).toBeNull();
    begin(true);
    expect(press("a")).toBe(false);
  });
});
